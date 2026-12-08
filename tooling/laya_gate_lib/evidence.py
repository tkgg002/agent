"""Evidence normalization, REF: file:line verification, and workspace artifact I/O."""
from __future__ import annotations

import datetime as dt
import json
import re
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

AGENT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_WS_ROOT = AGENT_ROOT / "memory" / "workspaces"
FALLBACK_STATE_ROOT = AGENT_ROOT / ".agents" / "state" / "workspaces"

REF_HEADER_RE = re.compile(r"^REF:\s*(\S+?):(\d+)(?:-(\d+))?\s*$", re.M)
INLINE_REF_RE = re.compile(r"REF:\s*(\S+?):(\d+)(?:-(\d+))?")


def norm_ws(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def now_iso() -> str:
    return dt.datetime.now(dt.timezone(dt.timedelta(hours=7))).isoformat(timespec="seconds")


def resolve_ref_path(raw_path: str, base_dirs: List[Path]) -> Optional[Path]:
    p = Path(raw_path)
    if p.is_absolute():
        return p if p.is_file() else None
    for base in base_dirs:
        cand = (base / p).resolve()
        if cand.is_file():
            return cand
    return None


def _normalize_evidence_str(claim_obj: Dict[str, Any], base_dirs: List[Path]) -> str:
    ev = claim_obj.get("evidence")
    items: List[Dict[str, Any]] = []
    if isinstance(ev, list):
        str_parts = [x.strip() for x in ev if isinstance(x, str) and x.strip()]
        if str_parts and not any(isinstance(x, dict) for x in ev):
            return "\n".join(str_parts)
        items.extend(x for x in ev if isinstance(x, dict))
    elif isinstance(ev, dict):
        items.append(ev)
    elif isinstance(ev, str) and ev.strip():
        return ev
    if not items and claim_obj.get("file") and claim_obj.get("lines"):
        items.append({"file": claim_obj["file"], "lines": claim_obj["lines"]})
    if not items:
        return str(ev or "")
    out_blocks: List[str] = []
    for it in items:
        fpath = str(it.get("file") or it.get("path") or "")
        lrange = str(it.get("lines") or it.get("line") or "1-1")
        quote = str(it.get("quote") or it.get("content") or "")
        if not quote and fpath:
            target = resolve_ref_path(fpath, base_dirs)
            if target:
                m_lr = re.match(r"^(\d+)(?:-(\d+))?$", lrange.strip())
                if m_lr:
                    s_ln = int(m_lr.group(1))
                    e_ln = int(m_lr.group(2) or m_lr.group(1))
                    flines = target.read_text(encoding="utf-8", errors="ignore").splitlines()
                    quote = "\n".join(flines[max(0, s_ln - 1) : e_ln])
        out_blocks.append(f"REF: {fpath}:{lrange}\n{quote}".rstrip())
    return "\n".join(out_blocks)


def verify_evidence(claim_obj: Dict[str, Any], base_dirs: Optional[List[Path]] = None) -> Tuple[bool, str]:
    """Verify that every REF: path:start-end exists and its quoted lines match the actual file."""
    bases = base_dirs or [Path.cwd(), AGENT_ROOT, AGENT_ROOT.parent]
    evidence = _normalize_evidence_str(claim_obj, bases)
    claim_obj["evidence"] = evidence
    blocks = re.split(r"(?m)^(?=REF:|DEMO:)", evidence)
    refs = [b for b in blocks if b.startswith("REF:")]
    if not refs and claim_obj.get("kind") != "demo":
        return False, "thiếu REF: <path>:<start>-<end>"
    for block in refs:
        lines = block.splitlines()
        m = REF_HEADER_RE.match(lines[0])
        if not m:
            return False, f"sai cú pháp header REF: {lines[0][:80]}"
        raw_path, start_s, end_s = m.groups()
        start_line = int(start_s)
        end_line = int(end_s or start_s)
        if start_line < 1 or end_line < start_line:
            return False, f"số dòng không hợp lệ {raw_path}:{start_line}-{end_line}"
        target = resolve_ref_path(raw_path, bases)
        if not target:
            return False, f"không tồn tại file {raw_path}"
        file_lines = target.read_text(encoding="utf-8", errors="ignore").splitlines()
        if end_line > len(file_lines):
            return False, f"vượt quá tổng số dòng ({len(file_lines)}) của {raw_path}:{start_line}-{end_line}"
        actual_slice = file_lines[start_line - 1 : end_line]
        actual_norm = {norm_ws(l) for l in actual_slice if norm_ws(l)}
        actual_joined = norm_ws("\n".join(actual_slice))
        quoted = [norm_ws(l) for l in lines[1:] if norm_ws(l)]
        if not quoted:
            return False, f"REF rỗng (không có dòng trích dẫn) tại {raw_path}:{start_line}-{end_line}"
        bad = [q for q in quoted if q not in actual_norm and q not in actual_joined]
        if bad:
            return False, f"trích dẫn không khớp {raw_path}:{start_line}-{end_line}: {bad[0][:60]}"
    return True, ""


def load_and_verify_claims(
    claims_path: Path,
    base_dirs: Optional[List[Path]] = None,
) -> Tuple[int, List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Load claims JSON, enforce control counts (>=2 control_false, >=1 control_true), and verify REFs."""
    if not claims_path.is_file():
        print(f"INVALID_INPUT: không tìm thấy file claims {claims_path}", file=sys.stderr)
        return 3, [], []
    try:
        raw_loaded = json.loads(claims_path.read_text(encoding="utf-8"))
    except ValueError as e:
        print(f"INVALID_INPUT: JSON không hợp lệ: {e}", file=sys.stderr)
        return 3, [], []
    if isinstance(raw_loaded, dict) and isinstance(raw_loaded.get("claims"), list):
        claims = raw_loaded["claims"]
    elif isinstance(raw_loaded, list):
        claims = raw_loaded
    else:
        print("INVALID_INPUT: file claims phải là JSON array hoặc object chứa mảng 'claims'", file=sys.stderr)
        return 3, [], []
    if not claims or not all(isinstance(c, dict) for c in claims):
        print("INVALID_INPUT: mỗi phần tử trong claims phải là JSON object (dict)", file=sys.stderr)
        return 3, [], []
    for c in claims:
        raw_kind = c.get("kind") if c.get("kind") not in (None, "") else c.get("type")
        ctrl = c.get("control")
        if raw_kind in (None, ""):
            if isinstance(ctrl, bool):
                raw_kind = "control_true" if ctrl else "control_false"
            elif isinstance(ctrl, str) and ctrl.strip().lower() in ("true", "1", "control_true"):
                raw_kind = "control_true"
            elif isinstance(ctrl, str) and ctrl.strip().lower() in ("false", "0", "control_false"):
                raw_kind = "control_false"
            elif isinstance(ctrl, str) and ctrl.strip():
                raw_kind = ctrl.strip()
            else:
                raw_kind = "claim"
        elif isinstance(raw_kind, bool):
            raw_kind = "control_true" if raw_kind else "control_false"
        c["kind"] = str(raw_kind).strip()
    f_cnt = sum(1 for c in claims if c.get("kind", "").startswith("control_false"))
    t_cnt = sum(1 for c in claims if c.get("kind", "").startswith("control_true"))
    if f_cnt < 2 or t_cnt < 1:
        print(
            f"INVALID_INPUT: cần ≥2 control_false (got {f_cnt}) và ≥1 control_true (got {t_cnt}) trong mỗi batch (calibration_ok=False)",
            file=sys.stderr,
        )
        return 3, [], []

    bases = base_dirs or [Path.cwd(), AGENT_ROOT, AGENT_ROOT.parent]
    rows: List[Dict[str, Any]] = []
    for c in claims:
        if c.get("kind", "").startswith("control_"):
            ev_norm = _normalize_evidence_str(c, bases).strip()
            if not ev_norm:
                print(f"INVALID_INPUT: control claim {c.get('id')} thiếu evidence/REF", file=sys.stderr)
                return 3, [], []
            c["evidence"] = ev_norm
            ok, why = verify_evidence(c, bases) if c["evidence"].startswith("REF:") else (True, "")
            if not ok:
                print(f"INVALID_INPUT: control claim {c.get('id')} sai REF: {why}", file=sys.stderr)
                return 3, [], []
        else:
            ok, why = verify_evidence(c, bases)
        rows.append({**c, "evidence_ok": ok, "evidence_error": why})
    return 0, claims, rows


def write_workspace_json(
    ws_root: Path, workspace: str, filename: str, payload: Any, fallback_state_root: Path = FALLBACK_STATE_ROOT
) -> Path:
    """Write JSON to workspace directory; fall back to .agents/state only on sandbox PermissionError."""
    content = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    for base in (ws_root / workspace, fallback_state_root / workspace):
        try:
            base.mkdir(parents=True, exist_ok=True)
            target = base / filename
            target.write_text(content, encoding="utf-8")
            return target
        except PermissionError:
            continue
    raise PermissionError(f"Cannot write {filename} in {ws_root / workspace} or {fallback_state_root / workspace}")


def find_summary_files(
    ws_root: Path, workspace: str, stage: str, fallback_state_root: Path = FALLBACK_STATE_ROOT
) -> List[Path]:
    pattern = f"06_laya_summary_{stage}_*.json"
    found: List[Path] = []
    for root in (ws_root / workspace, fallback_state_root / workspace):
        try:
            if root.exists():
                found.extend(root.glob(pattern))
        except OSError:
            continue
    return sorted(found, key=lambda p: p.name)


def build_claim_summary(
    stage_norm: str, workspace: str, ts: str, engine_url: str, engine_mode: str,
    trusted_rounds: List[str], raw_file: Path, rows: List[Dict[str, Any]],
) -> Dict[str, Any]:
    return {
        "mode": "claim", "stage": stage_norm, "workspace": workspace, "ts": ts,
        "engine_url": engine_url, "engine_mode": engine_mode,
        "trusted_rounds": trusted_rounds, "raw_file": str(raw_file),
        "claims": [
            {
                "id": r["id"], "kind": r.get("kind", "claim"), "basis": r.get("basis", "code"),
                "claim": r["claim"], "decision": r["decision"], "resolved": None,
                "evidence_error": r.get("evidence_error", ""),
                **({"overreach": r["overreach"]} if "overreach" in r else {}),
                "rounds": {rnd: {"choice": r[rnd]["choice"], "confidence": round(r[rnd]["confidence"], 4)} for rnd in ("r1", "r2", "r3")},
            }
            for r in rows if "decision" in r
        ],
    }
