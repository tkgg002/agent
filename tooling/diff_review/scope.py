#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""scope.py — R0 SCOPE cho skill `diff-review` (0 LLM token, stdlib + git).

Usage:
  python3 tooling/diff_review/scope.py --repo <path> --base <ref> --head <ref> \
      [--manifest <path/.agent-project.json>] [--pack <path.md> ...] \
      [--chunks-dir <ws>/chunks] [--out scope.json]

Nâng cấp v2 (20K-50K LOC scale):
- Dùng 3-dot merge-base (`git merge-base <base> <head>`) tránh kéo diff thừa.
- Thay thế N×3 lệnh `git` tuần tự bằng single-pass `git diff` + `git cat-file --batch`
  (~4 tiến trình git tổng cộng thay vì ~1,200 trên MR 300 file).
- Phân tầng 3-tier (`Tier 1 Prod` / `Tier 2 Test-Doc` / `Tier 3 Lockfile-Generated-Binary`)
  từ `chunker.py`: loại trừ Tier 3 khỏi `god_files`, `money_path`, `layer_violations`.
- Tùy chọn `--chunks-dir` xuất thẳng `chunks_manifest.json` + `chunk_XX.patch`
  (<= 38,000 bytes & <= 700 dòng, khớp 1 lượt `read_file` Antigravity).

Project-agnostic (ADR-07): không hardcode tên service/path/từ khoá dự án nào.
Exit: 0 OK | 2 git error | 3 invalid input.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

sys.path.insert(0, str(Path(__file__).resolve().parent))
import chunker as _chunker  # noqa: E402

DEFAULT_GOD_FILE_LOC = 600
MEGA_DIFF_LOC_THRESHOLD = 3000
IMPORT_RX = {
    ".go": re.compile(r'^\s*"([^"]+)"\s*$|^\s*import\s+"([^"]+)"'),
    ".ts": re.compile(r'^\s*import\s.*?from\s+["\']([^"\']+)["\']'),
    ".tsx": re.compile(r'^\s*import\s.*?from\s+["\']([^"\']+)["\']'),
    ".js": re.compile(r'^\s*import\s.*?from\s+["\']([^"\']+)["\']|require\(["\']([^"\']+)["\']\)'),
    ".py": re.compile(r'^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w.]+))'),
}


def die(msg: str, code: int) -> None:
    print(f"ERROR: {msg}", file=sys.stderr)
    sys.exit(code)


def git(repo: str, *args: str) -> str:
    try:
        return subprocess.run(
            ["git", "-C", repo, *args], check=True, capture_output=True, text=True, errors="replace"
        ).stdout
    except FileNotFoundError:
        die("git not found", 2)
    except subprocess.CalledProcessError as e:
        die(f"git {' '.join(args)}: {e.stderr.strip()}", 2)
    return ""


def resolve_merge_base(repo: str, base: str, head: str) -> str:
    """Resolve 3-dot merge-base(base, head); fall back to `base` if unrelated histories."""
    r = subprocess.run(
        ["git", "-C", repo, "merge-base", base, head],
        capture_output=True, text=True,
    )
    if r.returncode == 0 and r.stdout.strip():
        return r.stdout.strip()
    return base


def load_review_cfg(manifest: Optional[str]) -> Dict:
    if not manifest:
        return {}
    p = Path(manifest)
    if not p.is_file():
        die(f"manifest not found: {manifest}", 3)
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        die(f"manifest invalid JSON: {e}", 3)
    cfg = data.get("review", {})
    return cfg if isinstance(cfg, dict) else {}


def load_pack_keywords(packs: List[str]) -> List[str]:
    """Lấy dòng keyword trong mục '## 0. Money-path keywords' của pack (code block đầu tiên)."""
    kws: List[str] = []
    for path in packs:
        p = Path(path)
        if not p.is_file():
            die(f"pack not found: {path}", 3)
        text = p.read_text(encoding="utf-8")
        m = re.search(r"Money-path keywords.*?```\s*(.*?)```", text, re.S | re.I)
        if m:
            kws += [k.strip() for k in m.group(1).replace("\n", ",").split(",") if k.strip()]
    return kws


def parse_name_status(out: str) -> List[Dict]:
    files = []
    for line in out.splitlines():
        if not line.strip():
            continue
        parts = line.split("\t")
        status = parts[0][0]
        path = parts[-1]
        old = parts[1] if status in ("R", "C") and len(parts) >= 3 else None
        files.append({"path": path, "status": status, "old_path": old})
    return files


def parse_numstat(out: str) -> Dict[str, Dict]:
    res = {}
    for line in out.splitlines():
        parts = line.split("\t")
        if len(parts) < 3:
            continue
        a, d, path = parts[0], parts[1], parts[-1]
        if "=>" in path:
            m = re.match(r".*\{.* => (.*)\}(.*)|.* => (.*)", path)
            path = (m.group(1) or "") + (m.group(2) or "") if m and m.group(1) is not None else (m.group(3) if m else path)
        res[path] = {
            "added": int(a) if a.isdigit() else 0,
            "deleted": int(d) if d.isdigit() else 0,
            "binary": not a.isdigit(),
        }
    return res


def match_layer(path: str, layers: Dict[str, str]) -> Optional[str]:
    best, best_len = None, -1
    for name, prefix in layers.items():
        if path.startswith(prefix) and len(prefix) > best_len:
            best, best_len = name, len(prefix)
    return best


def batch_cat_blobs(repo: str, specs: List[str]) -> Dict[str, str]:
    """Read arbitrary many `<ref>:<path>` blobs in a single `git cat-file --batch` invocation."""
    if not specs:
        return {}
    uniq_specs = list(dict.fromkeys(specs))
    inp = ("\n".join(uniq_specs) + "\n").encode("utf-8")
    proc = subprocess.run(
        ["git", "-C", repo, "cat-file", "--batch"],
        input=inp, capture_output=True, check=True,
    )
    buf = proc.stdout
    pos = 0
    out: Dict[str, str] = {}
    n = len(buf)
    for spec in uniq_specs:
        if pos >= n:
            break
        nl = buf.find(b"\n", pos)
        if nl < 0:
            break
        hdr = buf[pos:nl].decode("utf-8", errors="replace")
        pos = nl + 1
        if hdr.endswith(" missing") or hdr.endswith(" ambiguous"):
            continue
        parts = hdr.split()
        if len(parts) < 3 or not parts[2].isdigit():
            continue
        size = int(parts[2])
        raw = buf[pos : pos + size]
        pos += size + 1  # trailing LF emitted by git cat-file --batch
        out[spec] = raw.decode("utf-8", errors="replace")
    return out


def _count_text_lines(text: str) -> int:
    if not text:
        return 0
    return text.count("\n") + (0 if text.endswith("\n") else 1)


def extract_added_hunks_single_pass(raw_diff: str) -> Dict[str, str]:
    """Extract added (`+`) lines per file in one pass over a unified diff."""
    added_by_file: Dict[str, str] = {}
    for path, patch, is_bin in _chunker.split_raw_diff_by_file(raw_diff):
        if is_bin:
            added_by_file[path] = ""
            continue
        added_lines = [
            ln[1:]
            for ln in patch.splitlines()
            if ln.startswith("+") and not ln.startswith("+++")
        ]
        added_by_file[path] = "\n".join(added_lines)
    return added_by_file


def layer_violations_from_blobs(
    head: str,
    files: List[Dict],
    blobs: Dict[str, str],
    order: List[str],
    layers: Dict[str, str],
) -> List[Dict]:
    """Import từ tầng trong ra tầng ngoài (index nhỏ hơn trong `order`) = vi phạm (chỉ xét Tier 1/2)."""
    if not order or not layers:
        return []
    rank = {name: i for i, name in enumerate(order)}
    out = []
    for f in files:
        if f.get("tier") == 3 or f["status"] == "D" or not f.get("layer") or f["layer"] not in rank:
            continue
        ext = os.path.splitext(f["path"])[1]
        rx = IMPORT_RX.get(ext)
        if not rx:
            continue
        src = blobs.get(f"{head}:{f['path']}", "")
        if not src:
            continue
        for ln, line in enumerate(src.splitlines(), 1):
            m = rx.search(line)
            if not m:
                continue
            target = next((g for g in m.groups() if g), "")
            for lname, prefix in layers.items():
                norm = prefix.strip("/").replace("/", ".") if ext == ".py" else prefix.strip("/")
                if norm and norm in target and lname in rank and rank[lname] < rank[f["layer"]]:
                    out.append({"file": f["path"], "line": ln, "from_layer": f["layer"], "imports_layer": lname, "import": target})
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description="diff-review R0 scope v2 (0 LLM token, 20K-50K LOC scale)")
    ap.add_argument("--repo", required=True)
    ap.add_argument("--base", required=True)
    ap.add_argument("--head", required=True)
    ap.add_argument("--manifest")
    ap.add_argument("--pack", action="append", default=[])
    ap.add_argument("--chunks-dir", default="", help="Optional dir to write read_file-safe chunk_XX.patch + chunks_manifest.json")
    ap.add_argument("--max-chunk-bytes", type=int, default=_chunker.MAX_CHUNK_BYTES)
    ap.add_argument("--max-chunk-lines", type=int, default=_chunker.MAX_CHUNK_LINES)
    ap.add_argument(
        "--include-tests",
        action="store_true",
        default=False,
        help="Include test files in scope/chunks (default: skip test files to focus on main code)",
    )
    ap.add_argument("--out")
    a = ap.parse_args()

    if not Path(a.repo).is_dir():
        die(f"repo not a directory: {a.repo}", 3)
    git(a.repo, "rev-parse", "--is-inside-work-tree")

    manifest_path = a.manifest
    if not manifest_path:
        auto_manifest = Path(a.repo) / ".agent-project.json"
        if auto_manifest.is_file():
            manifest_path = str(auto_manifest)

    cfg = load_review_cfg(manifest_path)
    layers: Dict[str, str] = cfg.get("layers", {}) or {}
    order: List[str] = cfg.get("layer_order", []) or []
    god_loc = int(cfg.get("god_file_loc", DEFAULT_GOD_FILE_LOC))
    chokepoints: List[Dict] = cfg.get("chokepoints", []) or []
    forbidden: List[str] = cfg.get("forbidden_ifelse_files", []) or []
    profile_cfg: Optional[str] = cfg.get("profile") or None
    extends_profile_cfg: Optional[str] = cfg.get("extends_profile") or None
    grounding_files_cfg: List[str] = list(cfg.get("grounding_files", []) or [])
    skip_tests = not (a.include_tests or bool(cfg.get("include_tests", False)))
    keywords: List[str] = list(cfg.get("money_path_keywords", []) or []) + load_pack_keywords(a.pack)
    money_rx = re.compile("|".join(rf"\b{re.escape(k)}\b" for k in keywords), re.I) if keywords else None

    eff_base = resolve_merge_base(a.repo, a.base, a.head)
    rng = f"{eff_base}..{a.head}"
    base_sha = git(a.repo, "rev-parse", "--short", eff_base).strip()
    head_sha = git(a.repo, "rev-parse", "--short", a.head).strip()

    files = parse_name_status(git(a.repo, "-c", "core.quotepath=false", "diff", "--name-status", rng))
    stats = parse_numstat(git(a.repo, "-c", "core.quotepath=false", "diff", "--numstat", rng))

    # Single-pass unified diff: -U3 if emitting chunks, else -U0 for fast added-hunk extraction
    unified_ctx = 3 if a.chunks_dir else 0
    raw_diff = git(a.repo, "-c", "core.quotepath=false", "diff", f"--unified={unified_ctx}", rng)
    hunks = extract_added_hunks_single_pass(raw_diff)

    # Pre-classify tiers and batch-read blobs ONLY for reviewable non-binary files (skipping Tier 3 and skipped test files)
    blob_specs: List[str] = []
    skipped_test_paths: Set[str] = set()
    for f in files:
        st = stats.get(f["path"], {"added": 0, "deleted": 0, "binary": False})
        f.update(st)
        f["tier"] = _chunker.classify_tier(f["path"], bool(f["binary"]))
        f["layer"] = match_layer(f["path"], layers)
        is_skipped_test = skip_tests and f["tier"] != 3 and _chunker.is_test_file(f["path"])
        if is_skipped_test:
            skipped_test_paths.add(f["path"])
            continue
        if f["tier"] != 3 and not f["binary"]:
            old_ref_path = f["old_path"] or f["path"]
            if f["status"] != "A":
                blob_specs.append(f"{eff_base}:{old_ref_path}")
            if f["status"] != "D":
                blob_specs.append(f"{a.head}:{f['path']}")

    blobs = batch_cat_blobs(a.repo, blob_specs)

    god_files, money_files, tier3_noise, skipped_tests = [], [], [], []
    reviewable_files: List[Dict] = []
    for f in files:
        if f["tier"] == 3:
            f["loc_before"] = 0
            f["loc_after"] = 0
            f["god_file"] = False
            f["god_file_pre_existing"] = False
            f["forbidden_ifelse"] = False
            f["money_path"] = False
            tier3_noise.append({
                "path": f["path"],
                "status": f["status"],
                "added": f["added"],
                "deleted": f["deleted"],
                "binary": f["binary"],
            })
            continue
        if f["path"] in skipped_test_paths:
            skipped_tests.append({
                "path": f["path"],
                "status": f["status"],
                "added": f["added"],
                "deleted": f["deleted"],
            })
            continue

        old_ref_path = f["old_path"] or f["path"]
        f["loc_before"] = 0 if f["status"] == "A" else _count_text_lines(blobs.get(f"{eff_base}:{old_ref_path}", ""))
        f["loc_after"] = 0 if f["status"] == "D" else _count_text_lines(blobs.get(f"{a.head}:{f['path']}", ""))
        f["god_file"] = f["loc_after"] > god_loc and f["added"] > 0
        f["god_file_pre_existing"] = f["god_file"] and f["loc_before"] > god_loc
        f["forbidden_ifelse"] = f["path"] in forbidden
        text = "" if (f["status"] == "D" or f["binary"]) else hunks.get(f["path"], "")
        f["money_path"] = bool(money_rx and money_rx.search(text))
        if f["god_file"]:
            god_files.append({
                "path": f["path"],
                "loc_before": f["loc_before"],
                "loc_after": f["loc_after"],
                "added": f["added"],
                "pre_existing": f["god_file_pre_existing"],
            })
        if f["money_path"]:
            money_files.append(f["path"])
        reviewable_files.append(f)

    reviewable_paths: Set[str] = {f["path"] for f in reviewable_files}
    cps_touched = []
    for cp in chokepoints:
        by_path = [p for p in cp.get("paths", []) if p in reviewable_paths]
        by_sym = [
            s for s in cp.get("symbols", [])
            if any(s in hunks.get(p, "") for p in reviewable_paths)
        ]
        if by_path or by_sym:
            cps_touched.append({"id": cp.get("id"), "paths": by_path, "symbols": by_sym})

    chunks_summary = None
    if a.chunks_dir:
        c_manifest = _chunker.build_chunks_on_disk(
            raw_diff,
            Path(a.chunks_dir),
            head_sha=head_sha,
            base_sha=base_sha,
            max_bytes=a.max_chunk_bytes,
            max_lines=a.max_chunk_lines,
            skip_tests=skip_tests,
        )
        chunks_summary = {
            "manifest_path": str((Path(a.chunks_dir) / "chunks_manifest.json").resolve()),
            "chunk_count": c_manifest["chunk_count"],
            "reviewable_files": len(c_manifest["reviewable_files"]),
            "skipped_tests": len(c_manifest.get("skipped_tests", [])),
            "tier3_noise": len(c_manifest["tier3_noise"]),
            "limits": c_manifest["limits"],
        }

    reviewable_loc_added = sum(f["added"] for f in reviewable_files)
    reviewable_loc_deleted = sum(f["deleted"] for f in reviewable_files)
    tier1_count = sum(1 for f in reviewable_files if f["tier"] == 1)
    tier2_count = sum(1 for f in reviewable_files if f["tier"] == 2)

    # Compact `files` entries (reviewable main code + docs; skipped tests & Tier 3 summarized separately)
    compact_files = [
        {k: v for k, v in f.items() if v is not None and (k != "old_path" or v)}
        for f in reviewable_files
    ]
    result = {
        "repo": os.path.abspath(a.repo),
        "base": a.base,
        "head": a.head,
        "merge_base_sha": base_sha,
        "base_sha": base_sha,
        "head_sha": head_sha,
        "manifest": os.path.abspath(manifest_path) if manifest_path else None,
        "packs": [os.path.abspath(p) for p in a.pack],
        "config": {
            "god_file_loc": god_loc,
            "layer_order": order,
            "layers": layers,
            "keywords_count": len(keywords),
            "profile": profile_cfg,
            "extends_profile": extends_profile_cfg,
            "grounding_files": grounding_files_cfg,
            "include_tests": not skip_tests,
        },
        "summary": {
            "files": len(files),
            "reviewable_files": len(reviewable_files),
            "skip_tests": skip_tests,
            "skipped_test_files": len(skipped_tests),
            "tier1_files": tier1_count,
            "tier2_files": tier2_count,
            "tier3_noise_files": len(tier3_noise),
            "added_files": sum(1 for f in files if f["status"] == "A"),
            "deleted_files": sum(1 for f in files if f["status"] == "D"),
            "loc_added": sum(f["added"] for f in files),
            "loc_deleted": sum(f["deleted"] for f in files),
            "reviewable_loc_added": reviewable_loc_added,
            "reviewable_loc_deleted": reviewable_loc_deleted,
            "mega_diff": (reviewable_loc_added + reviewable_loc_deleted) > MEGA_DIFF_LOC_THRESHOLD or len(reviewable_files) > 30,
            "layers": sorted({f["layer"] for f in reviewable_files if f.get("layer")}),
        },
        "files": compact_files,
        "skipped_tests": skipped_tests,
        "tier3_noise": tier3_noise,
        "god_files": god_files,
        "money_path": money_files,
        "chokepoints_touched": cps_touched,
        "layer_violations": layer_violations_from_blobs(a.head, reviewable_files, blobs, order, layers),
        "forbidden_ifelse_touched": [f["path"] for f in reviewable_files if f["forbidden_ifelse"]],
        "chunks": chunks_summary,
    }
    text = json.dumps(result, ensure_ascii=False, indent=2)
    if a.out:
        Path(a.out).parent.mkdir(parents=True, exist_ok=True)
        Path(a.out).write_text(text + "\n", encoding="utf-8")
        chunk_note = f" chunks={chunks_summary['chunk_count']}" if chunks_summary else ""
        print(
            f"SCOPE written: {a.out} files={len(files)} reviewable={len(reviewable_files)} "
            f"skipped_tests={len(skipped_tests)} tier3_noise={len(tier3_noise)} "
            f"cps={len(cps_touched)} god={len(god_files)} "
            f"money={len(money_files)} viol={len(result['layer_violations'])}{chunk_note}"
        )
    else:
        print(text)


if __name__ == "__main__":
    main()
