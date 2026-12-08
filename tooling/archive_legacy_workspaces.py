#!/usr/bin/env python3
"""archive_legacy_workspaces.py — W13: Di chuyển không phá hủy (non-destructive) các workspace cũ >90 ngày
chưa đạt chuẩn T1+ sang memory/workspaces_archive/ để không làm nhiễu KPI vận hành hiện tại.

Usage:
  python3 tooling/archive_legacy_workspaces.py [--older-than-days 90] [--apply]

Mặc định chạy --dry-run (chỉ liệt kê ứng viên). Không xóa bất kỳ tệp nào.
"""
from __future__ import annotations

import argparse
import json
import shutil
import sys
import time
from pathlib import Path
from typing import Dict, List, Optional

AGENT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_WS_ROOT = AGENT_ROOT / "memory" / "workspaces"
DEFAULT_ARCHIVE_ROOT = AGENT_ROOT / "memory" / "workspaces_archive"


def _is_t1_compliant(ws_dir: Path) -> bool:
    has_req = any(ws_dir.glob("01_requirements*.md"))
    has_prg = any(ws_dir.glob("05_progress*.md"))
    has_tsk = any(ws_dir.glob("08_tasks*.md"))
    return has_req and has_prg and has_tsk


def _latest_mtime(ws_dir: Path) -> float:
    mt = ws_dir.stat().st_mtime
    for p in ws_dir.iterdir():
        try:
            mt = max(mt, p.stat().st_mtime)
        except OSError:
            continue
    return mt


def find_legacy_candidates(
    ws_root: Path = DEFAULT_WS_ROOT,
    older_than_days: int = 90,
    now_ts: Optional[float] = None,
) -> List[Dict[str, object]]:
    if not ws_root.is_dir():
        return []
    cutoff = (now_ts if now_ts is not None else time.time()) - older_than_days * 86400
    out: List[Dict[str, object]] = []
    for d in sorted(ws_root.iterdir()):
        if not d.is_dir() or d.name.startswith("."):
            continue
        if _is_t1_compliant(d):
            continue
        mt = _latest_mtime(d)
        if mt < cutoff:
            out.append({"name": d.name, "path": str(d), "age_days": round(((now_ts or time.time()) - mt) / 86400, 1)})
    return out


def archive_candidates(
    candidates: List[Dict[str, object]],
    archive_root: Path = DEFAULT_ARCHIVE_ROOT,
    apply: bool = False,
) -> Dict[str, object]:
    moved: List[str] = []
    if apply and candidates:
        archive_root.mkdir(parents=True, exist_ok=True)
        for item in candidates:
            src = Path(str(item["path"]))
            dst = archive_root / src.name
            if dst.exists():
                continue
            shutil.move(str(src), str(dst))
            moved.append(src.name)
    return {
        "mode": "apply" if apply else "dry-run",
        "candidates": len(candidates),
        "moved": len(moved),
        "archive_root": str(archive_root),
        "sample": [c["name"] for c in candidates[:15]],
    }


def main(argv: Optional[List[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="Archive legacy non-T1+ workspaces older than N days")
    ap.add_argument("--ws-root", default=str(DEFAULT_WS_ROOT))
    ap.add_argument("--archive-root", default=str(DEFAULT_ARCHIVE_ROOT))
    ap.add_argument("--older-than-days", type=int, default=90)
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args(argv)
    cands = find_legacy_candidates(Path(a.ws_root), older_than_days=a.older_than_days)
    res = archive_candidates(cands, Path(a.archive_root), apply=a.apply)
    print(json.dumps(res, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
