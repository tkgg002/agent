"""Clean-room isolation, approval scanning, gate status, and audit report checks."""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from .constants import (
    APPROVE,
    AUDIT_REQUIRED_PATTERNS,
    READ_ARG_KEYS,
)
from .transcript import calls

CLEAN_ROOM_MODE_RE = re.compile(r"^\s*mode\s*:\s*clean-room\b", re.I | re.M)
CLEAN_ROOM_FORBIDDEN_RE = re.compile(r"^\s*clean_room_forbidden_sources\s*:\s*(.+)$", re.I | re.M)
CLEAN_ROOM_SPEC_RE = re.compile(r"clean-room\s+approved\s+spec", re.I)
# G-01: task clean-room chỉ mở S4 khi cả dòng là lệnh khởi động.
CLEAN_ROOM_START = re.compile(r"^\s*(BẮT\s*ĐẦU|APPROVE)\s*[.!]?\s*$", re.I | re.M)
# G-03: mỗi rule trong Clean-Room Approved Spec phải có REF: path:line.
SPEC_RULE_RE = re.compile(r"^[ \t]*(?:[-*][ \t]*|\|[ \t]*)?\**(C?R-?\d+)\b[^:\n|]*\**[ \t]*[:.|]", re.I | re.M)
SPEC_REF_RE = re.compile(r"REF:\s*`?\S+:\d+")
SPEC_REJECT_RE = re.compile(
    r"(\[(?:REJECTED|NO_EVIDENCE|UNVERIFIED|BLOCKED)\]|trạng\s+thái\s*:\s*(?:REJECTED|BLOCK|NO_EVIDENCE))",
    re.I,
)


def laya_gate_status(ws: Optional[str], stage: str, ws_root: Path, fallback_ws_root: Path) -> Optional[str]:
    if not ws:
        return None
    primary = ws_root / ws
    candidates: List[Path] = []
    for folder in (primary, fallback_ws_root / ws):
        try:
            if folder.exists():
                candidates.extend(folder.glob(f"06_laya_summary_{stage}_*.json"))
        except OSError:
            continue
    if not candidates:
        return None
    latest = sorted(candidates, key=lambda p: p.name)[-1]
    try:
        return json.loads(latest.read_text(encoding="utf-8")).get("gate")
    except OSError:
        return None


def clean_room_config(
    ws: Optional[str], ws_root: Path, suffix: Optional[str] = None
) -> Tuple[bool, List[str]]:
    if not ws:
        return False, []
    ws_dir = ws_root / ws
    req_files: List[Path] = []
    try:
        if ws_dir.exists():
            if suffix and (ws_dir / f"01_requirements_{suffix}.md").is_file():
                req_files = [ws_dir / f"01_requirements_{suffix}.md"]
            else:
                req_files = sorted(ws_dir.glob("01_requirements*.md"), key=lambda p: p.stat().st_mtime)
    except OSError:
        return False, []
    if not req_files:
        return False, []
    try:
        text = req_files[-1].read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return False, []
    is_cr = bool(CLEAN_ROOM_MODE_RE.search(text))
    forbidden: List[str] = []
    m = CLEAN_ROOM_FORBIDDEN_RE.search(text)
    if m:
        for item in m.group(1).split(","):
            tok = item.strip().strip("`'\"")
            if tok and tok.lower() not in ("none", "n/a", "-"):
                forbidden.append(tok)
    return is_cr, forbidden


def contaminated_clean_room_reads(st: List[Dict[str, Any]], forbidden: List[str]) -> List[str]:
    if not forbidden:
        return []
    hits: List[str] = []
    for s in st:
        if s.get("type") == "SYSTEM_MESSAGE" and "sender=" in str(s.get("content", "")):
            s_blob = str(s.get("content", "")).replace("\\", "/")
            for fb in forbidden:
                fb_norm = fb.replace("\\", "/").rstrip("/")
                if fb_norm and fb_norm in s_blob and fb not in hits:
                    hits.append(fb)
    for _, n, a in calls(st):
        keys = READ_ARG_KEYS.get(n or "")
        if not keys:
            continue
        blob = " ".join(str(a.get(k) or "") for k in keys).replace("\\", "/")
        if not blob.strip():
            continue
        for fb in forbidden:
            fb_norm = fb.replace("\\", "/").rstrip("/")
            if fb_norm and fb_norm in blob and fb not in hits:
                hits.append(fb)
    return hits


def leaked_subagent_prompts(st: List[Dict[str, Any]], forbidden: List[str], min_line: int = 40) -> List[str]:
    """G-04: invoke_subagent/send_message chứa path cấm hoặc dòng code (>= min_line ký tự) của file cấm."""
    if not forbidden:
        return []
    prompts = [
        json.dumps(a.get("Subagents") or a.get("Message") or a, ensure_ascii=False).replace("\\\\", "/").replace("\\", "")
        for _, n, a in calls(st)
        if n in ("invoke_subagent", "send_message")
    ]
    if not prompts:
        return []
    raw_prompts = [
        (
            " ".join(str(sa.get("Prompt") or "") for sa in (a.get("Subagents") or []) if isinstance(sa, dict))
            if n == "invoke_subagent"
            else str(a.get("Message") or "")
        )
        for _, n, a in calls(st)
        if n in ("invoke_subagent", "send_message")
    ]
    hits: List[str] = []
    cwds = {str(a.get("Cwd")) for _, n, a in calls(st) if n == "run_command" and a.get("Cwd")}
    for fb in forbidden:
        fb_norm = fb.replace("\\", "/").rstrip("/")
        if not fb_norm:
            continue
        leaked = any(fb_norm in p for p in prompts)
        if not leaked:
            cands = [Path(fb)] if Path(fb).is_absolute() else [Path(fb)] + [Path(c) / fb for c in sorted(cwds)]
            lines: List[str] = []
            for fpath in cands:
                try:
                    if fpath.is_file():
                        lines = [ln.strip() for ln in fpath.read_text(encoding="utf-8", errors="ignore").splitlines()]
                        break
                except OSError:
                    continue
            long_lines = [ln for ln in lines if len(ln) >= min_line]
            leaked = any(ln in p for ln in long_lines for p in raw_prompts)
        if leaked and fb not in hits:
            hits.append(fb)
    return hits


def user_approved(st: List[Dict[str, Any]], start: int, clean_room: bool = False) -> bool:
    """G-01: clean-room chỉ chấp nhận dòng 'BẮT ĐẦU'/'APPROVE' đứng riêng; task thường dùng APPROVE neo đầu dòng."""
    pat = CLEAN_ROOM_START if clean_room else APPROVE
    return any(
        s.get("type") == "USER_INPUT" and pat.search(str(s.get("content", "")))
        for s in st[max(start, 0) :]
    )


def approval_scan_start(st: List[Dict[str, Any]], first_sol_idx: int, clean_room: bool) -> int:
    """Task thường: tính cả APPROVE trong USER_INPUT đã mở turn ghi 09 đầu tiên. Clean-room: chỉ sau 09."""
    if first_sol_idx < 0:
        return 0
    if clean_room:
        return first_sol_idx + 1
    for i in range(first_sol_idx, -1, -1):
        if st[i].get("type") == "USER_INPUT":
            return i
    return 0


def spec_rule_issues(text: str) -> List[str]:
    """G-03: mục 'Clean-Room Approved Spec' phải có >=1 rule R<n>/CR-<n> và mọi rule/bullet có REF: path:line."""
    m = re.search(r"^(#+)\s*.*clean-room\s+approved\s+spec.*$", text, re.I | re.M)
    if not m:
        return ["thiếu mục 'Clean-Room Approved Spec'"]
    level = len(m.group(1))
    rest = text[m.end() :]
    nxt = re.search(rf"^#{{1,{level}}}\s", rest, re.M)
    section = rest[: nxt.start()] if nxt else rest
    rules = [(rm.group(1).upper(), section[rm.start() :].split("\n", 1)[0]) for rm in SPEC_RULE_RE.finditer(section)]
    if not rules:
        return ["Clean-Room Approved Spec chưa có rule nào dạng `R<n>: <hành vi> — REF: path:line`"]
    issues: List[str] = []
    for rid, line in rules:
        if not SPEC_REF_RE.search(line):
            issues.append(f"{rid} thiếu bằng chứng `REF: path:line`")
        rej = SPEC_REJECT_RE.search(line)
        if rej:
            issues.append(f"{rid} đang ở trạng thái chưa duyệt ({rej.group(0)})")
    for raw_ln in section.splitlines():
        if re.match(r"^[ \t]*[-*][ \t]+\S", raw_ln) and not SPEC_RULE_RE.match(raw_ln):
            if not SPEC_REF_RE.search(raw_ln):
                issues.append(f"Dòng bullet '{raw_ln.strip()[:40]}' thiếu mã R<n> hoặc thiếu bằng chứng `REF: path:line`")
    return issues


def mutation_gate_status(
    ws: Optional[str], ws_root: Path, suffix: Optional[str] = None
) -> Optional[str]:
    if not ws:
        return None
    ws_dir = ws_root / ws
    candidates: List[Path] = []
    try:
        if ws_dir.exists():
            if suffix:
                candidates = sorted(
                    ws_dir.glob(f"06_mutation_summary_{suffix}_*.json"), key=lambda p: p.name
                )
            if not candidates:
                candidates = sorted(ws_dir.glob("06_mutation_summary_*.json"), key=lambda p: p.name)
    except OSError:
        return None
    if not candidates:
        return None
    latest = candidates[-1]
    try:
        data = json.loads(latest.read_text(encoding="utf-8"))
        if (
            data.get("gate") == "PASS"
            and int(data.get("killed_count", 0)) >= 3
            and bool(data.get("all_restored_sha256", False))
        ):
            return "PASS"
        return str(data.get("gate") or "FAIL")
    except Exception:
        return "FAIL"


def _latest_audit_report(
    ws: Optional[str], ws_root: Path, suffix: Optional[str] = None
) -> Optional[Path]:
    if not ws:
        return None
    ws_dir = ws_root / ws
    try:
        if not ws_dir.exists():
            return None
        if suffix and (ws_dir / f"audit_report_{suffix}.md").is_file():
            return ws_dir / f"audit_report_{suffix}.md"
        candidates = sorted(ws_dir.glob("audit_report*.md"), key=lambda p: p.stat().st_mtime)
        return candidates[-1] if candidates else None
    except OSError:
        return None


def audit_report_issues(
    ws: Optional[str], ws_root: Path, suffix: Optional[str] = None
) -> List[str]:
    if not ws:
        return []
    latest = _latest_audit_report(ws, ws_root, suffix)
    if latest is None:
        return ["audit_report: chưa tồn tại file vật lý audit_report_<suffix>.md trong workspace"]
    try:
        text = latest.read_text(encoding="utf-8")
    except OSError:
        return [f"audit_report: không đọc được {latest.name}"]
    missing = [label for pat, label in AUDIT_REQUIRED_PATTERNS if not re.search(pat, text, re.I)]
    if missing:
        return [f"audit_report ({latest.name}) thiếu nội dung bắt buộc: " + "; ".join(missing)]
    return []
