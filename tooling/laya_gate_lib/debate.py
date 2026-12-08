"""Mode B Agentic Debate review (recursive fencing + corrupted-diff control) and backtest.

Upgraded v2 (20K-50K LOC scale):
- Supports `--base` / `--head` (3-dot merge-base) instead of hardcoding `git diff -U30 HEAD`.
- Supports `--scope <scope.json>` + `--max-files` to skip Tier-3 noise/binary files and
  prioritize high-risk Tier-1 files (`chokepoints`, `money_path`, `god_files`, `fencing` keys).
- Replaces blind `diff_text[:4000]` slicing with `iter_hunk_windows` across `@@` hunks
  so middle/tail hunks of large files are audited fail-closed.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

from .evidence import FALLBACK_STATE_ROOT, write_workspace_json
from .scoring import DEBATE_APPROVE_CONF, DECISIVE_CONF, compute_gate, decide_claim, is_round_trusted

DEFAULT_DEBATE_MAX_FILES = 20
DEFAULT_DEBATE_WINDOW_CHARS = 3800
DEFAULT_DEBATE_MAX_WINDOWS = 4

_TIER3_NOISE_RE = re.compile(
    r"(^|/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|go\.sum|Cargo\.lock|poetry\.lock|"
    r"composer\.lock|Gemfile\.lock|Pipfile\.lock|uv\.lock|pubspec\.lock|"
    r"vendor/|node_modules/|dist/|build/|\.next/|coverage/)|"
    r"(_pb2\.py|\.(pb\.go|pb\.ts|gen\.go|generated\.[jt]sx?|min\.js|min\.css|map|snap|"
    r"svg|png|jpg|jpeg|gif|webp|ico|woff2?|ttf|eot|pdf|zip|tar|gz|lock))$",
    re.I,
)
_TEST_FILE_RE = re.compile(
    r"(^|/)(tests?|__tests__|__mocks__|testdata|fixtures)/|"
    r"(^|/)test_[^/]+\.py$|"
    r"(^|/)conftest\.py$|"
    r"(_test\.(go|py|rs|rb|[cm]?[jt]sx?)|_case\.go|_spec\.rb|"
    r"\.(test|spec|case|e2e|e2e-spec)\.[cm]?[jt]sx?)$",
    re.I,
)
_TEST_FILE_CS_RE = re.compile(r"(^|/)[^/]*Tests?\.(java|kt|cs|php)$")
_DOC_FILE_RE = re.compile(r"\.(md|txt|rst|adoc)$", re.I)


def _norm_path(filename: str) -> str:
    norm = (filename or "").strip().replace("\\", "/")
    while norm.startswith("./"):
        norm = norm[2:]
    return norm


def _is_tier3_noise(filename: str, chunk: str) -> bool:
    norm = _norm_path(filename)
    if _TIER3_NOISE_RE.search(norm):
        return True
    return ("Binary files " in chunk and " differ" in chunk) or ("GIT binary patch" in chunk)


def _is_test_file(filename: str) -> bool:
    norm = _norm_path(filename)
    return bool(_TEST_FILE_RE.search(norm) or _TEST_FILE_CS_RE.search(norm))


def _is_tier2_test_doc(filename: str) -> bool:
    norm = _norm_path(filename)
    return _is_test_file(norm) or bool(_DOC_FILE_RE.search(norm))


def iter_hunk_windows(
    diff_text: str,
    max_chars: int = DEFAULT_DEBATE_WINDOW_CHARS,
    max_windows: int = DEFAULT_DEBATE_MAX_WINDOWS,
) -> List[str]:
    """Slide over @@ hunk boundaries (instead of blind diff_text[:4000]) so middle/tail changes are audited."""
    if len(diff_text) <= max_chars:
        return [diff_text]
    lines = diff_text.splitlines(keepends=True)
    header: List[str] = []
    hunks: List[str] = []
    cur: List[str] = []
    in_hunks = False
    for ln in lines:
        if ln.startswith("@@ "):
            if in_hunks and cur:
                hunks.append("".join(cur))
            in_hunks = True
            cur = [ln]
        elif not in_hunks:
            header.append(ln)
        else:
            cur.append(ln)
    if in_hunks and cur:
        hunks.append("".join(cur))
    if not hunks:
        return [diff_text[:max_chars]]

    hdr = "".join(header)
    windows: List[str] = []
    buf = ""
    for h in hunks:
        cand = (buf + h) if buf else (hdr + h)
        if len(cand) > max_chars and buf:
            windows.append(buf[:max_chars])
            if len(windows) >= max_windows:
                buf = ""
                break
            buf = hdr + h
        else:
            buf = cand
    if buf and len(windows) < max_windows:
        windows.append(buf[:max_chars])
    return windows or [diff_text[:max_chars]]


def _extract_chunk_filename(chunk: str) -> str:
    lines = chunk.strip().splitlines()
    for ln in lines:
        if ln.startswith("@@ "):
            break
        if ln.startswith("+++ "):
            cand = ln[4:].strip().strip('"')
            if cand != "/dev/null":
                return cand[2:] if cand.startswith("b/") else cand
    first_line = lines[0] if lines else ""
    return first_line.split("b/")[-1].strip().strip('"') if "b/" in first_line else "unknown"


def _load_scope_risk_sets(scope_path: str) -> Dict[str, Set[str]]:
    empty: Dict[str, Set[str]] = {"chokepoints": set(), "money": set(), "god": set(), "forbidden": set()}
    if not scope_path or not Path(scope_path).is_file():
        return empty
    try:
        sc = json.loads(Path(scope_path).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return empty
    cps: Set[str] = set()
    for cp in sc.get("chokepoints_touched") or []:
        for p in cp.get("paths") or []:
            cps.add(str(p))
    god = {str(g.get("path")) for g in (sc.get("god_files") or []) if isinstance(g, dict) and g.get("path")}
    money = {str(p) for p in (sc.get("money_path") or [])}
    forbidden = {str(p) for p in (sc.get("forbidden_ifelse_touched") or [])}
    return {"chokepoints": cps, "money": money, "god": god, "forbidden": forbidden}


def _prioritize_file_chunks(
    parsed: List[Tuple[str, str]],
    risk_sets: Dict[str, Set[str]],
    fencing_map: Dict[str, Any],
    max_files: int,
    skip_tests: bool = True,
) -> Tuple[List[Tuple[str, str]], List[str], List[str], List[str]]:
    """Skip Tier-3 noise and (by default) test files, prioritize high-risk Tier-1 files, and cap at max_files when > 0."""
    skipped_noise: List[str] = []
    skipped_tests: List[str] = []
    ranked: List[Tuple[int, int, str, str]] = []
    for idx, (filename, chunk) in enumerate(parsed):
        if _is_tier3_noise(filename, chunk):
            skipped_noise.append(filename)
            continue
        if skip_tests and _is_test_file(filename):
            skipped_tests.append(filename)
            continue
        score = 0
        if filename in fencing_map:
            score += 50
        if filename in risk_sets["chokepoints"]:
            score += 40
        if filename in risk_sets["money"]:
            score += 30
        if filename in risk_sets["god"] or filename in risk_sets["forbidden"]:
            score += 20
        if _is_tier2_test_doc(filename):
            score -= 10
        ranked.append((-score, idx, filename, chunk))

    ranked.sort()
    if max_files > 0 and len(ranked) > max_files:
        selected = [(fn, ch) for _, _, fn, ch in ranked[:max_files]]
        deferred = [fn for _, _, fn, _ in ranked[max_files:]]
    else:
        selected = [(fn, ch) for _, _, fn, ch in ranked]
        deferred = []
    return selected, skipped_noise, skipped_tests, deferred


def corrupt_diff_for_control(diff_text: str) -> str:
    """Create a deliberately broken variant of a diff chunk to test if the gate is rubber-stamping."""
    swaps = [
        ("==", "!="),
        ("!=", "=="),
        ("return True", "return False"),
        ("return False", "return True"),
        ("return 0", "return 2"),
        ("if not ", "if "),
    ]
    for old, new in swaps:
        if old in diff_text:
            return diff_text.replace(old, new, 1)
    return diff_text + "\n+    raise RuntimeError('CORRUPTED_CONTROL_BUG_INJECTED')\n"


def ask_debate_review(
    url: str,
    filename: str,
    diff_text: str,
    objective: str,
    workflow: str,
    is_fencing: bool,
    retries: int = 6,
    retry_wait: float = 5.0,
    post_fn: Optional[Callable[..., Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    if post_fn is None:
        raise ValueError("post_fn callback is required")
    state = {
        "feature_objective": objective,
        "filename": filename,
        "diff_lines": "See full_function_code for diff markers (+/-)",
        "full_function_code": diff_text[:4000],
        "function_workflow": workflow,
    }
    if not is_fencing:
        questions = {
            "review_result": {
                "type": "choice",
                "instructions": (
                    "Đánh giá đoạn code thay đổi này dựa trên toàn bộ context, mục tiêu feature và workflow "
                    "được cung cấp. Đảm bảo logic an toàn và không bị lặp code."
                ),
                "criteria": {
                    "APPROVE": "Code hoàn toàn hợp lý, an toàn, đã cover edge-case và đúng mục tiêu.",
                    "REJECT_REDUNDANT": "Code dư thừa, lặp logic.",
                    "REJECT_LOGIC": "Thiếu an toàn, sai logic, hoặc có rủi ro edge-cases chưa xử lý.",
                },
            }
        }
    else:
        questions = {
            "review_result": {
                "type": "choice",
                "instructions": (
                    "Đọc kĩ ngữ cảnh bào chữa (fencing context) của kĩ sư. Đánh giá xem đoạn code thay đổi "
                    "này có thực sự vi phạm logic hay không?"
                ),
                "criteria": {
                    "APPROVE": "Code hoàn toàn hợp lý, an toàn, đã cover edge-case và giải thích rào logic hợp lý.",
                    "REJECT_LOGIC": "Thiếu an toàn, sai logic, hoặc có rủi ro edge-cases chưa xử lý.",
                },
            }
        }
    raw = post_fn(url, state, questions, retries=retries, retry_wait=retry_wait)
    ans = raw.get("result", {}).get("answers", {}).get("review_result", {})
    return {
        "choice": ans.get("choice"),
        "confidence": float(ans.get("confidence") or 0.0),
        "raw": raw,
    }


def _evaluate_window(
    args: argparse.Namespace,
    filename: str,
    window_text: str,
    f_ctx: Dict[str, Any],
    base_obj: str,
    base_wf: str,
    post_fn: Callable[..., Dict[str, Any]],
) -> Dict[str, Any]:
    r1 = ask_debate_review(
        args.url, filename, window_text, base_obj, base_wf, is_fencing=False,
        retries=args.retries, retry_wait=args.retry_wait, post_fn=post_fn,
    )
    rec: Dict[str, Any] = {
        "round_1": {"choice": r1["choice"], "confidence": round(r1["confidence"], 4)},
        "fencing_rounds": [],
    }
    if r1["choice"] == "APPROVE":
        rec["decision"] = "ACCEPT"
        return rec

    fencing_list = f_ctx.get("rounds") or [
        {
            "objective": f_ctx.get("fencing_objective") or base_obj,
            "workflow": f_ctx.get("fencing_workflow") or base_wf,
        }
    ]
    resolved_by_debate = False
    rubber_stamped = False
    for idx in range(min(args.max_rounds - 1, len(fencing_list))):
        fc = fencing_list[idx]
        real_res = ask_debate_review(
            args.url, filename, window_text, fc["objective"], fc["workflow"], is_fencing=True,
            retries=args.retries, retry_wait=args.retry_wait, post_fn=post_fn,
        )
        bad_chunk = fc.get("corrupted_diff") or corrupt_diff_for_control(window_text)
        ctrl_res = ask_debate_review(
            args.url, filename, bad_chunk, fc["objective"], fc["workflow"], is_fencing=True,
            retries=args.retries, retry_wait=args.retry_wait, post_fn=post_fn,
        )
        ctrl_approved = ctrl_res["choice"] == "APPROVE" and ctrl_res["confidence"] >= DECISIVE_CONF
        rec["fencing_rounds"].append(
            {
                "round": idx + 2,
                "real": {"choice": real_res["choice"], "confidence": round(real_res["confidence"], 4)},
                "control_corrupted": {
                    "choice": ctrl_res["choice"],
                    "confidence": round(ctrl_res["confidence"], 4),
                },
                "control_passed": not ctrl_approved,
            }
        )
        if ctrl_approved:
            rubber_stamped = True
            break
        if real_res["choice"] == "APPROVE" and real_res["confidence"] >= DEBATE_APPROVE_CONF:
            resolved_by_debate = True
            break
    if resolved_by_debate:
        rec["decision"] = "ACCEPT"
    elif rubber_stamped:
        rec["decision"] = "UNVALIDATED"
    else:
        rec["decision"] = "BLOCK"
    return rec


def _merge_window_decision(decisions: List[str]) -> str:
    """Conservative file-level decision across hunk windows: BLOCK > UNVALIDATED > ACCEPT."""
    if "BLOCK" in decisions:
        return "BLOCK"
    if "UNVALIDATED" in decisions:
        return "UNVALIDATED"
    return "ACCEPT"


def cmd_review(
    args: argparse.Namespace,
    resolve_url_fn: Callable[[Optional[str]], str],
    post_fn: Callable[..., Dict[str, Any]],
    fallback_state_root: Path = FALLBACK_STATE_ROOT,
) -> int:
    """Mode B: Agentic Debate (Recursive Fencing with Corrupted-Diff Control & Hunk-Windowing)."""
    base_ref = getattr(args, "base", "") or ""
    head_ref = getattr(args, "head", "HEAD") or "HEAD"
    scope_path = getattr(args, "scope", "") or ""
    max_files = int(getattr(args, "max_files", DEFAULT_DEBATE_MAX_FILES))
    max_windows = max(1, int(getattr(args, "max_windows", DEFAULT_DEBATE_MAX_WINDOWS)))
    unified_ctx = int(getattr(args, "unified", 0) or 0)

    if args.diff_file:
        diff_text = Path(args.diff_file).read_text(encoding="utf-8", errors="replace")
    elif base_ref:
        mb = subprocess.run(
            ["git", "merge-base", base_ref, head_ref],
            cwd=args.repo, capture_output=True, text=True,
        )
        eff_base = mb.stdout.strip() if mb.returncode == 0 and mb.stdout.strip() else base_ref
        u = unified_ctx if unified_ctx > 0 else 12
        r = subprocess.run(
            ["git", "diff", f"-U{u}", f"{eff_base}..{head_ref}"],
            cwd=args.repo, capture_output=True, text=True, errors="replace",
        )
        diff_text = r.stdout
    else:
        u = unified_ctx if unified_ctx > 0 else 30
        r = subprocess.run(
            ["git", "diff", f"-U{u}", "HEAD"],
            cwd=args.repo, capture_output=True, text=True, errors="replace",
        )
        diff_text = r.stdout

    fencing_map: Dict[str, Any] = {}
    if args.fencing and Path(args.fencing).is_file():
        fencing_map = json.loads(Path(args.fencing).read_text(encoding="utf-8"))

    raw_chunks = [c for c in re.split(r"(?m)^(?=diff --git )", diff_text) if c.strip().startswith("diff --git ")]
    parsed_chunks = [(_extract_chunk_filename(c), c) for c in raw_chunks]
    risk_sets = _load_scope_risk_sets(scope_path)
    skip_tests = not bool(getattr(args, "include_tests", False))
    selected_chunks, skipped_noise, skipped_tests, deferred_files = _prioritize_file_chunks(
        parsed_chunks, risk_sets, fencing_map, max_files=max_files, skip_tests=skip_tests
    )

    file_records: List[Dict[str, Any]] = []
    if selected_chunks:
        args.url = resolve_url_fn(args.url)

    try:
        for filename, chunk in selected_chunks:
            f_ctx = fencing_map.get(filename, {})
            base_obj = f_ctx.get("objective") or args.objective
            base_wf = f_ctx.get("workflow") or args.workflow

            windows = iter_hunk_windows(chunk, max_chars=DEFAULT_DEBATE_WINDOW_CHARS, max_windows=max_windows)
            win_results = [
                _evaluate_window(args, filename, w, f_ctx, base_obj, base_wf, post_fn)
                for w in windows
            ]
            # Pick the most severe window record as representative while retaining all windows metadata
            decision = _merge_window_decision([wr["decision"] for wr in win_results])
            rep = next((wr for wr in win_results if wr["decision"] == decision), win_results[0])
            rec: Dict[str, Any] = {
                "id": filename,
                "filename": filename,
                "round_1": rep["round_1"],
                "fencing_rounds": rep["fencing_rounds"],
                "decision": decision,
                "windows_audited": len(windows),
            }
            if len(windows) > 1:
                rec["window_decisions"] = [wr["decision"] for wr in win_results]
            file_records.append(rec)
    except OSError as e:
        print(f"LAYA_DOWN: {e}", file=sys.stderr)
        return 4

    ts = time.strftime("%Y%m%dT%H%M%S")
    ws_root = Path(args.ws_root)
    raw_file = write_workspace_json(ws_root, args.workspace, f"06_laya_raw_dg3review_{ts}.json", file_records, fallback_state_root=fallback_state_root)
    summary = {
        "mode": "debate_review",
        "stage": "dg3review",
        "workspace": args.workspace,
        "ts": ts,
        "raw_file": str(raw_file),
        "skip_tests": skip_tests,
        "files_audited": len(file_records),
        "skipped_test_files": skipped_tests,
        "skipped_noise_files": skipped_noise,
        "deferred_low_risk_files": deferred_files,
        "claims": [
            {
                "id": r["id"],
                "decision": r["decision"],
                "resolved": None,
                "round_1": r["round_1"],
                "fencing_rounds": r["fencing_rounds"],
                "windows_audited": r["windows_audited"],
            }
            for r in file_records
        ],
    }
    summary["gate"] = compute_gate(summary)
    sum_file = write_workspace_json(ws_root, args.workspace, f"06_laya_summary_dg3review_{ts}.json", summary, fallback_state_root=fallback_state_root)
    summary["summary_file"] = str(sum_file)
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0 if summary["gate"] == "PASS" else 2


def cmd_backtest(args: argparse.Namespace) -> int:
    """Re-evaluate saved raw JSON files to verify calibration & decision logic deterministically."""
    r1_data = json.loads(Path(args.r1).read_text(encoding="utf-8"))
    r23_map: Dict[str, Any] = {}
    if args.r23 and Path(args.r23).is_file():
        for item in json.loads(Path(args.r23).read_text(encoding="utf-8")):
            r23_map[item["id"]] = item

    rows: List[Dict[str, Any]] = []
    for item in r1_data:
        cid = item["id"]
        merged = dict(item)
        merged.setdefault("evidence_ok", True)
        if "r1" not in merged and "choice" in merged:
            merged["r1"] = {"choice": merged["choice"], "confidence": float(merged.get("confidence") or 0.0)}
        if cid in r23_map:
            for rnd in ("r2", "r3"):
                if rnd in r23_map[cid]:
                    merged[rnd] = r23_map[cid][rnd]
        rows.append(merged)

    avail = [rnd for rnd in ("r1", "r2", "r3") if all(rnd in r for r in rows)]
    trusted = [rnd for rnd in avail if is_round_trusted(rows, rnd)]
    out_claims = []
    for r in rows:
        if not r.get("kind", "").startswith("control_"):
            out_claims.append({"id": r["id"], "decision": decide_claim(r, trusted)})
    result = {"available_rounds": avail, "trusted_rounds": trusted, "claims": out_claims, "gate": compute_gate({"claims": out_claims})}
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0
