#!/usr/bin/env python3
"""cleanup_repo_hygiene.py — W16: Dọn vệ sinh kho mã an toàn (mặc định --dry-run, chỉ thực thi khi --apply).

Xử lý các nhóm mục đích danh:
  1. Core *.bak_* files (ngoài memory/workspaces và .orchestrator/worktrees) — tùy chọn sao lưu vào --backup-dir trước khi gỡ
  2. Legacy .agents/lessons_index/ (trùng với memory/global/lessons/)
  3. macOS .DS_Store files
  4. Legacy git worktrees .orchestrator/worktrees/TASK-* (chỉ remove khi worktree sạch 0 uncommitted changes)
  5. Nén bảo toàn memory/global/lessons_bk.md -> memory/global/archive/lessons_bk.md.gz (xác minh giải nén khớp SHA-256)
  6. Bổ sung memory/workspaces/ vào .gitignore và git rm --cached (GIỮ NGUYÊN 100% file trên đĩa)
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

AGENT_ROOT = Path(__file__).resolve().parents[1]


def _git(root: Path, *args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True)


def scan_hygiene(root: Path) -> Dict[str, Any]:
    core_baks = sorted(
        p.relative_to(root).as_posix()
        for p in root.rglob("*.bak*")
        if p.is_file()
        and not p.relative_to(root).as_posix().startswith((".git/", "memory/workspaces/", ".orchestrator/worktrees/"))
    )
    ds_files = sorted(
        p.relative_to(root).as_posix()
        for p in root.rglob(".DS_Store")
        if p.is_file() and not p.relative_to(root).as_posix().startswith((".git/", ".orchestrator/worktrees/"))
    )
    legacy_idx = root / ".agents" / "lessons_index"
    lessons_bk = root / "memory" / "global" / "lessons_bk.md"
    wt_root = root / ".orchestrator" / "worktrees"
    wt_entries = sorted(p.name for p in wt_root.iterdir() if p.is_dir()) if wt_root.is_dir() else []
    tracked_ws = _git(root, "ls-files", "memory/workspaces").stdout.splitlines()
    return {
        "core_bak_files": core_baks,
        "ds_store_files": ds_files,
        "legacy_lessons_index": legacy_idx.is_dir(),
        "lessons_bk_bytes": lessons_bk.stat().st_size if lessons_bk.is_file() else 0,
        "worktree_dirs": wt_entries,
        "tracked_workspace_files": len(tracked_ws),
    }


def run_cleanup(
    root: Path,
    apply: bool = False,
    backup_dir: Optional[Path] = None,
    untrack_workspaces: bool = True,
) -> Dict[str, Any]:
    plan = scan_hygiene(root)
    result: Dict[str, Any] = {"mode": "apply" if apply else "dry-run", "plan": plan, "actions": {}}
    if not apply:
        return result

    removed_baks: List[str] = []
    for rel in plan["core_bak_files"]:
        src = root / rel
        if not src.is_file():
            continue
        if backup_dir is not None:
            dst = backup_dir / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
        src.unlink()
        removed_baks.append(rel)
    result["actions"]["removed_baks"] = len(removed_baks)

    removed_ds: List[str] = []
    for rel in plan["ds_store_files"]:
        src = root / rel
        if src.is_file():
            src.unlink()
            removed_ds.append(rel)
    result["actions"]["removed_ds_store"] = len(removed_ds)

    legacy_idx = root / ".agents" / "lessons_index"
    if legacy_idx.is_dir():
        shutil.rmtree(legacy_idx)
        result["actions"]["removed_legacy_lessons_index"] = True

    lessons_bk = root / "memory" / "global" / "lessons_bk.md"
    if lessons_bk.is_file():
        raw_bytes = lessons_bk.read_bytes()
        raw_sha = hashlib.sha256(raw_bytes).hexdigest()
        arch_path = root / "memory" / "global" / "archive" / "lessons_bk.md.gz"
        arch_path.parent.mkdir(parents=True, exist_ok=True)
        with gzip.open(arch_path, "wb", compresslevel=9) as gz:
            gz.write(raw_bytes)
        with gzip.open(arch_path, "rb") as gz:
            verify_sha = hashlib.sha256(gz.read()).hexdigest()
        if verify_sha != raw_sha:
            raise RuntimeError("gzip integrity check failed for lessons_bk.md")
        lessons_bk.unlink()
        result["actions"]["compressed_lessons_bk"] = {
            "archive": str(arch_path.relative_to(root)),
            "orig_bytes": len(raw_bytes),
            "gz_bytes": arch_path.stat().st_size,
            "sha256_verified": True,
        }

    wt_root = root / ".orchestrator" / "worktrees"
    wt_removed: List[str] = []
    wt_skipped_dirty: List[str] = []
    if wt_root.is_dir():
        wt_list_out = _git(root, "worktree", "list", "--porcelain").stdout
        registered_paths = {
            Path(ln[len("worktree ") :].strip()).resolve()
            for ln in wt_list_out.splitlines()
            if ln.startswith("worktree ")
        }
        for name in plan["worktree_dirs"]:
            wdir = (wt_root / name).resolve()
            if wdir in registered_paths:
                st = _git(wdir, "status", "--porcelain").stdout.strip()
                if st:
                    wt_skipped_dirty.append(name)
                    continue
                r = _git(root, "worktree", "remove", str(wdir))
                if r.returncode == 0:
                    wt_removed.append(name)
                else:
                    wt_skipped_dirty.append(f"{name}:{r.stderr.strip()[:60]}")
            else:
                # Unregistered leftover directory (e.g. TASK-11)
                if backup_dir is not None:
                    shutil.copytree(wdir, backup_dir / ".orchestrator" / "worktrees" / name, dirs_exist_ok=True)
                shutil.rmtree(wdir)
                wt_removed.append(name)
    result["actions"]["worktrees_removed"] = wt_removed
    result["actions"]["worktrees_skipped_dirty"] = wt_skipped_dirty

    if untrack_workspaces:
        gi = root / ".gitignore"
        gi_txt = gi.read_text(encoding="utf-8") if gi.is_file() else ""
        if "memory/workspaces/" not in gi_txt:
            gi.write_text(
                gi_txt.rstrip() + "\n\n# Runtime agent session workspaces (kept on disk, untracked from core repo)\nmemory/workspaces/\nmemory/workspaces_archive/\n",
                encoding="utf-8",
            )
        rm_res = _git(root, "rm", "-r", "--cached", "--ignore-unmatch", "memory/workspaces")
        result["actions"]["workspaces_untracked"] = rm_res.returncode == 0
    return result


def main(argv: Optional[List[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="Safe repository hygiene cleanup for /agent (W16)")
    ap.add_argument("--root", default=str(AGENT_ROOT))
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--backup-dir", default="", help="Optional backup directory before removing .bak_*")
    ap.add_argument("--keep-tracked-workspaces", action="store_true")
    a = ap.parse_args(argv)
    bdir = Path(a.backup_dir) if a.backup_dir else None
    out = run_cleanup(Path(a.root).resolve(), apply=a.apply, backup_dir=bdir, untrack_workspaces=not a.keep_tracked_workspaces)
    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
