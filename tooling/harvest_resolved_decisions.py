#!/usr/bin/env python3
"""harvest_resolved_decisions.py — W07: Gom nhãn sạch từ 04_decisions_*.md (đã có REF: xác thực trên đĩa)
để làm giàu tập huấn luyện verdict & claim_overreach cho VegaML sidecar.

Usage:
  python3 tooling/harvest_resolved_decisions.py [--ws-root memory/workspaces] [--out harvested.jsonl] [--apply]

Mặc định chạy --dry-run (chỉ đếm & xuất JSONL nếu truyền --out); chỉ POST lên VegaML khi truyền --apply.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional

_TOOLING_DIR = str(Path(__file__).resolve().parent)
if _TOOLING_DIR not in sys.path:
    sys.path.insert(0, _TOOLING_DIR)

from laya_gate_lib.evidence import AGENT_ROOT, DEFAULT_WS_ROOT, INLINE_REF_RE, resolve_ref_path  # noqa: E402

FEEDBACK_URL = os.getenv("VEGA_FEEDBACK_URL", "http://127.0.0.1:8222/v1/systemone/feedback")
RESOLVE_LINE_PATTERNS = (
    # Actual format written by laya_gate_lib/scoring.py:resolve_flags:
    # - [ISO] [Agent:laya_gate] DG1 S-FIX-B,S-FIX-C FLAG resolved (DG1+DG2): <reason> REF: <path>:<lines>
    re.compile(
        r"\b(?P<stage>dg[0-3]\w*)\s+(?P<cids>[A-Za-z0-9._,-]+)\s+FLAG\s+resolved(?:\s*\([^)]*\))?\s*:\s*(?P<reason>.+)$",
        re.I,
    ),
    # Legacy/compact shorthand format: RESOLVE [dg3] C1: <reason> REF: <path>:<lines>
    re.compile(
        r"RESOLVE\s+\[(?P<stage>dg[0-3]\w*)\]\s+(?P<cids>[A-Za-z0-9._,-]+)\s*:\s*(?P<reason>.+)$",
        re.I,
    ),
)


def _match_resolve_line(line: str) -> Optional[re.Match[str]]:
    for pat in RESOLVE_LINE_PATTERNS:
        m = pat.search(line)
        if m:
            return m
    return None


def _extract_ref_snippet(reason: str, roots: List[Path]) -> Optional[str]:
    """Đọc đoạn code thật từ đĩa cho REF: path:start-end đầu tiên trong reason."""
    for m in INLINE_REF_RE.finditer(reason):
        raw_path, start_s, end_s = m.group(1), m.group(2), m.group(3)
        fp = resolve_ref_path(raw_path, roots)
        if fp is None or not fp.is_file():
            continue
        start = max(1, int(start_s))
        end = int(end_s) if end_s else start + 6
        try:
            lines = fp.read_text(encoding="utf-8", errors="ignore").splitlines()
        except OSError:
            continue
        if start > len(lines):
            continue
        excerpt = "\n".join(lines[start - 1 : min(len(lines), end)])
        if excerpt.strip():
            return f"REF: {fp}:{start}-{min(len(lines), end)}\n{excerpt}"
    return None


def _lookup_claim_text(ws_dir: Path, stage: str, cid: str) -> Optional[Dict[str, Any]]:
    """Tìm bản gốc claim & evidence trong 06_laya_summary_<stage>_*.json gần nhất của workspace."""
    for summ in sorted(ws_dir.glob(f"06_laya_summary_{stage}_*.json"), reverse=True):
        try:
            data = json.loads(summ.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        for c in data.get("claims", []):
            if isinstance(c, dict) and str(c.get("id")) == cid:
                return c
    return None


def harvest_workspace(ws_dir: Path, roots: List[Path]) -> List[Dict[str, Any]]:
    records: List[Dict[str, Any]] = []
    seen: set[str] = set()
    for dec_file in sorted(ws_dir.glob("04_decisions*.md")):
        try:
            text = dec_file.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        for ln in text.splitlines():
            m = _match_resolve_line(ln)
            if not m:
                continue
            stage = m.group("stage").lower()
            reason = m.group("reason").strip()
            snippet = _extract_ref_snippet(reason, roots)
            if not snippet:
                continue
            for cid in [x.strip() for x in m.group("cids").split(",") if x.strip()]:
                key = f"{ws_dir.name}:{stage}:{cid}"
                if key in seen:
                    continue
                claim_meta = _lookup_claim_text(ws_dir, stage, cid)
                claim_txt = str((claim_meta or {}).get("claim") or reason[:240])
                seen.add(key)
                records.append(
                    {
                        "task_id": f"resolved:{key}",
                        "stage": f"RESOLVED_{stage.upper()}",
                        "state": {"claim": claim_txt, "evidence": snippet, "flow": reason[:300]},
                        "labels": {"verdict": "CORRECT", "claim_overreach": "GROUNDED"},
                        "auto_fit": False,
                    }
                )
    return records


def harvest_all(ws_root: Path = DEFAULT_WS_ROOT, limit: int = 200) -> List[Dict[str, Any]]:
    roots = [AGENT_ROOT, AGENT_ROOT.parent, Path.cwd()]
    out: List[Dict[str, Any]] = []
    if not ws_root.is_dir():
        return out
    ws_dirs = sorted((d for d in ws_root.iterdir() if d.is_dir()), key=lambda p: p.stat().st_mtime, reverse=True)
    for ws_dir in ws_dirs:
        if len(out) >= limit:
            break
        out.extend(harvest_workspace(ws_dir, roots))
    return out[:limit]


def push_feedback(items: List[Dict[str, Any]], url: str = FEEDBACK_URL, timeout: float = 15.0) -> Dict[str, Any]:
    headers = {"Content-Type": "application/json"}
    tok = os.getenv("VEGA_API_TOKEN", "").strip()
    if tok:
        headers["Authorization"] = f"Bearer {tok}"
    sent, err = 0, ""
    for it in items:
        req = urllib.request.Request(
            url, data=json.dumps(it, ensure_ascii=False).encode("utf-8"), headers=headers, method="POST"
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout):
                sent += 1
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            err = str(exc)
            break
    return {"total": len(items), "sent": sent, "error": err, "url": url}


def main(argv: Optional[List[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="Harvest verified 04_decisions RESOLVE labels for VegaML flywheel")
    ap.add_argument("--ws-root", default=str(DEFAULT_WS_ROOT))
    ap.add_argument("--limit", type=int, default=200)
    ap.add_argument("--out", default="", help="Optional output JSONL path")
    ap.add_argument("--apply", action="store_true", help="POST harvested labels to VegaML feedback endpoint")
    ap.add_argument("--url", default=FEEDBACK_URL)
    a = ap.parse_args(argv)
    items = harvest_all(Path(a.ws_root), limit=a.limit)
    if a.out:
        Path(a.out).write_text("\n".join(json.dumps(x, ensure_ascii=False) for x in items) + ("\n" if items else ""), encoding="utf-8")
    res: Dict[str, Any] = {"mode": "apply" if a.apply else "dry-run", "harvested": len(items), "out": a.out or None}
    if a.apply and items:
        res["push"] = push_feedback(items, url=a.url)
    print(json.dumps(res, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
