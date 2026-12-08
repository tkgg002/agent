"""Transcript parsing, edit argument previews, manifest lookup, and lesson hygiene."""
from __future__ import annotations

import ast
import json
import re
import shlex
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional, Sequence, Tuple

from .constants import (
    EXEC_RUN,
    EXEC_SINK,
    HEREDOC_RE,
    LESSON_H3_RE,
    LESSON_LOCAL_PATH_RE,
    LESSON_MAX_LINES,
    LESSON_PAREN_EN_RE,
    LESSON_REQUIRED_BULLETS,
    MANIFEST,
    SRC_EXT,
    WRITE_TOOLS,
    WS_NAME_RE,
    WS_WRITE_CMD,
)


def _unquote(val: Any) -> Any:
    if isinstance(val, str) and len(val) >= 2 and val[0] == '"' and val[-1] == '"':
        try:
            return json.loads(val)
        except Exception:
            return val.strip('"')
    return val


def steps(payload: Dict[str, Any]) -> List[Dict[str, Any]]:
    tr = payload.get("transcriptPath", "")
    if not tr:
        return []
    try:
        with open(tr, encoding="utf-8") as f:
            return [json.loads(line) for line in f if line.strip()]
    except OSError:
        return []


def calls(st: List[Dict[str, Any]]) -> Iterator[Tuple[int, Optional[str], Dict[str, Any]]]:
    for i, s in enumerate(st):
        for tc in s.get("tool_calls") or []:
            raw_args = tc.get("args") or {}
            clean_args = {k: _unquote(v) for k, v in raw_args.items()}
            yield i, tc.get("name"), clean_args


def last_user_idx(st: List[Dict[str, Any]]) -> int:
    for i in range(len(st) - 1, -1, -1):
        if st[i].get("type") == "USER_INPUT":
            return i
    return -1


def tgt(args: Dict[str, Any]) -> str:
    return str(_unquote(args.get("TargetFile") or args.get("Path") or args.get("file_path") or ""))


def _parse_chunks(raw_args: Dict[str, Any]) -> List[Dict[str, Any]]:
    chunks = raw_args.get("ReplacementChunks") or raw_args.get("Edits") or raw_args.get("edits") or []
    if isinstance(chunks, str):
        try:
            chunks = json.loads(chunks)
        except Exception:
            return []
    return [ch for ch in chunks if isinstance(ch, dict)] if isinstance(chunks, list) else []


def _chunk_texts(raw_args: Dict[str, Any], keys: Tuple[str, ...]) -> str:
    return "\n".join(
        str(_unquote(ch.get(k) or ""))
        for ch in _parse_chunks(raw_args)
        for k in keys
        if ch.get(k)
    )


def old_arg(raw_args: Dict[str, Any]) -> str:
    base = str(_unquote(raw_args.get("TargetContent") or raw_args.get("Target") or raw_args.get("old_string") or ""))
    extra = _chunk_texts(raw_args, ("TargetContent", "Target", "oldText", "old_string"))
    return f"{base}\n{extra}".strip("\n") if extra else base


def new_arg(raw_args: Dict[str, Any]) -> str:
    base = (
        str(_unquote(raw_args.get("CodeContent") or ""))
        + str(_unquote(raw_args.get("ReplacementContent") or ""))
        + str(_unquote(raw_args.get("Content") or ""))
        + str(_unquote(raw_args.get("Replacement") or ""))
        + str(_unquote(raw_args.get("new_string") or ""))
    )
    extra = _chunk_texts(raw_args, ("ReplacementContent", "Replacement", "newText", "new_string"))
    return f"{base}\n{extra}".strip("\n") if extra else base


def _apply_edit_preview(cur_txt: str, raw_args: Dict[str, Any], old_s: str, body: str) -> str:
    chunks = _parse_chunks(raw_args)
    if chunks:
        merged = cur_txt
        for ch in chunks:
            c_old = str(_unquote(ch.get("TargetContent") or ch.get("Target") or ch.get("oldText") or ch.get("old_string") or ""))
            c_new = str(_unquote(ch.get("ReplacementContent") or ch.get("Replacement") or ch.get("newText") or ch.get("new_string") or ""))
            if c_old:
                merged = merged.replace(c_old, c_new, 1)
        return merged
    return cur_txt.replace(old_s, body, 1) if old_s else body


def is_mem_path(path_str: str, mem_root: Path) -> bool:
    return (str(mem_root) in path_str) or ("/memory/" in path_str)


def is_scratch_path(path_str: str, scratch_roots: Sequence[Path]) -> bool:
    try:
        p = Path(path_str).expanduser().resolve()
    except OSError:
        return False
    return any(p == r or r in p.parents for r in (x.resolve() for x in scratch_roots))


def is_src(path_str: str, mem_root: Path, scratch_roots: Sequence[Path]) -> bool:
    clean = str(_unquote(path_str or ""))
    if not clean or is_mem_path(clean, mem_root) or is_scratch_path(clean, scratch_roots):
        return False
    return Path(clean).suffix in SRC_EXT


def is_test_file(path_str: str) -> bool:
    p = Path(str(_unquote(path_str or "")))
    name = p.name.lower()
    return (
        name.endswith("_test.go")
        or name.startswith("test_")
        or name.endswith("_test.py")
        or ".test." in name
        or ".spec." in name
        or "/tests/" in p.as_posix().lower()
    )


def touched(st: List[Dict[str, Any]], pattern: str, after: int = -1) -> bool:
    return any(
        i > after
        and (
            (nm in WRITE_TOOLS and bool(re.search(pattern, tgt(a) or json.dumps(a, ensure_ascii=False))))
            or (nm == "run_command" and bool(re.search(pattern, str(a.get("CommandLine") or ""))))
        )
        for i, nm, a in calls(st)
    )


def _tool_results(st: List[Dict[str, Any]], i: int) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for s in st[i + 1 :]:
        if s.get("type") in ("PLANNER_RESPONSE", "USER_INPUT"):
            break
        if s.get("type") == "GENERIC":
            out.append(s)
    return out


def _cmd_succeeded_since(st: List[Dict[str, Any]], pattern: str, after: int = -1) -> bool:
    """True nếu có run_command khớp pattern sau bước `after` và KHÔNG có status == ERROR."""
    for i, s in enumerate(st):
        if i <= after:
            continue
        tcs = s.get("tool_calls") or []
        if not tcs:
            continue
        res = _tool_results(st, i)
        for pos, tc in enumerate(tcs):
            if tc.get("name") != "run_command":
                continue
            cmd = str((tc.get("args") or {}).get("CommandLine") or "")
            if not re.search(pattern, cmd):
                continue
            if len(res) == len(tcs) and res[pos].get("status") == "ERROR":
                continue
            return True
    return False


def wrote_workspace(st: List[Dict[str, Any]], after: int = -1) -> bool:
    """H7: chỉ coi là có thay đổi workspace khi turn GHI vào workspace (lệnh chỉ đọc ls/find/grep không tính)."""
    for i, nm, a in calls(st):
        if i <= after:
            continue
        if nm in WRITE_TOOLS and "/workspaces/" in tgt(a).replace("\\", "/"):
            return True
        cmd = str(a.get("CommandLine") or "") if nm == "run_command" else ""
        cmd = re.sub(r"\d?>&\d|\d?>\s*/dev/null", "", cmd)
        if "workspaces/" in cmd and WS_WRITE_CMD.search(cmd):
            return True
    return False


def src_edits(st: List[Dict[str, Any]], mem_root: Path, scratch_roots: Sequence[Path]) -> List[Tuple[int, str]]:
    edits: List[Tuple[int, str]] = []
    for i, s in enumerate(st):
        tcs = s.get("tool_calls") or []
        if not tcs:
            continue
        res = _tool_results(st, i)
        for pos, tc in enumerate(tcs):
            f = tgt({k: _unquote(v) for k, v in (tc.get("args") or {}).items()})
            if tc.get("name") not in WRITE_TOOLS or not is_src(f, mem_root, scratch_roots):
                continue
            if len(res) == len(tcs) and res[pos].get("status") == "ERROR":
                continue
            edits.append((i, f))
    return edits


def lessons_edits_since(st: List[Dict[str, Any]], after: int = -1) -> List[int]:
    edits: List[int] = []
    for i, s in enumerate(st):
        if i <= after:
            continue
        tcs = s.get("tool_calls") or []
        if not tcs:
            continue
        res = _tool_results(st, i)
        for pos, tc in enumerate(tcs):
            if tc.get("name") not in WRITE_TOOLS:
                continue
            f = tgt({k: _unquote(v) for k, v in (tc.get("args") or {}).items()})
            if not f.replace("\\", "/").endswith("/memory/global/lessons.md"):
                continue
            if len(res) == len(tcs) and res[pos].get("status") == "ERROR":
                continue
            edits.append(i)
    return edits


def validate_lesson_append_hygiene(args: Dict[str, Any]) -> List[str]:
    """H2b: Chặn ngay tại pre-write nếu Agent append bài học mới sai cấu trúc Global vào lessons.md."""
    old_text, new_text = old_arg(args), new_arg(args)
    if old_text and new_text.startswith(old_text):
        added = new_text[len(old_text) :]
    elif old_text and old_text in new_text:
        added = new_text.replace(old_text, "", 1)
    else:
        added = new_text

    if not added.strip():
        return []

    lines = added.splitlines()
    h3_indices = [i for i, ln in enumerate(lines) if ln.startswith("### ")]
    if not h3_indices:
        return [
            "Mọi bài học append vào `lessons.md` bắt buộc phải bắt đầu bằng Header `### [YYYY-MM-DD] <Tiêu đề> (<English Summary>)`."
        ]

    issues: List[str] = []
    for idx, start_i in enumerate(h3_indices):
        end_i = h3_indices[idx + 1] if idx + 1 < len(h3_indices) else len(lines)
        block = [ln for ln in lines[start_i:end_i] if ln.strip() and not ln.startswith("## ")]
        header_line = block[0]
        m = LESSON_H3_RE.match(header_line)
        if not m:
            issues.append(f"Header '{header_line[:60]}' sai cú pháp `### [YYYY-MM-DD] <Tiêu đề> (<English Summary>)`.")
        elif not LESSON_PAREN_EN_RE.search(m.group(2)):
            issues.append(
                f"Header '{header_line[:60]}' thiếu cụm tóm tắt Tiếng Anh trong ngoặc đơn `(...)` (>=10 ký tự) ở cuối dòng."
            )
        if len(block) > LESSON_MAX_LINES:
            issues.append(
                f"Mục bài học '{header_line[:50]}' dài {len(block)} dòng (vượt trần {LESSON_MAX_LINES} dòng). "
                "Bắt buộc tóm tắt gọn đúng 1 dòng cho mỗi trường!"
            )
        raw_block = "\n".join(block)
        for req_b in LESSON_REQUIRED_BULLETS:
            if req_b not in raw_block:
                issues.append(f"Mục '{header_line[:50]}' thiếu trường bắt buộc `{req_b}`.")
        if LESSON_LOCAL_PATH_RE.search(raw_block):
            issues.append(
                f"Mục '{header_line[:50]}' chứa đường dẫn cục bộ `/Users/...`. Bắt buộc trừu tượng hóa 100% thành Global Pattern!"
            )
    return issues


def project_reads_since(
    st: List[Dict[str, Any]], after: int, agent_root: Path, mem_root: Path
) -> List[str]:
    mroot = str(mem_root)
    aroot = str(agent_root)
    reads: List[str] = []
    for i, n, a in calls(st):
        if i <= after:
            continue
        if n in ("view_file", "read_file", "grep_search", "find_by_name"):
            p = str(
                a.get("AbsolutePath")
                or a.get("Path")
                or a.get("SearchPath")
                or a.get("SearchDirectory")
                or ""
            )
            if p and (aroot not in p) and (mroot not in p) and ("/.gemini/" not in p):
                reads.append(p)
    return reads


def latest_solution_suffix(st: List[Dict[str, Any]], after: int = -1) -> Optional[str]:
    for i, nm, a in reversed(list(calls(st))):
        if i <= after or nm not in WRITE_TOOLS:
            continue
        m = re.search(r"09_tasks_solution_([^/\"\\]+)\.md$", tgt(a))
        if m:
            return m.group(1)
    return None


def active_ws(st: List[Dict[str, Any]], ws_root: Path, fallback_ws_root: Path) -> Optional[str]:
    roots = [str(ws_root), "/memory/workspaces"]
    for _, _, a in reversed(list(calls(st))):
        dumped = json.dumps(a, ensure_ascii=False)
        for r in roots:
            for m in re.finditer(re.escape(r) + WS_NAME_RE, dumped):
                name = m.group(1)
                if (ws_root / name).is_dir() or (fallback_ws_root / name).is_dir():
                    return name
    return None


def manifest_for(file_path: str) -> Tuple[Optional[Path], Optional[Dict[str, Any]]]:
    """Find nearest .agent-project.json walking up from file_path."""
    try:
        resolved = Path(_unquote(file_path)).resolve()
    except OSError:
        return None, None
    for d in [resolved.parent, *resolved.parents]:
        mf = d / MANIFEST
        try:
            if mf.is_file():
                return d, json.loads(mf.read_text(encoding="utf-8"))
        except OSError:
            continue
    return None, None


def component_for(file_path: str) -> Tuple[Optional[Path], Optional[Dict[str, Any]]]:
    """Return (project_root, component_dict) with the longest matching path prefix."""
    clean_path = str(_unquote(file_path))
    root, mf = manifest_for(clean_path)
    if not root or not mf:
        return None, None
    try:
        rel = Path(clean_path).resolve().relative_to(root).as_posix()
    except ValueError:
        return None, None
    hits: List[Dict[str, Any]] = []
    for c in mf.get("components", []):
        cpath = c.get("path", "").rstrip("/")
        if cpath in ("", ".") or rel == cpath or rel.startswith(cpath + "/"):
            hits.append(c)
    best = max(hits, key=lambda c: len(c.get("path", "").rstrip("/")), default=None)
    return root, best


def strip_file_heredocs(cmd: str) -> str:
    """H5: bỏ thân heredoc CHỈ khi nó được ghi ra file (cat/tee + redirect) và không chảy vào trình thông dịch."""

    def repl(m: "re.Match[str]") -> str:
        head = m.group("head")
        to_file = re.search(r"\b(cat|tee)\b", head) and re.search(r"(>>?|\btee\b)", head)
        return head + m.group("tag") if to_file and not EXEC_SINK.search(head) else m.group(0)

    stripped = HEREDOC_RE.sub(repl, cmd)
    return cmd if EXEC_RUN.search(stripped) else stripped


_PY_MOCK_IDENT_RE = re.compile(r"^(?:fake\w+Repo|\w+Fn)$")
_PY_MOCK_MODULES = frozenset({"sql" + "mock", "fake" + "model"})
_SCRIPT_INTERPRETERS = frozenset({"bash", "sh", "zsh", "python", "python3", "source", "."})
_SHELL_PREFIXES = frozenset({"env", "exec", "command", "time", "nohup"})
_ENV_ASSIGN_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*=.*$")
_SHELL_SEPS = frozenset({";", "&&", "||", "|", "&", "\n"})


def has_python_prod_mock_ast(source_text: str, added_text: Optional[str] = None) -> Optional[bool]:
    """W02: AST-based mock pollution detector for Python production files.

    Returns True if a mock import/definition/attribute is present (and in added_text when given),
    False if cleanly parsed with no mock pollution, or None on SyntaxError (caller falls back).
    """
    try:
        tree = ast.parse(source_text)
    except SyntaxError:
        return None
    check_added = added_text if added_text is not None else source_text
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                top = alias.name.split(".")[0].lower()
                if top in _PY_MOCK_MODULES and re.search(rf"\b{re.escape(top)}\b", check_added, re.I):
                    return True
        elif isinstance(node, ast.ImportFrom):
            mod = (node.module or "").split(".")[0].lower()
            if mod in _PY_MOCK_MODULES and re.search(rf"\b{re.escape(mod)}\b", check_added, re.I):
                return True
        elif isinstance(node, ast.FunctionDef):
            if _PY_MOCK_IDENT_RE.match(node.name) and re.search(rf"\b{re.escape(node.name)}\b", check_added):
                return True
        elif isinstance(node, ast.Name):
            low = node.id.lower()
            if (low in _PY_MOCK_MODULES or _PY_MOCK_IDENT_RE.match(node.id)) and re.search(
                rf"\b{re.escape(node.id)}\b", check_added
            ):
                return True
    return False


def _iter_executed_scripts(cmd: str) -> List[Path]:
    """Extract only local .sh/.py paths appearing in executable command positions (never data arguments)."""
    try:
        lex = shlex.shlex(cmd, posix=True, punctuation_chars=";&|\n")
        lex.whitespace_split = False
        tokens = list(lex)
    except ValueError:
        tokens = cmd.split()
    out: List[Path] = []
    # Split into simple commands on shell separators
    segments: List[List[str]] = [[]]
    for tok in tokens:
        if tok in _SHELL_SEPS or "\n" in tok:
            if segments[-1]:
                segments.append([])
        else:
            segments[-1].append(tok)
    for seg in segments:
        i = 0
        while i < len(seg) and (_ENV_ASSIGN_RE.match(seg[i]) or seg[i] in _SHELL_PREFIXES):
            i += 1
        if i >= len(seg):
            continue
        head = seg[i]
        head_base = Path(head).name
        cand: Optional[str] = None
        if head_base in _SCRIPT_INTERPRETERS:
            j = i + 1
            while j < len(seg) and seg[j].startswith("-"):
                if seg[j] in ("-c", "-m"):
                    j = len(seg)
                    break
                j += 1
            if j < len(seg):
                cand = seg[j]
        elif head.endswith((".sh", ".py")) and (head.startswith(("/", "./", "../"))):
            cand = head
        if cand and cand.endswith((".sh", ".py")):
            out.append(Path(cand))
    return out


def _strip_script_comments(text: str) -> str:
    return "\n".join(ln for ln in text.splitlines() if not ln.lstrip().startswith("#"))


def expand_indirect_script_body(cmd: str, max_bytes: int = 65536) -> str:
    """W02/H5: ghép thêm nội dung script cục bộ (.sh/.py <= 64KB) khi run_command thực thi trực tiếp nó."""
    parts: List[str] = [cmd]
    seen: set[str] = set()
    for p in _iter_executed_scripts(cmd):
        key = str(p)
        if key in seen:
            continue
        seen.add(key)
        try:
            if p.is_file() and p.stat().st_size <= max_bytes:
                parts.append(_strip_script_comments(p.read_text(encoding="utf-8", errors="ignore")))
        except OSError:
            continue
    return "\n".join(parts)
