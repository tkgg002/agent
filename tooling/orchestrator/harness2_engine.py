#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""harness2_engine.py — Thin CLI & API Facade for 3-Tier Harness² Integration (F1–F6).

Delegates single-responsibility logic to tooling/orchestrator/harness2_lib/:
  - surface.py    : AgentSurfaceSpec, load_agent_surface_tree, validate_agent_surface, CORE_INVARIANT_SYMBOLS,
                    autotrigger_agent_skills, validate_orthogonal_axis_edit
  - clean_room.py : GRADER_VERDICT_MARKERS, EVIDENCE_BOUNDARY_HEADER, assert_pre_flight_clean_room,
                    build_evidence_context_tree
  - selection.py  : assign_anonymous_candidate_ids, compute_tree_diversity, _post_laya_predict, laya_blind_selector
  - ledger.py     : DeterministicRecursionLedger, call_fingerprint_sha256, atomic_flock_*, DomainHarnessLibrary
  - recursion.py  : SubprocessHarnessRunner, RecursiveHarnessEngine
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys
import tempfile
from typing import Optional, Sequence

AGENT_ROOT = Path(__file__).resolve().parents[2]
if str(AGENT_ROOT) not in sys.path:
    sys.path.insert(0, str(AGENT_ROOT))

from tooling.orchestrator.proposer_axes import CONTEXT_HIERARCHY_ORDER, three_way_merge_trees  # noqa: E402,F401
from tooling.orchestrator.harness2_lib.clean_room import (  # noqa: E402,F401
    EVIDENCE_BOUNDARY_HEADER,
    GRADER_VERDICT_MARKERS,
    assert_pre_flight_clean_room,
    build_evidence_context_tree,
)
from tooling.orchestrator.harness2_lib.ledger import (  # noqa: E402,F401
    DEFAULT_LIBRARY_ROOT,
    DeterministicRecursionLedger,
    DomainHarnessLibrary,
    ExperienceEntry,
    atomic_flock_merge_summary,
    atomic_flock_write_json,
    call_fingerprint_sha256,
    can_commit_adopted_harness_to_domain_library,
)
from tooling.orchestrator.harness2_lib.recursion import (  # noqa: E402,F401
    RecursiveHarnessEngine,
    SubprocessHarnessRunner,
)
from tooling.orchestrator.harness2_lib.selection import (  # noqa: E402,F401
    DEFAULT_LAYA_PREDICT_URL,
    _post_laya_predict,
    assign_anonymous_candidate_ids,
    compute_tree_diversity,
    laya_blind_selector,
)
from tooling.orchestrator.harness2_lib.surface import (  # noqa: E402,F401
    CORE_INVARIANT_SYMBOLS,
    _FRONTMATTER_RE,
    AgentSurfaceSpec,
    Tree,
    _extract_yaml_frontmatter,
    _has_skill_trigger_token,
    _resolve_latest_workspace_dir,
    autotrigger_agent_skills,
    load_agent_surface_tree,
    validate_agent_surface,
    validate_orthogonal_axis_edit,
)


def parse_args(argv: Optional[Sequence[str]] = None) -> argparse.Namespace:
    ap = argparse.ArgumentParser(
        description="Harness² Recursive Integration Engine for /agent (F1–F6, AF-01..AF-07 & RF-01..RF-05)"
    )
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_val = sub.add_parser("validate-surface", help="Validate /agent surface & Global Lessons Hygiene")
    p_val.add_argument("--agent-root", default=str(AGENT_ROOT), help="Path to /agent root")
    p_val.add_argument("--always-on-max", type=int, default=24000, help="Max UTF-8 bytes for always-on files")

    p_cr = sub.add_parser("check-clean-room", help="Run pre-flight clean-room leak & verdict check (F4)")
    p_cr.add_argument("--context-root", required=True, help="Directory to scan")
    p_cr.add_argument("--forbidden", default="", help="Comma-separated forbidden globs")

    p_reg = sub.add_parser("register-domain", help="W15: Register a project .agent-project.json into harness_library")
    p_reg.add_argument("--project", required=True, help="Path to target project root containing .agent-project.json")
    p_reg.add_argument("--domain", default="", help="Optional override domain name")
    p_reg.add_argument("--library-root", default=str(DEFAULT_LIBRARY_ROOT), help="Harness library directory")

    p_rec = sub.add_parser(
        "run-recursion",
        help="Execute live recursion trace on disk and persist to Domain Library (RF-01..RF-04)",
    )
    p_rec.add_argument("--task-id", default="live-trace-task", help="Task identifier")
    p_rec.add_argument("--domain", default="agent_governance", help="Target domain name")
    p_rec.add_argument("--mode", choices=["agg", "seq"], default="agg", help="Recursion mode")
    p_rec.add_argument("--k", type=int, default=2, help="Branch/round budget k")
    p_rec.add_argument(
        "--workspace-dir",
        default="",
        help="Workspace directory to verify real S3 docs (auto-resolves latest active workspace if empty)",
    )
    p_rec.add_argument(
        "--library-root",
        default=str(DEFAULT_LIBRARY_ROOT),
        help="Persistent Domain Harness Library directory (default: memory/global/harness_library)",
    )
    p_rec.add_argument("--sync-lessons", action="store_true", help="Sync global lessons INDEX.md")
    p_rec.add_argument("--agent-root", default=str(AGENT_ROOT), help="Harness gốc (base tree) — mặc định /agent thật")
    p_rec.add_argument(
        "--use-live-model",
        action="store_true",
        help="Gọi trực tiếp Model thật tại Laya Engine (:8200/v1/predict) cho Proposer & Grader-Free Blind Selector",
    )
    p_rec.add_argument(
        "--proposer-cmd",
        default="",
        help='JSON list token, hỗ trợ {context_root} {harness_dir} {label} {dim}. Vd: ["claude","-p",...]',
    )
    p_rec.add_argument("--rollout-cmd", default="", help="JSON list token, hỗ trợ {worktree} {label}")

    return ap.parse_args(argv)


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = parse_args(argv)
    if args.cmd == "validate-surface":
        root = Path(args.agent_root).resolve()
        spec = AgentSurfaceSpec(always_on_max=args.always_on_max)
        tree = load_agent_surface_tree(root)
        lessons_file = root / "memory" / "global" / "lessons.md"
        errs = validate_agent_surface(
            spec,
            tree,
            lessons_source=lessons_file if lessons_file.is_file() else None,
        )
        always_on_body = "\n\n".join(tree.get(a, "") for a in spec.always_on)
        report = {
            "status": "VALIDATED" if not errs else "FAILED",
            "agent_root": str(root),
            "files_scanned": len(tree),
            "always_on_chars": sum(len(tree.get(a, "")) for a in spec.always_on),
            "always_on_utf8_bytes": len(always_on_body.encode("utf-8")),
            "always_on_max": spec.always_on_max,
            "errors": errs,
        }
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 0 if not errs else 2

    if args.cmd == "check-clean-room":
        croot = Path(args.context_root).resolve()
        globs = [g.strip() for g in args.forbidden.split(",") if g.strip()]
        try:
            assert_pre_flight_clean_room(croot, globs)
        except ValueError as exc:
            print(json.dumps({"status": "BLOCKED", "error": str(exc)}, ensure_ascii=False, indent=2))
            return 2
        print(json.dumps({"status": "CLEAN", "context_root": str(croot)}, ensure_ascii=False, indent=2))
        return 0

    if args.cmd == "register-domain":
        proj = Path(args.project).resolve()
        lib = DomainHarnessLibrary(Path(args.library_root).resolve())
        try:
            out = lib.register_project_domain(proj, domain_override=args.domain)
        except (FileNotFoundError, ValueError) as exc:
            print(json.dumps({"status": "ERROR", "error": str(exc)}, ensure_ascii=False, indent=2))
            return 2
        print(json.dumps({"status": "REGISTERED", **out}, ensure_ascii=False, indent=2))
        return 0

    if args.cmd == "run-recursion":
        try:
            proposer_cmd = json.loads(args.proposer_cmd) if args.proposer_cmd else []
            rollout_cmd = json.loads(args.rollout_cmd) if args.rollout_cmd else []
        except ValueError as exc:
            print(json.dumps({"status": "INVALID_INPUT", "error": f"--proposer-cmd/--rollout-cmd không phải JSON: {exc}"}, ensure_ascii=False))
            return 2
        has_explicit_cmds = (
            isinstance(proposer_cmd, list)
            and bool(proposer_cmd)
            and isinstance(rollout_cmd, list)
            and bool(rollout_cmd)
        )
        if not (has_explicit_cmds or args.use_live_model):
            print(
                json.dumps(
                    {
                        "status": "INVALID_INPUT",
                        "error": "run-recursion cần --use-live-model (:8200/v1/predict) hoặc cặp --proposer-cmd và --rollout-cmd (JSON list CLI agent thật); "
                        "không còn proposer/scorer giả mặc định (RF-01/G-05).",
                    },
                    ensure_ascii=False,
                )
            )
            return 2
        root = Path(args.agent_root).resolve()
        base_tree = load_agent_surface_tree(root)
        if not base_tree:
            print(json.dumps({"status": "INVALID_INPUT", "error": f"Không đọc được harness tại {root}"}, ensure_ascii=False))
            return 2
        lib_root = Path(args.library_root).resolve()
        lib = DomainHarnessLibrary(lib_root)
        ws_dir = (
            Path(args.workspace_dir).resolve()
            if args.workspace_dir
            else _resolve_latest_workspace_dir(root / "memory" / "workspaces")
        )
        with tempfile.TemporaryDirectory(prefix="harness2-session-cache-") as tmpdir:
            engine = RecursiveHarnessEngine(
                surface=AgentSurfaceSpec(always_on_max=24000),
                library=lib,
                cache_dir=Path(tmpdir) / "cache",
            )
            runner = SubprocessHarnessRunner(
                proposer_cmd_template=[str(t) for t in proposer_cmd] if has_explicit_cmds else None,
                rollout_cmd_template=[str(t) for t in rollout_cmd] if has_explicit_cmds else None,
            )
            res = engine.execute_task_recursion(
                task_id=args.task_id,
                domain=args.domain,
                mode=args.mode,
                k=args.k,
                base_tree=base_tree,
                proposer_fn=runner.run_proposer,
                rollout_fn=runner.run_rollout,
                workspace_dir=ws_dir,
                sync_lessons_index=bool(args.sync_lessons),
            )
            winning = res.pop("winning_tree", {})
            res["winning_files"] = sorted(winning.keys())
            res["library_root"] = str(lib_root)
            print(json.dumps(res, ensure_ascii=False, indent=2))
            return 0

    return 1


if __name__ == "__main__":
    sys.exit(main())
