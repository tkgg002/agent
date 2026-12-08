#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""evidence_run.py — Biên lai chạy lệnh thật (chống "test láo").

Usage:
  python3 tooling/evidence_run.py --workspace <ws> --kind unit|integration|runtime [--cwd DIR] -- <cmd...>

Ghi memory/workspaces/<ws>/06_evidence/EV-<YYYYmmddTHHMMSS>-<hex4>.json và in "EVIDENCE <id> exit=<n>".
Exit code = exit code của lệnh; 3 = INVALID_INPUT.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import secrets
import shlex
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import List, Optional

AGENT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_WS_ROOT = AGENT_ROOT / "memory" / "workspaces"
KINDS = ("unit", "integration", "runtime")
SHELL_MISUSE_CODES = {2, 126, 127}
SCRATCH_ROOTS = tuple(
    Path(p).expanduser()
    for p in os.environ.get("AGY_SCRATCH_ROOTS", str(Path.home() / ".gemini" / "antigravity" / "brain")).split(os.pathsep)
    if p
)
SRC_SUFFIXES = (".py", ".go", ".ts", ".tsx", ".js", ".jsx", ".rs", ".java", ".kt", ".sql", ".sh", ".json", ".toml", ".yaml", ".yml")
# Lệnh test runner không được khai báo là bằng chứng runtime.
TEST_RUNNER_RE = re.compile(
    r"(\bunittest\b|\bpytest\b|\bgo\s+test\b|\bjest\b|\bvitest\b|\bmocha\b|\bnpm\s+(run\s+)?test\b|"
    r"\byarn\s+test\b|\bmvn\s+test\b|\bgradle\w*\s+test\b|\bcargo\s+test\b|mutation_gate\.py)",
    re.I,
)
# Cờ bỏ qua/né test — biên lai chứa cờ này không được dùng để claim PASS hoàn chỉnh.
SKIP_TEST_FLAG_RE = re.compile(
    r"(?:^|\s)(?:-skip(?:=|\s|$)|--skip(?:=|\s|$)|--ignore(?:=|\s|$)|--exclude(?:=|\s|$)"
    r"|--testPathIgnorePatterns(?:=|\s|$)|-DskipTests\b|-Dmaven\.test\.skip\b|-x\s+test\b"
    r"|-k\s+(?:['\"][^'\"]*\bnot\s+[^'\"]*['\"]|not\s+))",
    re.I,
)
_INSPECT_BINS = frozenset({
    "wc", "ls", "cat", "head", "tail", "grep", "egrep", "fgrep", "rg", "awk", "sed",
    "find", "stat", "echo", "printf", "true", "false", "pwd", "which", "type", "file",
    "du", "df", "cut", "sort", "uniq", "tr", "diff", "dirname", "basename", "realpath",
    "readlink", "date", "uname", "id", "whoami", "env", "printenv", "test", "[",
    "tee", "nl", "column", "fmt", "fold", "rev", "paste", "join", "comm", "cmp",
    "md5", "md5sum", "shasum", "sha256sum", "cksum", "strings", "hexdump", "od", "xxd",
    "jq", "yq", "bc", "expr", "seq", "sleep", "cd", "export", "unset", "set",
    "exit", "return", "touch", "mkdir", "cp", "mv", "rm", "chmod", "ln",
})
_STATIC_LINT_BINS = frozenset({
    "tsc", "eslint", "prettier", "biome", "ruff", "flake8", "mypy", "pyright", "pylint",
    "black", "isort", "shellcheck", "hadolint", "golangci-lint", "staticcheck",
})
_GIT_RO_SUBS = frozenset({
    "diff", "status", "log", "show", "rev-parse", "ls-files", "branch", "tag",
    "describe", "blame", "shortlog",
})
_GO_STATIC_SUBS = frozenset({"build", "vet", "fmt", "list", "doc", "version", "env", "mod"})
_CARGO_STATIC_SUBS = frozenset({"check", "build", "clippy", "fmt"})
_PY_STATIC_MODS = frozenset({"py_compile", "compileall", "flake8", "mypy", "ruff", "pylint", "black", "isort"})
_JS_STATIC_CMDS = frozenset({"tsc", "eslint", "lint", "build", "typecheck", "check", "prettier", "biome"})
_WRAPPERS = frozenset({"env", "command", "nohup", "time", "nice", "timeout"})
_GLOB_CHARS = frozenset("*?[")
_SHELL_OPS = frozenset({"&&", "||", ";", "|", "&", ">", ">>", "<", "2>&1", "1>&2"})
STDOUT_TAIL = 6000


def _join_cmd_tokens(cmd: List[str]) -> str:
    """Nối argv sau `--` mà không làm shell con mở rộng glob ngoài ý muốn trên token đã tách (vd: -p test_*.py)."""
    if not cmd:
        return ""
    if len(cmd) == 1:
        return cmd[0]
    parts: List[str] = []
    for tok in cmd:
        already_quoted = len(tok) >= 2 and tok[0] == tok[-1] and tok[0] in ("'", '"')
        has_shell_meta = any(op in tok for op in (">", "<", "|", ";", "&", "$", "`"))
        if (
            tok
            and tok not in _SHELL_OPS
            and not already_quoted
            and not has_shell_meta
            and any(ch in tok for ch in _GLOB_CHARS)
        ):
            parts.append(shlex.quote(tok))
        else:
            parts.append(tok)
    return " ".join(parts)


def _split_shell_segments(cmd_str: str) -> List[str]:
    """Tách chuỗi lệnh theo &&, ||, ;, | bên ngoài dấu nháy."""
    segs: List[str] = []
    buf: List[str] = []
    q: Optional[str] = None
    i, n = 0, len(cmd_str)
    while i < n:
        ch = cmd_str[i]
        if q:
            buf.append(ch)
            if ch == "\\" and q == '"' and i + 1 < n:
                i += 1
                buf.append(cmd_str[i])
            elif ch == q:
                q = None
            i += 1
            continue
        if ch in ("'", '"'):
            q = ch
            buf.append(ch)
            i += 1
            continue
        if cmd_str[i : i + 2] in ("&&", "||"):
            segs.append("".join(buf).strip())
            buf = []
            i += 2
            continue
        if ch in (";", "|"):
            segs.append("".join(buf).strip())
            buf = []
            i += 1
            continue
        buf.append(ch)
        i += 1
    if buf:
        segs.append("".join(buf).strip())
    return [s for s in segs if s]


def _unwrap_tokens(seg: str) -> List[str]:
    try:
        toks = shlex.split(seg)
    except ValueError:
        toks = seg.split()
    i = 0
    while i < len(toks):
        t = toks[i]
        if re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", t):
            i += 1
            continue
        base = Path(t).name
        if base in _WRAPPERS:
            i += 1
            while i < len(toks) and toks[i].startswith("-"):
                flag = toks[i]
                i += 1
                if flag in ("-n", "-s", "-k", "-u") and i < len(toks):
                    i += 1
            if base == "timeout" and i < len(toks) and re.match(r"^\d+(\.\d+)?[smhd]?$", toks[i]):
                i += 1
            continue
        break
    return toks[i:]


def _is_non_runtime_segment(seg: str) -> bool:
    toks = _unwrap_tokens(seg)
    if not toks:
        return True
    head = Path(toks[0]).name.lower()
    if head in ("sh", "bash", "zsh"):
        for idx in range(1, len(toks)):
            if re.match(r"^-[a-zA-Z]*c$", toks[idx]) and idx + 1 < len(toks):
                return is_non_runtime_cmd(toks[idx + 1])
    if head in _INSPECT_BINS or head in _STATIC_LINT_BINS:
        return True
    if head == "git":
        j = 1
        while j < len(toks) and toks[j].startswith("-"):
            j += 2 if toks[j] in ("-C", "-c", "--git-dir", "--work-tree") else 1
        return j < len(toks) and toks[j].lower() in _GIT_RO_SUBS
    if head == "go" and len(toks) >= 2:
        return toks[1].lower() in _GO_STATIC_SUBS
    if head == "cargo" and len(toks) >= 2:
        return toks[1].lower() in _CARGO_STATIC_SUBS
    if head in ("python", "python3") and len(toks) >= 3 and toks[1] == "-m":
        return toks[2].lower() in _PY_STATIC_MODS
    if head in ("npx", "npm", "yarn", "pnpm") and len(toks) >= 2:
        sub = toks[1].lower()
        if sub == "run" and len(toks) >= 3:
            sub = toks[2].lower()
        if sub in _JS_STATIC_CMDS or sub.startswith("build:"):
            return True
    return False


def is_non_runtime_cmd(cmd_str: str) -> bool:
    """True nếu toàn bộ lệnh chỉ là đọc/thống kê/inspect hoặc build/lint tĩnh (không phải thực thi runtime)."""
    segs = _split_shell_segments(cmd_str or "")
    return not segs or all(_is_non_runtime_segment(s) for s in segs)


def has_skip_test_flag(cmd_str: str) -> bool:
    return bool(SKIP_TEST_FLAG_RE.search(cmd_str or ""))


def _git(repo: Path, *args: str) -> Optional[str]:
    try:
        r = subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True, timeout=20)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return r.stdout if r.returncode == 0 else None


def source_fingerprint(cwd: Path, scope_dir: Optional[Path] = None) -> str:
    """sha256 nội dung file source của repo chứa cwd (hoặc thu hẹp theo scope_dir khi truyền). Commit không đổi giá trị."""
    root_out = _git(cwd, "rev-parse", "--show-toplevel")
    root = Path(root_out.strip()).resolve() if root_out else cwd.resolve()
    git_args = ["ls-files", "-co", "--exclude-standard"]
    if scope_dir is not None:
        try:
            rel_scope = scope_dir.resolve().relative_to(root).as_posix()
            if rel_scope and rel_scope != ".":
                git_args.extend(["--", rel_scope])
        except ValueError:
            pass
    listing = _git(root, *git_args)
    files = sorted(
        f for f in (listing.splitlines() if listing is not None else [])
        if f.endswith(SRC_SUFFIXES) and not f.startswith("memory/") and "/__pycache__/" not in f
    )
    h = hashlib.sha256()
    for rel in files:
        p = root / rel
        try:
            data = p.read_bytes()
        except OSError:
            continue
        h.update(rel.encode("utf-8") + b"\0" + hashlib.sha256(data).digest())
    return h.hexdigest()


def _is_ephemeral_tmp(cwd: Path) -> bool:
    try:
        tmp_roots = {Path(tempfile.gettempdir()).resolve(), Path("/tmp").resolve()}
        resolved = cwd.resolve()
    except OSError:
        return False
    return any(resolved == r or r in resolved.parents for r in tmp_roots)


def _is_scratch_dir(cwd: Path) -> bool:
    try:
        resolved = cwd.resolve()
    except OSError:
        return False
    return any(resolved == r or r in resolved.parents for r in (x.resolve() for x in SCRATCH_ROOTS))


def run(
    ws: str,
    kind: str,
    cmd: List[str],
    cwd: Path,
    ws_root: Path = DEFAULT_WS_ROOT,
    expect_fail: bool = False,
) -> int:
    cmd_str = _join_cmd_tokens(cmd)
    if kind not in KINDS or not cmd_str.strip():
        print("INVALID_INPUT: cần --kind unit|integration|runtime và lệnh sau --", file=sys.stderr)
        return 3
    if kind == "runtime" and TEST_RUNNER_RE.search(cmd_str):
        print("INVALID_INPUT: lệnh test runner không phải bằng chứng runtime — dùng --kind unit/integration", file=sys.stderr)
        return 3
    if kind in ("runtime", "integration") and is_non_runtime_cmd(cmd_str):
        print(f"INVALID_INPUT: lệnh chỉ đọc/thống kê/build tĩnh không phải bằng chứng {kind}", file=sys.stderr)
        return 3
    ws_dir = ws_root / ws
    if not ws_dir.is_dir():
        print(f"INVALID_INPUT: workspace không tồn tại: {ws_dir}", file=sys.stderr)
        return 3
    started = dt.datetime.now().astimezone()
    proc = subprocess.run(cmd_str, shell=True, cwd=str(cwd), capture_output=True, text=True)
    out = (proc.stdout or "") + (proc.stderr or "")
    ev_id = f"EV-{started.strftime('%Y%m%dT%H%M%S')}-{secrets.token_hex(2)}"
    resolved_cwd = cwd.resolve()
    record = {
        "id": ev_id,
        "cmd": cmd_str,
        "cwd": str(resolved_cwd),
        "kind": kind,
        "exit": proc.returncode,
        "started_at": started.isoformat(timespec="seconds"),
        "stdout_tail": out[-STDOUT_TAIL:],
        "stdout_sha256": hashlib.sha256(out.encode("utf-8")).hexdigest(),
        "src_fingerprint": source_fingerprint(cwd),
        "component_scope": str(resolved_cwd),
        "component_fingerprint": source_fingerprint(cwd, scope_dir=resolved_cwd),
        "skipped_tests_flag": has_skip_test_flag(cmd_str),
    }
    isolated_tmp = _is_ephemeral_tmp(cwd) and not _is_ephemeral_tmp(ws_dir)
    if (
        proc.returncode != 0
        and not expect_fail
        and proc.returncode not in SHELL_MISUSE_CODES
        and not isolated_tmp
        and not _is_scratch_dir(cwd)
    ):
        # Flywheel: a real FAIL after the gate ACCEPTed -> hard negatives for VegaML (fail-soft, exit code unchanged).
        try:
            from hard_negative_feedback import feed_runtime_fail
        except ImportError:
            sys.path.insert(0, str(Path(__file__).resolve().parent))
            from hard_negative_feedback import feed_runtime_fail
        record["hard_negatives"] = feed_runtime_fail(ws_dir, ev_id)
    ev_dir = ws_dir / "06_evidence"
    ev_dir.mkdir(parents=True, exist_ok=True)
    (ev_dir / f"{ev_id}.json").write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    sys.stdout.write(out[-2000:])
    print(f"\nEVIDENCE {ev_id} exit={proc.returncode}")
    return proc.returncode


def main(argv: Optional[List[str]] = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    if "--" not in argv:
        print("INVALID_INPUT: thiếu '--' trước lệnh", file=sys.stderr)
        return 3
    i = argv.index("--")
    ap = argparse.ArgumentParser()
    ap.add_argument("--workspace", required=True)
    ap.add_argument("--kind", required=True, choices=KINDS)
    ap.add_argument("--cwd", default=os.getcwd())
    ap.add_argument("--ws-root", default=str(DEFAULT_WS_ROOT))
    ap.add_argument("--expect-fail", action="store_true", help="RED test chủ đích kỳ vọng exit != 0 (không gửi hard-negative)")
    a = ap.parse_args(argv[:i])
    return run(a.workspace, a.kind, argv[i + 1 :], Path(a.cwd), Path(a.ws_root), expect_fail=a.expect_fail)


if __name__ == "__main__":
    sys.exit(main())
