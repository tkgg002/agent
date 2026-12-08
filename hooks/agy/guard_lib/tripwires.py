"""Lesson Tripwires loader, matcher, demo snippet extractor, and code/doc evaluators (G-08)."""
from __future__ import annotations

import json
import re
from fnmatch import fnmatch
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from .constants import (
    TRIPWIRE_EVIDENCE_TOOLS,
    TRIPWIRE_LIMIT,
    TRIPWIRE_TOKEN_BOUNDARY,
    _AFTER_LABEL_RE,
    _BEFORE_LABEL_RE,
    _DEMO_FENCE_RE,
    _LANG_EXT_MAP,
)
from .transcript import calls


def _infer_tripwire_exts(trig: str) -> List[str]:
    """W12: suy luận phần mở rộng thuần theo đuôi tệp tổng quát (không hardcode tên thư viện/stack cụ thể)."""
    has_go = bool(re.search(r"(?:\\\.|\.)go\b", trig))
    has_py = bool(re.search(r"(?:\\\.|\.)py\b", trig))
    has_ts = bool(re.search(r"(?:\\\.|\.)(?:tsx|ts|jsx|js)\b", trig))
    has_css = bool(re.search(r"(?:\\\.|\.)(?:css|scss)\b", trig))
    if sum([has_go, has_py, has_ts, has_css]) != 1:
        return []
    if has_go:
        return [".go"]
    if has_py:
        return [".py"]
    if has_ts:
        return [".tsx", ".ts", ".jsx", ".js"]
    return [".css", ".scss"]


def load_tripwires(mem_root: Path) -> List[Dict[str, Any]]:
    base = mem_root / "global"
    path = base / "lessons" / "tripwires.json"
    if not path.is_file() and (base / "tripwires.json").is_file():
        path = base / "tripwires.json"
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict) and "tripwires" in data:
            data = data["tripwires"]
    except (OSError, ValueError):
        return []
    if not isinstance(data, list):
        return []
    out: List[Dict[str, Any]] = []
    for t in data:
        if not isinstance(t, dict) or not t.get("id") or not t.get("check"):
            continue
        trig = (
            t.get("trigger_regex")
            or t.get("trigger")
            or t.get("pattern")
            or t.get("forbid_regex")
            or t.get("forbid")
            or t.get("Forbid")
            or ""
        )
        if not trig:
            continue
        item = dict(t)
        item.setdefault("trigger_regex", str(trig))
        if not any(
            k in item
            for k in ("ext", "extensions", "file_ext", "glob", "file_glob", "files", "path_regex", "file_regex", "file_pattern", "lang", "language")
        ):
            inferred = _infer_tripwire_exts(str(trig))
            if inferred:
                item["ext"] = inferred
        out.append(item)
    return out


def match_tripwires(prompt: str, trips: List[Dict[str, Any]], limit: int = TRIPWIRE_LIMIT) -> List[Dict[str, Any]]:
    hits: List[Dict[str, Any]] = []
    for t in trips:
        trig = t.get("trigger") or t.get("trigger_regex") or ""
        if not trig:
            continue
        try:
            if re.search(trig, prompt or "", re.I):
                hits.append(t)
        except re.error:
            continue
        if len(hits) >= limit:
            break
    return hits


def _tripwire_matches_file(file_path: str, t: Dict[str, Any]) -> bool:
    if not file_path:
        return True
    fp = file_path.replace("\\", "/")
    p = Path(fp)
    ext = p.suffix.lower()
    exts = t.get("ext") or t.get("extensions") or t.get("file_ext")
    if exts:
        ext_list = [exts] if isinstance(exts, str) else list(exts)
        norm_exts = {str(e).lower() if str(e).startswith(".") else f".{str(e).lower()}" for e in ext_list if e}
        if norm_exts and ext not in norm_exts:
            return False
    lang = str(t.get("lang") or t.get("language") or "").strip().lower()
    if lang:
        lang_map = {
            "go": {".go"},
            "golang": {".go"},
            "py": {".py"},
            "python": {".py"},
            "ts": {".ts", ".tsx"},
            "typescript": {".ts", ".tsx"},
            "js": {".js", ".jsx"},
            "javascript": {".js", ".jsx"},
            "sql": {".sql"},
            "css": {".css", ".scss"},
        }
        if lang in lang_map and ext not in lang_map[lang]:
            return False
    globs = t.get("glob") or t.get("file_glob") or t.get("files")
    if globs:
        glob_list = [globs] if isinstance(globs, str) else list(globs)
        if glob_list and not any(
            fnmatch(fp.lower(), str(g).lower()) or fnmatch(p.name.lower(), str(g).lower()) for g in glob_list if g
        ):
            return False
    path_re = str(t.get("path_regex") or t.get("file_regex") or t.get("file_pattern") or "").strip()
    if path_re:
        try:
            if not re.search(path_re, fp, re.I):
                return False
        except re.error:
            pass
    return True


def code_tripwire_violations(
    file_path: str,
    new_code_body: str,
    trips: List[Dict[str, Any]],
    full_code_body: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """H4t-Code: Kiểm tra trực tiếp nội dung code mới chuẩn bị ghi đối chiếu với các Tripwires có Require/Forbid."""
    if not new_code_body.strip():
        return []
    req_context = full_code_body if full_code_body is not None else new_code_body
    out: List[Dict[str, Any]] = []
    for t in trips:
        tid = str(t.get("id") or "")
        if "prior-workspace" in tid or "propose-only" in tid or "agnostic-core" in tid or "worktree-isolation" in tid:
            continue
        if not _tripwire_matches_file(file_path, t):
            continue
        trig = str(t.get("trigger") or t.get("trigger_regex") or t.get("pattern") or "")
        req = str(t.get("require") or t.get("Require") or t.get("require_regex") or "")
        forbid = str(t.get("forbid") or t.get("Forbid") or t.get("forbid_regex") or "")
        if not trig and not forbid:
            continue
        try:
            if trig and not re.search(trig, new_code_body, re.I):
                continue
            if forbid and re.search(forbid, new_code_body, re.I):
                out.append(t)
                continue
            if req and not re.search(req, req_context, re.I):
                out.append(t)
        except re.error:
            continue
    return out


def _is_before_only_context(prefix: str) -> bool:
    lines = [ln.strip() for ln in prefix.strip().splitlines() if ln.strip()]
    if not lines:
        return False
    last_ln = lines[-1]
    if not (last_ln.startswith("#") or last_ln.startswith("**") or last_ln.startswith("- **")):
        return False
    return bool(_BEFORE_LABEL_RE.search(last_ln)) and not bool(_AFTER_LABEL_RE.search(last_ln))


def _extract_demo_snippets(md_text: str) -> List[Tuple[str, str]]:
    """F-04/N-03: Tách chỉ các dòng code đề xuất từ 09_tasks_solution (bỏ dòng '-' trong diff và block Before)."""
    snippets: List[Tuple[str, str]] = []
    for m in _DEMO_FENCE_RE.finditer(md_text):
        lang = (m.group(1) or "").strip().lower()
        block = m.group(2) or ""
        if lang in ("diff", "patch") or block.lstrip().startswith(("--- ", "@@ ", "diff --git")):
            cur_file = "_demo.txt"
            plus_by_file: Dict[str, List[str]] = {}
            for ln in block.splitlines():
                if ln.startswith("diff --git "):
                    parts = ln.split()
                    if len(parts) >= 4 and parts[3].startswith("b/"):
                        cur_file = parts[3][2:]
                elif ln.startswith("--- ") and cur_file == "_demo.txt":
                    raw_a = ln[4:].strip().split("\t")[0]
                    if raw_a.startswith("a/"):
                        cur_file = raw_a[2:]
                elif ln.startswith("+++ "):
                    raw_p = ln[4:].strip().split("\t")[0]
                    if raw_p.startswith("b/"):
                        raw_p = raw_p[2:]
                    if raw_p and raw_p != "/dev/null":
                        cur_file = raw_p
                elif ln.startswith("+") and not ln.startswith("+++"):
                    plus_by_file.setdefault(cur_file, []).append(ln[1:])
            for fp_name, lines in plus_by_file.items():
                if lines:
                    snippets.append((fp_name, "\n".join(lines)))
            continue
        prefix = md_text[max(0, m.start() - 240) : m.start()]
        if _is_before_only_context(prefix):
            continue
        ext = _LANG_EXT_MAP.get(lang, "")
        target_m = re.search(r"(?:#|//|--)\s*Target[^:\n]*:\s*([^\s:`\n]+)", block)
        vpath = target_m.group(1) if target_m else (f"_demo{ext}" if ext else "_demo.txt")
        snippets.append((vpath, block))
    return snippets


def tripwire_violations(
    st: List[Dict[str, Any]],
    trips: List[Dict[str, str]],
    exclude_ws: Optional[str] = None,
    target_path: Optional[str] = None,
) -> List[Dict[str, str]]:
    """G-08: tripwire có Require mà sau prompt khớp Trigger chưa có tool call nào khớp Require."""

    def _token(blob: str, s: int, e: int) -> str:
        while s > 0 and blob[s - 1] not in TRIPWIRE_TOKEN_BOUNDARY:
            s -= 1
        while e < len(blob) and blob[e] not in TRIPWIRE_TOKEN_BOUNDARY:
            e += 1
        return blob[s:e].rstrip(",.")

    def _proves(req: str, blob: str) -> bool:
        for m in re.finditer(req, blob, re.I):
            hit = m.group(0)
            if "$" in hit or (exclude_ws and f"/{exclude_ws}/" in hit):
                continue
            tok = _token(blob, m.start(), m.end())
            if tok.startswith("/") and not tok.startswith("//"):
                try:
                    if not Path(tok).exists():
                        continue
                except OSError:
                    continue
            return True
        return False

    norm_target = target_path.replace("\\", "/") if target_path else ""
    out: List[Dict[str, str]] = []
    for t in trips:
        req = t.get("require") or t.get("require_regex")
        if not req:
            continue
        if norm_target:
            try:
                if re.search(req, norm_target, re.I):
                    continue
            except re.error:
                pass
        trig_idx = [
            i
            for i, s in enumerate(st)
            if s.get("type") == "USER_INPUT" and match_tripwires(str(s.get("content", "")), [t], 1)
        ]
        if not trig_idx:
            continue
        first = trig_idx[0]
        try:
            ok = any(
                i > first
                and n in TRIPWIRE_EVIDENCE_TOOLS
                and _proves(req, json.dumps(a, ensure_ascii=False))
                for i, n, a in calls(st)
            )
        except re.error:
            continue
        if not ok:
            out.append(t)
    return out


def demo_tripwire_violations(
    cur_txt: str,
    merged_sol: str,
    loaded_tws: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """H4t-Demo: kiểm tra Code Demo mới thêm trong 09_tasks_solution có vi phạm bài học không."""
    old_snippets_by_path: Dict[str, set[str]] = {}
    for old_vp, old_code in _extract_demo_snippets(cur_txt):
        old_snippets_by_path.setdefault(old_vp, set()).update(old_code.splitlines())
    demo_tw_viol: List[Dict[str, Any]] = []
    seen_tw_ids: set[str] = set()
    for synth_path, snippet_code in _extract_demo_snippets(merged_sol):
        prior_lines = old_snippets_by_path.get(synth_path, set())
        added_snippet = (
            snippet_code
            if not prior_lines
            else "\n".join(ln for ln in snippet_code.splitlines() if ln not in prior_lines)
        )
        for hit in code_tripwire_violations(synth_path, added_snippet, loaded_tws, full_code_body=snippet_code):
            if hit["id"] not in seen_tw_ids:
                seen_tw_ids.add(hit["id"])
                demo_tw_viol.append(hit)
    return demo_tw_viol
