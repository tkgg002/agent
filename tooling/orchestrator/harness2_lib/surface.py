"""Harness^2 AgentSurfaceValidator, Auto-Trigger Compiler, and Orthogonal Axis Guard (F2, F3)."""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import re
import sys
from typing import Dict, List, Optional, Tuple

AGENT_ROOT = Path(__file__).resolve().parents[3]
if str(AGENT_ROOT) not in sys.path:
    sys.path.insert(0, str(AGENT_ROOT))

from hooks.agy.agy_guard import PROD_MOCK_POLLUTION, SRC_EXT  # noqa: E402
from tooling.build_lessons_index import (  # noqa: E402
    MAX_INDEX_BYTES,
    parse_lessons,
    validate_global_hygiene,
)
from tooling.mutation_gate import DEFAULT_WS_ROOT  # noqa: E402

Tree = Dict[str, str]

# Bảo vệ các hàm chốt chặn cốt lõi không bao giờ bị INV Proposer xóa mất khi tối ưu hóa đệ quy
CORE_INVARIANT_SYMBOLS: Dict[str, Tuple[str, ...]] = {
    "tooling/build_lessons_index.py": (
        "validate_global_hygiene",
        "parse_lessons",
        "build_tripwires",
        "build_index",
    ),
    "hooks/agy/agy_guard.py": (
        "validate_lesson_append_hygiene",
        "code_tripwire_violations",
        "tripwire_violations",
        "handle_pre_write",
        "handle_stop",
    ),
    "tooling/verify_governance.py": (
        "verify_global_lessons_integrity",
        "verify_workspace_docs",
    ),
}

_FRONTMATTER_RE = re.compile(r"\A---\r?\n(.*?)\r?\n---(?:\r?\n|\Z)", re.S)


def _extract_yaml_frontmatter(src: str) -> str:
    """Đóng AF-04: Tách chính xác khối YAML frontmatter nằm giữa cặp dấu --- ở đầu file."""
    m = _FRONTMATTER_RE.match(src)
    return m.group(1) if m else ""


def _has_skill_trigger_token(body: str, sname: str) -> bool:
    """Đóng AF-04: Kiểm tra tên skill theo ranh giới từ/token, tránh dương tính giả do chuỗi con."""
    return bool(re.search(rf"(?<![\w\-]){re.escape(sname)}(?![\w\-])", body))


def _resolve_latest_workspace_dir(ws_root: Path = DEFAULT_WS_ROOT) -> Path:
    """Phân giải động thư mục workspace có hồ sơ S3 hợp lệ mới nhất (Agnostic Core — không hardcode tên cũ)."""
    if not ws_root.is_dir():
        return ws_root
    candidates: List[Tuple[float, Path]] = []
    for d in ws_root.iterdir():
        if not d.is_dir():
            continue
        sols = list(d.glob("09_tasks_solution*.md"))
        if sols:
            newest_mtime = max(p.stat().st_mtime for p in sols)
            candidates.append((newest_mtime, d))
    if candidates:
        candidates.sort(key=lambda x: x[0], reverse=True)
        return candidates[0][1]
    dirs = [d for d in ws_root.iterdir() if d.is_dir()]
    return max(dirs, key=lambda d: d.stat().st_mtime) if dirs else ws_root


@dataclass(frozen=True)
class AgentSurfaceSpec:
    name: str = "agy_agent"
    always_on: Tuple[str, ...] = ("GEMINI.md", "OPERATOR_MAP.md")
    always_on_max: int = 24_000
    skill_dir: str = "skills"
    autotrigger_file: str = "OPERATOR_MAP.md"


def load_agent_surface_tree(agent_root: Path = AGENT_ROOT) -> Tree:
    """Đọc cây cấu hình /agent thực tế từ đĩa phục vụ kiểm định bề mặt F3."""
    tree: Tree = {}
    for rel in ("GEMINI.md", "OPERATOR_MAP.md"):
        p = agent_root / rel
        if p.is_file():
            tree[rel] = p.read_text(encoding="utf-8")

    skills_root = agent_root / "skills"
    if skills_root.is_dir():
        for sp in sorted(skills_root.glob("*/SKILL.md")):
            rel = sp.relative_to(agent_root).as_posix()
            tree[rel] = sp.read_text(encoding="utf-8")

    for sub in ("tooling", "hooks/agy"):
        sub_dir = agent_root / sub
        if sub_dir.is_dir():
            for py in sorted(sub_dir.rglob("*.py")):
                if "__pycache__" in py.parts or "tests" in py.parts:
                    continue
                rel = py.relative_to(agent_root).as_posix()
                tree[rel] = py.read_text(encoding="utf-8")
    return tree


def validate_agent_surface(
    surface: AgentSurfaceSpec,
    tree: Tree,
    lessons_source: Optional[Path] = None,
) -> List[str]:
    """Đóng F3, AF-04 & Global Hygiene: Kiểm tra always_on_max, SKILL.md, compile .py, Core Symbols và lessons.md."""
    errs: List[str] = []
    body = "\n\n".join(tree.get(a, "") for a in surface.always_on)
    body_bytes = len(body.encode("utf-8"))
    if body_bytes > surface.always_on_max:
        errs.append(
            f"always-on vượt trần: {body_bytes} bytes (chars={len(body)}) > {surface.always_on_max} (INDEX cap={MAX_INDEX_BYTES})"
        )

    skill_rx = re.compile(rf"^{re.escape(surface.skill_dir)}/([a-z0-9][a-z0-9_\-]*)/SKILL\.md$")
    script_ref_rx = re.compile(
        r"python3?\s+(?:/Users/\S+/agent/|agent/)?((?:tooling|hooks/agy)/[\w./\-]+\.py)"
    )

    for rel, src in sorted(tree.items()):
        m = skill_rx.fullmatch(rel)
        if m:
            sname = m.group(1)
            fm = _extract_yaml_frontmatter(src)
            if not re.search(r"^description:\s*\S", fm, re.M):
                errs.append(f"{rel} thiếu description: trong YAML frontmatter")
            m_name = re.search(r"^name:\s*(\S+)\s*$", fm, re.M)
            if not (m_name and m_name.group(1) == sname):
                errs.append(f"{rel} cần frontmatter name: {sname} khớp tên thư mục")
            if not _has_skill_trigger_token(body, sname):
                errs.append(
                    f"skill '{sname}' chưa được nhắc tên trong {surface.always_on} (dead weight)"
                )

        if rel.endswith(".py"):
            try:
                compile(src, rel, "exec")
            except SyntaxError as exc:
                errs.append(f"{rel} lỗi cú pháp Python tại dòng {exc.lineno}: {exc.msg}")

            if rel in CORE_INVARIANT_SYMBOLS:
                for req_sym in CORE_INVARIANT_SYMBOLS[rel]:
                    if not re.search(rf"\bdef\s+{re.escape(req_sym)}\b", src):
                        errs.append(
                            f"{rel} bị mất hàm bảo vệ cốt lõi '{req_sym}()' (Core Invariant Violation)"
                        )

        if m or rel in surface.always_on:
            for ref in script_ref_rx.findall(src):
                if ref not in tree:
                    errs.append(
                        f"{rel} gọi script '{ref}' nhưng file này không tồn tại trong cây cấu hình"
                    )

    if lessons_source is not None and lessons_source.is_file():
        try:
            l_entries = parse_lessons(lessons_source.read_text(encoding="utf-8"))
            validate_global_hygiene(l_entries)
        except Exception as exc:
            errs.append(f"lessons.md Global Hygiene Error: {exc}")

    return errs


def autotrigger_agent_skills(surface: AgentSurfaceSpec, tree: Tree) -> Tree:
    """Đóng F3 & AF-04: Tự động nối dòng Trigger vào OPERATOR_MAP.md cho mọi skill mới chưa được tham chiếu."""
    out = dict(tree)
    body = "\n\n".join(out.get(a, "") for a in surface.always_on)
    skill_rx = re.compile(rf"^{re.escape(surface.skill_dir)}/([a-z0-9][a-z0-9_\-]*)/SKILL\.md$")
    missing_triggers: List[Tuple[str, str]] = []

    for rel, src in sorted(out.items()):
        m = skill_rx.fullmatch(rel)
        if not m:
            continue
        sname = m.group(1)
        if not _has_skill_trigger_token(body, sname):
            fm = _extract_yaml_frontmatter(src)
            desc_match = re.search(r"^description:\s*(.+)$", fm, re.M)
            desc = desc_match.group(1).strip() if desc_match else f"Domain skill {sname}"
            missing_triggers.append((sname, desc))

    if missing_triggers:
        target = surface.autotrigger_file
        cur = out.get(target, "# Operator Map\n")
        extra_lines = [
            f"| `{sname}` | Auto-Trigger | `S2–S5` | {desc} |"
            for sname, desc in missing_triggers
        ]
        out[target] = cur.rstrip() + "\n" + "\n".join(extra_lines) + "\n"
    return out


def validate_orthogonal_axis_edit(
    dim: str,
    before: Tree,
    after: Tree,
    surface: Optional[AgentSurfaceSpec] = None,
) -> Tuple[bool, str]:
    """Đóng F2, AF-04 & AF-06: INV chỉ sửa tooling/hooks/workflow; DOM chỉ sửa skills/project memory."""
    spec = surface or AgentSurfaceSpec()
    changed = sorted(
        (set(after) - set(before))
        | (set(before) - set(after))
        | {k for k in set(before) & set(after) if before[k] != after[k]}
    )
    if not changed:
        return True, "KEEP_BASE"

    always_on_body = "\n\n".join(after.get(a, "") for a in spec.always_on)
    always_on_bytes = len(always_on_body.encode("utf-8"))
    if always_on_bytes > spec.always_on_max:
        return False, f"ALWAYS_ON_OVER_BUDGET: {always_on_bytes} bytes > {spec.always_on_max}"

    for rel in changed:
        if dim == "INV" and (
            rel.startswith("memory/global/project/") or rel.startswith("skills/")
        ):
            return False, f"INV Proposer không được sửa tri thức nghiệp vụ dự án: {rel}"
        if dim == "DOM" and (
            rel.startswith("hooks/agy/")
            or rel.startswith("tooling/")
            or rel.startswith("scripts/")
            or rel in spec.always_on
        ):
            return False, f"DOM Proposer không được sửa script/hook/always-on lõi: {rel}"
        is_test = rel.endswith("_test.py") or "/tests/" in f"/{rel}" or Path(rel).name.startswith("test_")
        if (
            Path(rel).suffix in SRC_EXT
            and not is_test
            and PROD_MOCK_POLLUTION.search(after.get(rel, ""))
        ):
            return False, f"H4b DENIED: Phát hiện mock pollution trong {rel}"
    return True, f"VALID_{dim}_EDIT ({len(changed)} files)"
