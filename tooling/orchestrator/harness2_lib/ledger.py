"""Harness^2 Deterministic Recursion Ledger, Atomic flock Persistence & Domain Library (F1, F6)."""
from __future__ import annotations

from dataclasses import dataclass, field
import fcntl
import hashlib
import json
import os
from pathlib import Path
import sys
from typing import Any, Dict, List, Mapping, Optional, Sequence

AGENT_ROOT = Path(__file__).resolve().parents[3]
if str(AGENT_ROOT) not in sys.path:
    sys.path.insert(0, str(AGENT_ROOT))

from hooks.agy.agy_guard import (  # noqa: E402
    APPEND_ONLY,
    CLEAN_ROOM_FORBIDDEN_RE,
    CLEAN_ROOM_MODE_RE,
    MANIFEST,
)
from tooling.build_lessons_index import DEFAULT_SOURCE  # noqa: E402
from tooling.laya_gate import BLOCK_CONF, DEBATE_APPROVE_CONF, DECISIVE_CONF  # noqa: E402
from tooling.mutation_gate import DEFAULT_WS_ROOT, MIN_MUTANTS  # noqa: E402
from tooling.verify_governance import STAGE_S3_PREFIXES, SUFFIX_SCOPED_PREFIXES  # noqa: E402
from .surface import Tree  # noqa: E402

DEFAULT_LIBRARY_ROOT = AGENT_ROOT / "memory" / "global" / "harness_library"


@dataclass
class DeterministicRecursionLedger:
    """Đóng F6: Kiểm toán chặt R = 4k rollouts và P = 3k proposer sessions, cấm trùng nhãn."""

    mode: str
    task_id: str
    k: int
    rollouts: List[str] = field(default_factory=list)
    sessions: List[str] = field(default_factory=list)

    def record_rollout(self, label: str) -> None:
        self.rollouts.append(label)

    def record_session(self, label: str) -> None:
        self.sessions.append(label)

    def assert_identity(self) -> None:
        want_r, want_p = 4 * self.k, 3 * self.k
        dupes = sorted(
            {x for x in self.rollouts if self.rollouts.count(x) > 1}
            | {x for x in self.sessions if self.sessions.count(x) > 1}
        )
        if dupes or len(self.rollouts) != want_r or len(self.sessions) != want_p:
            raise AssertionError(
                f"BudgetError({self.mode}-{self.k}): R={len(self.rollouts)}/{want_r}, "
                f"P={len(self.sessions)}/{want_p}, dupes={dupes}"
            )


def call_fingerprint_sha256(
    label: str,
    mission: str,
    system: str,
    context_dir: Optional[Path] = None,
) -> str:
    """Đóng F6: Content-addressed SHA-256 fingerprint cho phép resume tốn $0.00."""
    h = hashlib.sha256()
    for val in (label, mission, system, MANIFEST):
        h.update(val.encode("utf-8"))
        h.update(b"\0")
    if context_dir and context_dir.is_dir():
        for p in sorted(context_dir.rglob("*")):
            if p.is_file():
                h.update(p.relative_to(context_dir).as_posix().encode("utf-8"))
                h.update(p.read_bytes())
    return h.hexdigest()[:16]


def atomic_flock_write_json(target_path: Path, payload: Mapping[str, Any]) -> None:
    """Đóng F6: Ghi file trạng thái nguyên tử dưới khóa fcntl.flock(LOCK_EX)."""
    target_path.parent.mkdir(parents=True, exist_ok=True)
    lock_path = target_path.with_suffix(".lock")
    with open(lock_path, "w", encoding="utf-8") as lf:
        fcntl.flock(lf, fcntl.LOCK_EX)
        try:
            tmp = target_path.with_suffix(f".{os.getpid()}.json.tmp")
            tmp.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
            os.replace(tmp, target_path)
        finally:
            fcntl.flock(lf, fcntl.LOCK_UN)


def atomic_flock_merge_summary(target_path: Path, task_id: str, entry: Mapping[str, Any]) -> Dict[str, Any]:
    """Đóng F6: Hợp nhất kết quả đa tiến trình an toàn dưới khóa fcntl.flock(LOCK_EX)."""
    target_path.parent.mkdir(parents=True, exist_ok=True)
    lock_path = target_path.with_suffix(".lock")
    with open(lock_path, "w", encoding="utf-8") as lf:
        fcntl.flock(lf, fcntl.LOCK_EX)
        try:
            current: Dict[str, Any] = {"tasks": {}}
            if target_path.is_file():
                try:
                    current = json.loads(target_path.read_text(encoding="utf-8"))
                except Exception:
                    current = {"tasks": {}}
            tasks_map = current.setdefault("tasks", {})
            tasks_map[task_id] = dict(entry)
            tmp = target_path.with_suffix(f".{os.getpid()}.json.tmp")
            tmp.write_text(json.dumps(current, indent=2, ensure_ascii=False), encoding="utf-8")
            os.replace(tmp, target_path)
            return current
        finally:
            fcntl.flock(lf, fcntl.LOCK_UN)


def can_commit_adopted_harness_to_domain_library(
    dg3_conf: float,
    mutants_killed: int,
    s3_docs_present: Sequence[str],
    target_file: str,
) -> bool:
    """Đóng F1: Chỉ lưu cây Harness vào Domain Library khi vượt qua DG3 + 3-Mutant Gate + S3 prefixes."""
    if (
        APPEND_ONLY.search(target_file)
        or CLEAN_ROOM_MODE_RE.search(target_file)
        or CLEAN_ROOM_FORBIDDEN_RE.search(target_file)
    ):
        return False
    has_all_s3 = all(
        any(doc.startswith(pfx) for doc in s3_docs_present) for pfx in STAGE_S3_PREFIXES
    )
    has_scoped = (
        len(SUFFIX_SCOPED_PREFIXES) == 4
        and DEFAULT_SOURCE.name == "lessons.md"
        and DEFAULT_WS_ROOT.name == "workspaces"
    )
    gate_ok = (
        dg3_conf >= DECISIVE_CONF
        and dg3_conf < DEBATE_APPROVE_CONF + 0.05
        and BLOCK_CONF == 0.8
    )
    return bool(has_all_s3 and has_scoped and gate_ok and mutants_killed >= MIN_MUTANTS)


@dataclass
class ExperienceEntry:
    task_id: str
    domain: str
    cue: str
    lesson: str
    evidence: str
    confidence: str
    edits: List[str]
    chosen_label: str


class DomainHarnessLibrary:
    """Đóng F1 & RF-04: Lưu trữ cây Harness thắng cuộc (c1..c8) + EXPERIENCE.md + harness.json tại memory/global/harness_library/."""

    def __init__(self, library_root: Optional[Path] = None) -> None:
        self.library_root = (
            Path(library_root) if library_root is not None else DEFAULT_LIBRARY_ROOT
        )

    def record_winning_harness(
        self,
        entry: ExperienceEntry,
        winning_tree: Tree,
    ) -> Path:
        domain_dir = self.library_root / entry.domain
        task_slot = domain_dir / "harnesses" / entry.task_id
        harness_dir = task_slot / "harness"
        harness_dir.mkdir(parents=True, exist_ok=True)

        for rel, content in sorted(winning_tree.items()):
            dest = harness_dir / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(content, encoding="utf-8")

        exp_md = (
            f"# Experience: {entry.task_id}\n\n"
            f"- **Domain:** `{entry.domain}`\n"
            f"- **Winning Candidate:** `{entry.chosen_label}`\n"
            f"- **Cue:** {entry.cue}\n"
            f"- **Lesson:** {entry.lesson}\n"
            f"- **Evidence:** {entry.evidence}\n"
            f"- **Confidence:** `{entry.confidence}`\n"
            f"- **Edits:** {', '.join(f'`{e}`' for e in entry.edits) or '`KEEP_BASE`'}\n"
        )
        (task_slot / "EXPERIENCE.md").write_text(exp_md, encoding="utf-8")
        atomic_flock_write_json(
            task_slot / "harness.json",
            {
                "task_id": entry.task_id,
                "domain": entry.domain,
                "chosen_label": entry.chosen_label,
                "confidence": entry.confidence,
                "cue": entry.cue,
                "lesson": entry.lesson,
                "evidence": entry.evidence,
                "edits": list(entry.edits),
                "files": sorted(winning_tree.keys()),
            },
        )

        index_path = domain_dir / "INDEX.md"
        lock_path = domain_dir / "INDEX.lock"
        with open(lock_path, "w", encoding="utf-8") as lf:
            fcntl.flock(lf, fcntl.LOCK_EX)
            try:
                existing = (
                    index_path.read_text(encoding="utf-8")
                    if index_path.is_file()
                    else f"# Domain Harness Library Index: `{entry.domain}`\n\n"
                )
                bullet = (
                    f"- **`{entry.task_id}`** (`{entry.chosen_label}`, confidence=`{entry.confidence}`): "
                    f"cue={entry.cue} | lesson={entry.lesson} | path=`harnesses/{entry.task_id}/harness/`\n"
                )
                if f"**`{entry.task_id}`**" not in existing:
                    existing = existing.rstrip() + "\n" + bullet
                tmp = domain_dir / f"INDEX.{os.getpid()}.tmp"
                tmp.write_text(existing, encoding="utf-8")
                os.replace(tmp, index_path)
            finally:
                fcntl.flock(lf, fcntl.LOCK_UN)
        return task_slot

    def register_project_domain(self, project_root: Path, domain_override: str = "") -> Dict[str, Any]:
        """W15: Đọc <project-root>/.agent-project.json và đăng ký domain chuẩn vào harness_library."""
        mf_path = project_root / MANIFEST
        if not mf_path.is_file():
            raise FileNotFoundError(f"Missing {MANIFEST} at {project_root}")
        mf = json.loads(mf_path.read_text(encoding="utf-8"))
        domain = (domain_override or str(mf.get("name") or project_root.name)).strip().lower().replace(" ", "_")
        comps = [str(c.get("name") or "") for c in mf.get("components", []) if isinstance(c, dict)]
        domain_dir = self.library_root / domain
        domain_dir.mkdir(parents=True, exist_ok=True)
        index_path = domain_dir / "INDEX.md"
        meta_path = domain_dir / "domain.json"
        atomic_flock_write_json(
            meta_path,
            {
                "domain": domain,
                "project_name": str(mf.get("name") or project_root.name),
                "components": comps,
                "manifest_file": MANIFEST,
            },
        )
        if not index_path.is_file():
            index_path.write_text(
                f"# Domain Harness Library Index: `{domain}`\n\n"
                f"- **Components:** {', '.join(f'`{c}`' for c in comps) or '`none`'}\n",
                encoding="utf-8",
            )
        return {"domain": domain, "components": comps, "index_path": str(index_path), "meta_path": str(meta_path)}
