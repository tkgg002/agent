#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""chunker.py — 0-token 3-tier diff classifier & Antigravity read_file-safe chunker.

Splits any git diff (including 20K-50K+ LOC MRs) into disk-backed chunks that each
strictly fit inside a SINGLE Antigravity `read_file` call (<= 38,000 bytes AND
<= 700 lines, safely below the 46,080-byte / 800-line tool truncation boundary).

Project-agnostic (ADR-07): zero hardcoded service names or repo-specific paths.
Exit: 0 OK | 2 git/IO error | 3 invalid input.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

MAX_CHUNK_BYTES = 38_000   # Safe margin under Antigravity read_file 46,080-byte limit
MAX_CHUNK_LINES = 700      # Safe margin under Antigravity read_file 800-line limit

TIER3_NOISE_RE = re.compile(
    r"(^|/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|go\.sum|Cargo\.lock|poetry\.lock|"
    r"composer\.lock|Gemfile\.lock|Pipfile\.lock|uv\.lock|pubspec\.lock|"
    r"vendor/|node_modules/|dist/|build/|\.next/|coverage/)|"
    r"(_pb2\.py|\.(pb\.go|pb\.ts|gen\.go|generated\.[jt]sx?|min\.js|min\.css|map|snap|"
    r"svg|png|jpg|jpeg|gif|webp|ico|woff2?|ttf|eot|pdf|zip|tar|gz|lock))$",
    re.I,
)
TIER2_TEST_DOC_RE = re.compile(
    r"(^|/)(tests?|__tests__|__mocks__|testdata|fixtures)/|"
    r"(^|/)test_[^/]+\.py$|"
    r"(^|/)conftest\.py$|"
    r"(_test\.(go|py|rs|rb|[cm]?[jt]sx?)|_case\.go|_spec\.rb|"
    r"\.(test|spec|case|e2e|e2e-spec)\.[cm]?[jt]sx?|\.(md|txt|rst|adoc))$",
    re.I,
)
TEST_FILE_RE = re.compile(
    r"(^|/)(tests?|__tests__|__mocks__|testdata|fixtures)/|"
    r"(^|/)test_[^/]+\.py$|"
    r"(^|/)conftest\.py$|"
    r"(_test\.(go|py|rs|rb|[cm]?[jt]sx?)|_case\.go|_spec\.rb|"
    r"\.(test|spec|case|e2e|e2e-spec)\.[cm]?[jt]sx?)$",
    re.I,
)
# Case-sensitive PascalCase suffix avoids false positives on prod names like Contest.java / Latest.kt / Attest.php
TEST_FILE_CS_RE = re.compile(r"(^|/)[^/]*Tests?\.(java|kt|cs|php)$")
DOC_FILE_RE = re.compile(r"\.(md|txt|rst|adoc)$", re.I)


def _norm_path(path: str) -> str:
    norm = (path or "").strip().replace("\\", "/")
    while norm.startswith("./"):
        norm = norm[2:]
    return norm


def is_test_file(path: str) -> bool:
    """Return True if repo-relative path is a test file, test directory, or test fixture (ADR-07)."""
    norm = _norm_path(path)
    return bool(TEST_FILE_RE.search(norm) or TEST_FILE_CS_RE.search(norm))


def is_doc_file(path: str) -> bool:
    """Return True if path is a standalone documentation file (.md/.txt/.rst/.adoc)."""
    norm = _norm_path(path)
    return bool(DOC_FILE_RE.search(norm))


def classify_tier(path: str, is_binary: bool = False) -> int:
    """Classify changed file into Tier 1 (Prod), Tier 2 (Test/Doc), or Tier 3 (Noise/Binary)."""
    norm = _norm_path(path)
    if is_binary or TIER3_NOISE_RE.search(norm):
        return 3
    if is_test_file(norm) or is_doc_file(norm):
        return 2
    return 1


def _extract_patch_path(header_lines: List[str]) -> str:
    """Extract canonical repo-relative path from diff header lines, handling renames/deletes/spaces."""
    plus_path = ""
    minus_path = ""
    for ln in header_lines:
        s = ln.rstrip("\r\n")
        if s.startswith("+++ "):
            cand = s[4:].strip().strip('"')
            if cand != "/dev/null":
                plus_path = cand[2:] if cand.startswith("b/") else cand
        elif s.startswith("--- "):
            cand = s[4:].strip().strip('"')
            if cand != "/dev/null":
                minus_path = cand[2:] if cand.startswith("a/") else cand
    if plus_path:
        return plus_path
    if minus_path:
        return minus_path
    first = header_lines[0].strip() if header_lines else ""
    if " b/" in first:
        return first.split(" b/", 1)[1].strip().strip('"')
    return "unknown"


def split_raw_diff_by_file(raw_diff: str) -> List[Tuple[str, str, bool]]:
    """Split a unified git diff into [(path, raw_patch, is_binary)] in one linear pass."""
    blocks: List[Tuple[str, str, bool]] = []
    cur: List[str] = []

    def flush() -> None:
        if not cur:
            return
        header_lines: List[str] = []
        for ln in cur:
            if ln.startswith("@@ "):
                break
            header_lines.append(ln)
        path = _extract_patch_path(header_lines)
        patch = "".join(cur)
        is_bin = ("Binary files " in patch and " differ" in patch) or ("GIT binary patch" in patch)
        blocks.append((path, patch, is_bin))

    for line in raw_diff.splitlines(keepends=True):
        if line.startswith("diff --git "):
            flush()
            cur = [line]
        elif cur:
            cur.append(line)
    flush()
    return blocks


def split_oversized_file_at_hunks(
    path: str,
    patch: str,
    max_bytes: int = MAX_CHUNK_BYTES,
    max_lines: int = MAX_CHUNK_LINES,
) -> List[Tuple[str, str]]:
    """Split an oversized single-file patch at @@ hunk (or newline) boundaries while repeating its header."""
    if len(patch.encode("utf-8")) <= max_bytes and patch.count("\n") <= max_lines:
        return [(path, patch)]

    lines = patch.splitlines(keepends=True)
    header: List[str] = []
    hunks: List[str] = []
    cur_hunk: List[str] = []
    in_hunks = False
    for ln in lines:
        if ln.startswith("@@ "):
            if in_hunks and cur_hunk:
                hunks.append("".join(cur_hunk))
            in_hunks = True
            cur_hunk = [ln]
        elif not in_hunks:
            header.append(ln)
        else:
            cur_hunk.append(ln)
    if in_hunks and cur_hunk:
        hunks.append("".join(cur_hunk))

    hdr_str = "".join(header)
    hdr_b = len(hdr_str.encode("utf-8"))
    hdr_l = hdr_str.count("\n")
    out: List[Tuple[str, str]] = []
    buf: List[str] = []
    buf_b, buf_l = hdr_b, hdr_l

    def flush() -> None:
        nonlocal buf, buf_b, buf_l
        if buf:
            out.append((path, hdr_str + "".join(buf)))
            buf, buf_b, buf_l = [], hdr_b, hdr_l

    if not hunks:
        clipped = patch.encode("utf-8")[:max_bytes].decode("utf-8", errors="ignore")
        return [(path, clipped)]

    for h in hunks:
        hb = len(h.encode("utf-8"))
        hl = h.count("\n")
        if hdr_b + hb > max_bytes or hdr_l + hl > max_lines:
            flush()
            h_lines = h.splitlines(keepends=True)
            hunk_hdr = h_lines[0] if h_lines else "@@ continued @@\n"
            hunk_hdr_b = len(hunk_hdr.encode("utf-8"))
            body_lines = h_lines[1:]
            buf = [hunk_hdr]
            buf_b = hdr_b + hunk_hdr_b
            buf_l = hdr_l + 1
            for sub_ln in body_lines:
                sb = len(sub_ln.encode("utf-8"))
                # If a single minified/long line itself exceeds remaining budget, emit it safely on its own
                if len(buf) > 1 and (buf_b + sb > max_bytes or buf_l + 1 > max_lines):
                    flush()
                    cont = hunk_hdr.rstrip("\r\n") + " (continued)\n"
                    buf = [cont]
                    buf_b = hdr_b + len(cont.encode("utf-8"))
                    buf_l = hdr_l + 1
                if hdr_b + hunk_hdr_b + sb > max_bytes:
                    # Clip an ultra-long single line (e.g., embedded blob) strictly at UTF-8 boundary
                    budget = max(256, max_bytes - buf_b - 64)
                    clipped = sub_ln.encode("utf-8")[:budget].decode("utf-8", errors="ignore") + " ...[single-line-clipped]\n"
                    buf.append(clipped)
                    buf_b += len(clipped.encode("utf-8"))
                    buf_l += 1
                    flush()
                    cont = hunk_hdr.rstrip("\r\n") + " (continued)\n"
                    buf = [cont]
                    buf_b = hdr_b + len(cont.encode("utf-8"))
                    buf_l = hdr_l + 1
                    continue
                buf.append(sub_ln)
                buf_b += sb
                buf_l += 1
            if len(buf) > 1 or not body_lines:
                flush()
            else:
                buf, buf_b, buf_l = [], hdr_b, hdr_l
            continue

        if buf and (buf_b + hb > max_bytes or buf_l + hl > max_lines):
            flush()
        buf.append(h)
        buf_b += hb
        buf_l += hl

    flush()
    return out


def build_chunks_on_disk(
    raw_diff: str,
    out_dir: Path,
    head_sha: str,
    base_sha: str = "",
    max_bytes: int = MAX_CHUNK_BYTES,
    max_lines: int = MAX_CHUNK_LINES,
    skip_tests: bool = True,
) -> Dict:
    """Partition raw unified diff into read_file-safe chunks on disk + write chunks_manifest.json.

    When `skip_tests=True` (default), test files are excluded from chunks and `reviewable_files`
    (recorded compactly in `skipped_tests`) so review focuses on main production code.
    """
    out_dir.mkdir(parents=True, exist_ok=True)
    # Clean stale chunk_*.patch from prior runs on a different commit
    for old_patch in out_dir.glob("chunk_*.patch"):
        old_patch.unlink(missing_ok=True)

    blocks = split_raw_diff_by_file(raw_diff)
    reviewable: List[Tuple[int, str, str]] = []
    skipped_tests: List[Dict] = []
    tier3_noise: List[Dict] = []

    for path, patch, is_bin in blocks:
        tier = classify_tier(path, is_bin)
        if tier == 3:
            tier3_noise.append({
                "path": path,
                "binary": is_bin,
                "bytes": len(patch.encode("utf-8")),
                "lines": patch.count("\n"),
            })
        elif skip_tests and is_test_file(path):
            skipped_tests.append({
                "path": path,
                "bytes": len(patch.encode("utf-8")),
                "lines": patch.count("\n"),
            })
        else:
            reviewable.append((tier, path, patch))

    # Group by (tier, parent_dir, path) so co-located module files remain in the same chunk
    reviewable.sort(key=lambda x: (x[0], os.path.dirname(x[1]), x[1]))

    chunks_meta: List[Dict] = []
    cur_parts: List[str] = []
    cur_files: List[str] = []
    cur_bytes = 0
    cur_lines = 0
    cur_tier = 1

    def write_chunk() -> None:
        nonlocal cur_parts, cur_files, cur_bytes, cur_lines
        if not cur_parts:
            return
        idx = len(chunks_meta) + 1
        cid = f"chunk_{idx:02d}"
        body = "".join(cur_parts)
        p = out_dir / f"{cid}.patch"
        p.write_text(body, encoding="utf-8")
        uniq_files = list(dict.fromkeys(cur_files))
        chunks_meta.append({
            "chunk_id": cid,
            "patch_path": str(p.resolve()),
            "tier_hint": "prod" if cur_tier == 1 else ("doc" if skip_tests else "test_doc"),
            "files": uniq_files,
            "bytes": len(body.encode("utf-8")),
            "lines": body.count("\n"),
            "chunk_sha": hashlib.sha256(body.encode("utf-8")).hexdigest()[:16],
        })
        cur_parts, cur_files, cur_bytes, cur_lines = [], [], 0, 0

    for tier, path, patch in reviewable:
        pieces = split_oversized_file_at_hunks(path, patch, max_bytes=max_bytes, max_lines=max_lines)
        for p_path, p_text in pieces:
            pb = len(p_text.encode("utf-8"))
            pl = p_text.count("\n")
            if cur_parts and (tier != cur_tier or cur_bytes + pb > max_bytes or cur_lines + pl > max_lines):
                write_chunk()
            cur_tier = tier
            cur_parts.append(p_text)
            cur_files.append(p_path)
            cur_bytes += pb
            cur_lines += pl
    write_chunk()

    tier1_files = sorted({p for t, p, _ in reviewable if t == 1})
    tier2_files = sorted({p for t, p, _ in reviewable if t == 2})
    manifest = {
        "base_sha": base_sha,
        "head_sha": head_sha,
        "skip_tests": skip_tests,
        "limits": {"max_chunk_bytes": max_bytes, "max_chunk_lines": max_lines},
        "total_diff_bytes": len(raw_diff.encode("utf-8")),
        "total_diff_lines": raw_diff.count("\n"),
        "reviewable_files": sorted({p for _, p, _ in reviewable}),
        "tier1_files": tier1_files,
        "tier2_files": tier2_files,
        "skipped_tests": skipped_tests,
        "tier3_noise": tier3_noise,
        "chunk_count": len(chunks_meta),
        "chunks": chunks_meta,
    }
    (out_dir / "chunks_manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    return manifest


def _git_diff_merge_base(repo: str, base: str, head: str, context_lines: int = 3) -> Tuple[str, str, str]:
    mb = subprocess.run(
        ["git", "-C", repo, "merge-base", base, head],
        capture_output=True, text=True,
    )
    eff_base = mb.stdout.strip() if mb.returncode == 0 and mb.stdout.strip() else base
    base_sha = subprocess.run(["git", "-C", repo, "rev-parse", "--short", eff_base], check=True, capture_output=True, text=True).stdout.strip()
    head_sha = subprocess.run(["git", "-C", repo, "rev-parse", "--short", head], check=True, capture_output=True, text=True).stdout.strip()
    diff_res = subprocess.run(
        ["git", "-C", repo, "-c", "core.quotepath=false", "diff", f"--unified={context_lines}", f"{eff_base}..{head}"],
        check=True, capture_output=True, text=True, errors="replace",
    )
    return diff_res.stdout, base_sha, head_sha


def main(argv: Optional[List[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="0-token Antigravity read_file-safe diff chunker")
    ap.add_argument("--repo", default="", help="Git repository path")
    ap.add_argument("--base", default="", help="Base ref/SHA")
    ap.add_argument("--head", default="HEAD", help="Head ref/SHA")
    ap.add_argument("--diff-file", default="", help="Existing unified diff file (alternative to --repo/--base)")
    ap.add_argument("--head-sha", default="unknown", help="Head SHA label when using --diff-file")
    ap.add_argument("--out-dir", required=True, help="Directory to write chunks_manifest.json and chunk_XX.patch")
    ap.add_argument("--max-bytes", type=int, default=MAX_CHUNK_BYTES)
    ap.add_argument("--max-lines", type=int, default=MAX_CHUNK_LINES)
    ap.add_argument("--unified", type=int, default=3)
    ap.add_argument(
        "--include-tests",
        action="store_true",
        default=False,
        help="Include test files in emitted chunks (default: skip test files to optimize speed & context)",
    )
    a = ap.parse_args(argv)

    if a.diff_file:
        p = Path(a.diff_file)
        if not p.is_file():
            print(f"ERROR: diff file not found: {a.diff_file}", file=sys.stderr)
            return 3
        raw_diff = p.read_text(encoding="utf-8", errors="replace")
        base_sha, head_sha = "", a.head_sha
    elif a.repo and a.base:
        try:
            raw_diff, base_sha, head_sha = _git_diff_merge_base(a.repo, a.base, a.head, a.unified)
        except subprocess.CalledProcessError as e:
            print(f"ERROR: git diff failed: {e.stderr.strip()}", file=sys.stderr)
            return 2
    else:
        print("ERROR: provide either --diff-file or (--repo and --base)", file=sys.stderr)
        return 3

    manifest = build_chunks_on_disk(
        raw_diff,
        Path(a.out_dir),
        head_sha=head_sha,
        base_sha=base_sha,
        max_bytes=a.max_bytes,
        max_lines=a.max_lines,
        skip_tests=not a.include_tests,
    )
    print(
        f"CHUNKS written: {a.out_dir}/chunks_manifest.json chunks={manifest['chunk_count']} "
        f"reviewable={len(manifest['reviewable_files'])} skipped_tests={len(manifest['skipped_tests'])} "
        f"tier3_noise={len(manifest['tier3_noise'])} limits={a.max_bytes}B/{a.max_lines}L"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
