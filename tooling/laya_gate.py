#!/usr/bin/env python3
"""Laya Universal Decision Gate (Mode A: Calibrated Claim Gate & Mode B: Agentic Debate Review).

Commands:
  laya_gate.py run      --stage dg0|dg1|dg2|dg12|dg3 --workspace <ws> --claims <claims.json> [--objective "..."]
  laya_gate.py resolve  --workspace <ws> --stage dg0|dg1|dg2|dg3|dg3review --id <ID> --reason "... REF: path:line"
  laya_gate.py review   --workspace <ws> --repo <repo_path> [--max-rounds 3] [--fencing <fencing.json>]
  laya_gate.py backtest --r1 <raw_r1.json> [--r23 <raw_r2_r3.json>]

Exit codes: 0 PASS | 2 BLOCK or NEEDS_RESOLUTION | 3 INVALID_INPUT | 4 LAYA_DOWN.
Core Invariants (Rule #10, ADR-04, ADR-07, ADR-08): project-agnostic; HTTP-only verdicts;
REF: path:start-end verified against disk; >=2 control_false & >=1 control_true per batch.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

_TOOLING_DIR = str(Path(__file__).resolve().parent)
if _TOOLING_DIR not in sys.path:
    sys.path.insert(0, _TOOLING_DIR)

from laya_gate_lib import debate as _debate  # noqa: E402
from laya_gate_lib import evidence as _evidence  # noqa: E402
from laya_gate_lib import scoring as _scoring  # noqa: E402
from laya_gate_lib.debate import cmd_backtest, corrupt_diff_for_control  # noqa: E402,F401
from laya_gate_lib.evidence import (  # noqa: E402,F401
    AGENT_ROOT, DEFAULT_WS_ROOT, FALLBACK_STATE_ROOT, INLINE_REF_RE, REF_HEADER_RE,
    _normalize_evidence_str, build_claim_summary, load_and_verify_claims,
    norm_ws, now_iso, resolve_ref_path, verify_evidence,
)
from laya_gate_lib.scoring import (  # noqa: E402,F401
    BLOCK_CONF, CRIT_3WAY, DEBATE_APPROVE_CONF, DECISIVE_CONF, NEG_CHOICE,
    OVERREACH_QUESTION, POS_CHOICE, QUESTIONS_MODE_A,
    build_state_mode_a, check_controls, compute_gate, decide_claim, is_round_trusted,
)

DEFAULT_URL = "http://127.0.0.1:8200/v1/predict"  # Laya — kept as fallback engine
VEGA_URL = os.getenv("VEGA_GATE_URL", "http://127.0.0.1:8222/v1/predict")
LAYA_FALLBACK_URL = os.getenv("LAYA_FALLBACK_URL", DEFAULT_URL)
GATE_MODE = os.getenv("VEGA_GATE_MODE", "auto")
VEGA_TIMEOUT = float(os.getenv("VEGA_GATE_TIMEOUT", "12"))
VEGA_COLD_TIMEOUT = float(os.getenv("VEGA_GATE_COLD_TIMEOUT", "30"))
_VEGA_COLD_EXPLICIT = "VEGA_GATE_COLD_TIMEOUT" in os.environ
VEGA_COOLDOWN = float(os.getenv("VEGA_GATE_COOLDOWN", "120"))
_vega_skip_until = 0.0
_vega_warm = False
_vega_state_lock = threading.Lock()
_vega_inflight_lock = threading.Lock()


def write_workspace_json(ws_root: Path, workspace: str, filename: str, payload: Any) -> Path:
    return _evidence.write_workspace_json(ws_root, workspace, filename, payload, fallback_state_root=FALLBACK_STATE_ROOT)


def find_summary_files(ws_root: Path, workspace: str, stage: str) -> List[Path]:
    return _evidence.find_summary_files(ws_root, workspace, stage, fallback_state_root=FALLBACK_STATE_ROOT)


def _auth_headers(url: str) -> Dict[str, str]:
    """W08: gắn Authorization: Bearer từ VEGA_API_TOKEN / LAYA_API_TOKEN khi cấu hình cho remote/team."""
    headers = {"Content-Type": "application/json"}
    token = os.getenv("VEGA_API_TOKEN", "") if url == VEGA_URL else os.getenv("LAYA_API_TOKEN", "")
    if token.strip():
        headers["Authorization"] = f"Bearer {token.strip()}"
    return headers


def _validate_ci_url(url: str, ci_strict: bool) -> None:
    """W08: ở chế độ --ci-strict, cấm dùng HTTP không mã hóa cho endpoint remote ngoài localhost."""
    if not ci_strict:
        return
    if not url.startswith(("http://127.0.0.1", "http://localhost", "http://[::1]", "https://")):
        raise ValueError(f"CI-STRICT: remote gate URL must use HTTPS ({url})")


def _health_ok(predict_url: str, timeout: float = 3.0) -> bool:
    """Vega exposes /health; Laya does not (404) — only used to probe the primary engine."""
    health = predict_url.rsplit("/v1/", 1)[0] + "/health"
    try:
        req: Any = health
        hdrs = _auth_headers(predict_url)
        if "Authorization" in hdrs:
            req = urllib.request.Request(health, headers={"Authorization": hdrs["Authorization"]}, method="GET")
        with urllib.request.urlopen(req, timeout=timeout) as r:
            if r.status != 200:
                return False
            raw = r.read().decode("utf-8", errors="ignore").strip()
            if raw:
                data = json.loads(raw)
                if isinstance(data, dict) and data.get("status") not in (None, "ok"):
                    return False
            return True
    except (urllib.error.URLError, TimeoutError, OSError, ValueError):
        return False


def resolve_gate_url(explicit: Optional[str], no_fallback: bool = False) -> str:
    """--url wins; else Vega if healthy; else Laya with a loud GATE_FALLBACK warning on stderr."""
    if explicit:
        return explicit
    if _health_ok(VEGA_URL):
        return VEGA_URL
    if no_fallback:
        raise OSError(f"CI-STRICT/NO-FALLBACK: primary engine unhealthy ({VEGA_URL})")
    print(f"GATE_FALLBACK: {VEGA_URL} unhealthy -> using {LAYA_FALLBACK_URL}", file=sys.stderr)
    return LAYA_FALLBACK_URL


def _vega_in_cooldown() -> bool:
    with _vega_state_lock:
        return time.monotonic() < _vega_skip_until


def _vega_call_timeout() -> float:
    """Use VEGA_COLD_TIMEOUT on first call (MPS page-in), then VEGA_TIMEOUT once warm."""
    if _vega_warm:
        return VEGA_TIMEOUT
    if _VEGA_COLD_EXPLICIT:
        return max(VEGA_TIMEOUT, VEGA_COLD_TIMEOUT)
    return max(VEGA_TIMEOUT, min(VEGA_COLD_TIMEOUT, VEGA_TIMEOUT * 2.5))


def post_laya(
    url: str,
    state: Dict[str, Any],
    questions: Dict[str, Any],
    retries: int = 6,
    retry_wait: float = 5.0,
    timeout: float = 120.0,
    mode: str = GATE_MODE,
    no_fallback: bool = False,
) -> Dict[str, Any]:
    """Send POST to the decision engine /v1/predict, retrying on HTTP 503 (model cold start)."""
    global _vega_skip_until, _vega_warm
    payload = {"state": state, "questions": questions, "mode": mode}
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    if url == VEGA_URL and LAYA_FALLBACK_URL != VEGA_URL and not no_fallback:
        with _vega_inflight_lock:
            with _vega_state_lock:
                skip = time.monotonic() < _vega_skip_until
                call_timeout = _vega_call_timeout()
            if skip:
                url = LAYA_FALLBACK_URL
            else:
                req = urllib.request.Request(url, data=data, headers=_auth_headers(url), method="POST")
                try:
                    with urllib.request.urlopen(req, timeout=call_timeout) as resp:
                        out = json.loads(resp.read().decode("utf-8"))
                    with _vega_state_lock:
                        _vega_warm = True
                    return out
                except (urllib.error.URLError, TimeoutError, OSError, ValueError) as e:
                    with _vega_state_lock:
                        _vega_skip_until = time.monotonic() + VEGA_COOLDOWN
                        _vega_warm = False
                    print(
                        f"GATE_FALLBACK: {VEGA_URL} predict failed in <= {call_timeout}s ({e}) -> using {LAYA_FALLBACK_URL}",
                        file=sys.stderr,
                    )
                    url = LAYA_FALLBACK_URL
    last_err: Optional[Exception] = None
    for attempt in range(retries + 1):
        req = urllib.request.Request(url, data=data, headers=_auth_headers(url), method="POST")
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            code, reason = e.code, e.reason
            e.close()
            last_err = e
            if code == 503 and attempt < retries:
                time.sleep(retry_wait)
                continue
            raise OSError(f"HTTP {code}: {reason}") from e
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            last_err = e
            raise OSError(str(e)) from e
    raise OSError(str(last_err))


def check_claim_overreach(
    url: str,
    row: Dict[str, Any],
    retries: int = 6,
    retry_wait: float = 5.0,
) -> Dict[str, Any]:
    """Optional System-1 overreach check; only flags when VegaML TTT head (gold-guarded) fires decisively."""
    if url != VEGA_URL or _vega_in_cooldown():
        return {}
    state = {
        "claim": row.get("claim", ""),
        "evidence": row.get("evidence", ""),
        "severity": str(row.get("severity", "")),
    }
    try:
        raw = post_laya(url, state, OVERREACH_QUESTION, retries=retries, retry_wait=retry_wait, mode="auto")
    except OSError:
        return {}
    ans = (raw.get("result") or {}).get("answers", {}).get("claim_overreach") or {}
    return {
        "choice": ans.get("choice"),
        "confidence": float(ans.get("confidence") or 0.0),
        "readout": ans.get("readout", "engine"),
    }


def ask_round_mode_a(
    url: str,
    rnd: str,
    claim_obj: Dict[str, Any],
    objective: str,
    retries: int = 6,
    retry_wait: float = 5.0,
    no_fallback: bool = False,
) -> Dict[str, Any]:
    st = build_state_mode_a(rnd, claim_obj, objective)
    q = {"verdict": QUESTIONS_MODE_A[rnd]}
    round_mode = GATE_MODE if rnd == "r1" else ("engine" if GATE_MODE == "auto" else GATE_MODE)
    raw = post_laya(url, st, q, retries=retries, retry_wait=retry_wait, mode=round_mode, no_fallback=no_fallback)
    ans = (raw.get("result") or {}).get("answers", {}).get("verdict") or {}
    choice = ans.get("choice")
    conf = float(ans.get("confidence") or 0.0)
    if not choice and isinstance(raw.get("verdict"), str):
        v_up = raw["verdict"].upper()
        if v_up in ("PASS", "CORRECT", "YES"):
            choice, conf = POS_CHOICE[rnd], float(raw.get("confidence") or 0.9)
        elif v_up in ("FAIL", "BLOCK", "INCORRECT", "NO"):
            choice, conf = NEG_CHOICE[rnd], float(raw.get("confidence") or 0.9)
    return {"choice": choice, "confidence": conf, "raw": raw, "request": {"state": st, "questions": q}}


def cmd_run(args: argparse.Namespace) -> int:
    rc, claims, rows = load_and_verify_claims(Path(args.claims), [Path.cwd(), AGENT_ROOT, AGENT_ROOT.parent])
    if rc != 0:
        return rc

    explicit_url = args.url
    ci_strict = bool(getattr(args, "ci_strict", False))
    no_fallback = bool(getattr(args, "no_fallback", False) or ci_strict)
    try:
        args.url = resolve_gate_url(explicit_url, no_fallback=no_fallback)
        _validate_ci_url(args.url, ci_strict)
    except ValueError as e:
        print(f"INVALID_INPUT: {e}", file=sys.stderr)
        return 3
    except OSError as e:
        print(f"LAYA_DOWN: {e}", file=sys.stderr)
        return 4

    workers_n = max(1, int(getattr(args, "workers", 3) or 3))

    def _eval_batch(target_url: str, row_indices: Optional[List[int]] = None, target_rows: Optional[List[Dict[str, Any]]] = None) -> None:
        buf = rows if target_rows is None else target_rows
        idxs = list(range(len(buf))) if row_indices is None else row_indices
        batch_tasks = [(idx, rnd) for idx in idxs for rnd in ("r1", "r2", "r3")]

        def _run_one(item: Tuple[int, str]) -> Tuple[int, str, Dict[str, Any]]:
            idx, rnd = item
            res = ask_round_mode_a(
                target_url,
                rnd,
                buf[idx],
                args.objective,
                retries=args.retries,
                retry_wait=args.retry_wait,
                no_fallback=no_fallback,
            )
            return idx, rnd, res

        eff_workers = 1 if target_url == VEGA_URL else workers_n
        with ThreadPoolExecutor(max_workers=eff_workers) as pool:
            for idx, rnd, res in pool.map(_run_one, batch_tasks):
                buf[idx][rnd] = res

    try:
        _eval_batch(args.url)
    except OSError as e:
        print(f"LAYA_DOWN: {e}", file=sys.stderr)
        return 4

    trusted_rounds = [rnd for rnd in ("r1", "r2", "r3") if is_round_trusted(rows, rnd)]
    blocked_idxs = [
        i
        for i, r in enumerate(rows)
        if not str(r.get("kind", "")).startswith("control_") and trusted_rounds and decide_claim(r, trusted_rounds) == "BLOCK"
    ]
    vega_blocked = bool(blocked_idxs)
    adjudicated_decisions: Dict[int, str] = {}
    if (
        (not trusted_rounds or vega_blocked)
        and not explicit_url
        and not no_fallback
        and args.url == VEGA_URL
        and LAYA_FALLBACK_URL != VEGA_URL
        and not _vega_in_cooldown()
    ):
        why_fb = "trusted_rounds=[]" if not trusted_rounds else f"BLOCK->System2-adjudicate({len(blocked_idxs)} claims)"
        print(f"GATE_FALLBACK: {VEGA_URL} {why_fb} -> verifying on {LAYA_FALLBACK_URL}", file=sys.stderr)
        args.url = LAYA_FALLBACK_URL
        try:
            if not trusted_rounds:
                _eval_batch(args.url)
                trusted_rounds = [rnd for rnd in ("r1", "r2", "r3") if is_round_trusted(rows, rnd)]
            else:
                # W06: chỉ phúc thẩm tập con {blocked_idxs + controls} trên System-2 để giảm 50-70% độ trễ
                control_idxs = [i for i, r in enumerate(rows) if str(r.get("kind", "")).startswith("control_")]
                subset_idxs = sorted(set(blocked_idxs + control_idxs))
                adj_rows = [dict(r) for r in rows]
                _eval_batch(args.url, row_indices=subset_idxs, target_rows=adj_rows)
                adj_trusted = [rnd for rnd in ("r1", "r2", "r3") if is_round_trusted([adj_rows[i] for i in subset_idxs], rnd)]
                for bi in blocked_idxs:
                    rows[bi] = adj_rows[bi]
                    adjudicated_decisions[bi] = decide_claim(adj_rows[bi], adj_trusted)
        except OSError as e:
            print(f"LAYA_DOWN: {e}", file=sys.stderr)
            return 4

    for idx, r in enumerate(rows):
        if not r.get("kind", "").startswith("control_"):
            r["decision"] = adjudicated_decisions[idx] if idx in adjudicated_decisions else decide_claim(r, trusted_rounds)
            if getattr(args, "check_overreach", False) and r["decision"] == "ACCEPT":
                ov = check_claim_overreach(args.url, r, retries=args.retries, retry_wait=args.retry_wait)
                if ov:
                    r["overreach"] = ov
                    if ov.get("readout") == "ttt" and ov.get("choice") == "OVERREACH" and ov.get("confidence", 0.0) >= DECISIVE_CONF:
                        r["decision"] = "FLAG"

    ts = time.strftime("%Y%m%dT%H%M%S")
    ws_root = Path(args.ws_root)
    stage_norm = "dg1" if args.stage == "dg12" else args.stage
    raw_file = write_workspace_json(ws_root, args.workspace, f"06_laya_raw_{stage_norm}_{ts}.json", rows)
    engine_url = LAYA_FALLBACK_URL if (args.url == VEGA_URL and _vega_in_cooldown()) else args.url
    summary = build_claim_summary(stage_norm, args.workspace, ts, engine_url, GATE_MODE, trusted_rounds, raw_file, rows)
    summary["gate"] = compute_gate(summary)
    sum_file = write_workspace_json(ws_root, args.workspace, f"06_laya_summary_{stage_norm}_{ts}.json", summary)
    summary["summary_file"] = str(sum_file)
    has_demo = any(c.get("kind") == "demo" or str(c.get("id", "")).startswith("D-") for c in claims)
    if args.stage == "dg12" or (args.stage == "dg1" and has_demo):
        dg2_file = write_workspace_json(ws_root, args.workspace, f"06_laya_summary_dg2_{ts}.json", {**summary, "stage": "dg2"})
        summary["dg2_summary_file"] = str(dg2_file)
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0 if summary["gate"] == "PASS" else 2


def cmd_resolve(args: argparse.Namespace) -> int:
    return _scoring.resolve_flags(args, agent_root=AGENT_ROOT, fallback_state_root=FALLBACK_STATE_ROOT)


def ask_debate_review(
    url: str,
    filename: str,
    diff_text: str,
    objective: str,
    workflow: str,
    is_fencing: bool,
    retries: int = 6,
    retry_wait: float = 5.0,
) -> Dict[str, Any]:
    return _debate.ask_debate_review(
        url, filename, diff_text, objective, workflow, is_fencing,
        retries=retries, retry_wait=retry_wait, post_fn=post_laya,
    )


def cmd_review(args: argparse.Namespace) -> int:
    return _debate.cmd_review(args, resolve_url_fn=resolve_gate_url, post_fn=post_laya, fallback_state_root=FALLBACK_STATE_ROOT)


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="Laya Decision Gate CLI (Mode A Claim & Mode B Debate Review)")
    sub = p.add_subparsers(dest="subcommand", required=True)

    p_run = sub.add_parser("run", help="Run Mode A Calibrated Claim Gate (dg0, dg1, dg2, dg12, dg3)")
    p_run.add_argument("--stage", required=True, choices=["dg0", "dg1", "dg2", "dg12", "dg3"])
    p_run.add_argument("--workspace", required=True)
    p_run.add_argument("--claims", required=True)
    p_run.add_argument("--objective", default="Kiểm định kỹ thuật theo chuẩn Master Workflow")
    p_run.add_argument("--url", default=None, help="Override engine; default = Vega :8222 if healthy else Laya :8200")
    p_run.add_argument("--ws-root", default=str(DEFAULT_WS_ROOT))
    p_run.add_argument("--retries", type=int, default=6)
    p_run.add_argument("--retry-wait", type=float, default=5.0)
    p_run.add_argument("--workers", type=int, default=3, help="Concurrent requests for Laya (VegaML auto-caps to 1)")
    p_run.add_argument("--check-overreach", action="store_true", help="Run VegaML TTT claim_overreach guard on ACCEPTed claims")
    p_run.add_argument("--ci-strict", action="store_true", help="W08: require HTTPS on remote URLs and disable silent fallback")
    p_run.add_argument("--no-fallback", action="store_true", help="W08: disable fallback from primary engine")

    p_res = sub.add_parser("resolve", help="Resolve a FLAG claim with REF: evidence into 04_decisions")
    p_res.add_argument("--workspace", required=True)
    p_res.add_argument("--stage", required=True, choices=["dg0", "dg1", "dg2", "dg3", "dg3review"])
    p_res.add_argument("--id", required=True)
    p_res.add_argument("--reason", "--evidence", dest="reason", required=True)
    p_res.add_argument("--ws-root", default=str(DEFAULT_WS_ROOT))

    p_rev = sub.add_parser("review", help="Run Mode B Agentic Debate Review on git diff (hunk-windowed)")
    p_rev.add_argument("--workspace", required=True)
    p_rev.add_argument("--repo", default=".")
    p_rev.add_argument("--base", default="", help="Optional base ref/SHA for MR diff (uses 3-dot merge-base)")
    p_rev.add_argument("--head", default="HEAD", help="Head ref/SHA when --base is set (default: HEAD)")
    p_rev.add_argument("--scope", default="", help="Optional scope_*.json to prioritize high-risk Tier-1 files")
    p_rev.add_argument("--max-files", type=int, default=20, help="Max prioritized files for Mode B (0=unlimited)")
    p_rev.add_argument("--max-windows", type=int, default=4, help="Max @@ hunk windows per file (<= 3800 chars/window)")
    p_rev.add_argument("--unified", type=int, default=0, help="Unified diff context lines (0=auto: 12 for --base, 30 for HEAD)")
    p_rev.add_argument(
        "--include-tests",
        action="store_true",
        default=False,
        help="Include test files in Mode B debate review (default: skip test files to focus on main code)",
    )
    p_rev.add_argument("--diff-file", default="")
    p_rev.add_argument("--fencing", default="")
    p_rev.add_argument("--objective", default="Đảm bảo thay đổi an toàn, đúng kiến trúc và không lặp logic")
    p_rev.add_argument("--workflow", default="1. Nhận input 2. Xử lý theo thiết kế đã duyệt 3. Trả kết quả an toàn")
    p_rev.add_argument("--max-rounds", type=int, default=3)
    p_rev.add_argument("--url", default=None, help="Override engine; default = Vega :8222 if healthy else Laya :8200")
    p_rev.add_argument("--ws-root", default=str(DEFAULT_WS_ROOT))
    p_rev.add_argument("--retries", type=int, default=6)
    p_rev.add_argument("--retry-wait", type=float, default=5.0)

    p_bt = sub.add_parser("backtest", help="Backtest calibration on saved raw JSON files")
    p_bt.add_argument("--r1", required=True)
    p_bt.add_argument("--r23", default="")
    return p


def main(argv: Optional[List[str]] = None) -> int:
    args = build_parser().parse_args(argv)
    dispatch = {"run": cmd_run, "resolve": cmd_resolve, "review": cmd_review, "backtest": cmd_backtest}
    return dispatch.get(args.subcommand, lambda _a: 3)(args)


if __name__ == "__main__":
    sys.exit(main())
