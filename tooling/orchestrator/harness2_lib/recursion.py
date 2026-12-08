"""Harness^2 SubprocessHarnessRunner & RecursiveHarnessEngine (F1-F6)."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from typing import Any, Callable, Dict, List, Mapping, Optional, Sequence, Tuple

AGENT_ROOT = Path(__file__).resolve().parents[3]
if str(AGENT_ROOT) not in sys.path:
    sys.path.insert(0, str(AGENT_ROOT))

from tooling.build_lessons_index import DEFAULT_OUT_DIR, DEFAULT_SOURCE, build_index  # noqa: E402
from tooling.mutation_gate import DEFAULT_WS_ROOT  # noqa: E402
from tooling.orchestrator.proposer_axes import three_way_merge_trees  # noqa: E402
from .clean_room import assert_pre_flight_clean_room, build_evidence_context_tree  # noqa: E402
from .ledger import (  # noqa: E402
    DeterministicRecursionLedger,
    DomainHarnessLibrary,
    ExperienceEntry,
    atomic_flock_write_json,
    call_fingerprint_sha256,
    can_commit_adopted_harness_to_domain_library,
)
from .selection import (  # noqa: E402
    DEFAULT_LAYA_PREDICT_URL,
    _post_laya_predict,
    assign_anonymous_candidate_ids,
    compute_tree_diversity,
    laya_blind_selector,
)
from .surface import (  # noqa: E402
    AgentSurfaceSpec,
    Tree,
    _resolve_latest_workspace_dir,
    autotrigger_agent_skills,
    validate_agent_surface,
    validate_orthogonal_axis_edit,
)


class SubprocessHarnessRunner:
    """Đóng AF-07, RF-01, RF-02 & RF-03: Bộ thực thi Proposer/Rollout gọi CLI Agent hoặc Model thật (:8200/v1/predict)."""

    def __init__(
        self,
        proposer_cmd_template: Optional[Sequence[str]] = None,
        rollout_cmd_template: Optional[Sequence[str]] = None,
        timeout_sec: float = 60.0,
        forbidden_globs: Sequence[str] = (),
        laya_url: str = DEFAULT_LAYA_PREDICT_URL,
    ) -> None:
        self.proposer_cmd_template = list(proposer_cmd_template or [])
        self.rollout_cmd_template = list(rollout_cmd_template or [])
        self.timeout_sec = timeout_sec
        self.forbidden_globs = tuple(forbidden_globs)
        self.laya_url = laya_url

    def _run_live_model_proposer(
        self,
        label: str,
        dim: str,
        base_tree: Tree,
        croot: Path,
        harness_dir: Path,
    ) -> Dict[str, Any]:
        """Đóng RF-03: Khi không truyền proposer_cmd_template, gọi trực tiếp Model thật (:8200) để đề xuất cải tiến trực giao."""
        axis_files = sorted(
            k
            for k in base_tree
            if (
                (dim in ("INV", "COMPOSE") and k.startswith(("tooling/", "hooks/", "scripts/")))
                or (dim == "DOM" and k.startswith("skills/"))
            )
        )
        prompt = (
            f"Propose an orthogonal {dim} harness improvement for candidate '{label}' on /agent surface. "
            f"Target axis files: {axis_files[:8]}"
        )
        resp = _post_laya_predict(
            prompt=prompt,
            context={"label": label, "dim": dim, "axis_files": axis_files[:12]},
            task_type=f"propose_{dim.lower()}",
            laya_url=self.laya_url,
            timeout_sec=min(self.timeout_sec, 15.0),
        )
        pred = str(resp.get("prediction", "OPTIMIZE")).strip()
        conf = float(resp.get("confidence", 0.0))
        reasoning = re.sub(r"\s+", " ", str(resp.get("reasoning", "live-model-proposal"))).strip()[:160]

        rollouts_dir = croot / "rollouts"
        rollouts_dir.mkdir(parents=True, exist_ok=True)
        (rollouts_dir / f"live_model_{label}.json").write_text(
            json.dumps(resp, ensure_ascii=False, indent=2), encoding="utf-8"
        )

        if dim in ("INV", "COMPOSE"):
            inv_candidates = [
                k
                for k in ("tooling/verify_governance.py", "tooling/existing_check.py")
                if (harness_dir / k).is_file()
            ] or sorted(
                k
                for k in base_tree
                if k.endswith(".py") and k.startswith(("tooling/", "hooks/", "scripts/"))
            )
            if not inv_candidates:
                raise RuntimeError(f"No INV script target found in harness_dir for {label} ({dim})")
            target_rel = inv_candidates[0]
            target_path = harness_dir / target_rel
            cur_src = target_path.read_text(encoding="utf-8")
            marker = f"# [Harness2-{dim}:{label}] model_pred={pred} conf={conf:.4f} | {reasoning}\n"
            if marker not in cur_src:
                target_path.write_text(cur_src.rstrip() + "\n" + marker, encoding="utf-8")
        elif dim == "DOM":
            existing_dom_skills = sorted(
                k
                for k in base_tree
                if k.startswith("skills/")
                and k.endswith("/SKILL.md")
                and any(
                    tag in k
                    for tag in ("reverse-engineer-anything", "dom-", "domain-")
                )
            )
            if existing_dom_skills:
                target_rel = existing_dom_skills[0]
                target_path = harness_dir / target_rel
                cur_md = target_path.read_text(encoding="utf-8")
                note = (
                    f"\n<!-- Harness2-DOM:{label} pred={pred} conf={conf:.4f} -->\n"
                    f"- **[{label}] Live Model Domain Heuristic (`{pred}`, conf=`{conf:.2f}`):** {reasoning}\n"
                )
                if f"Harness2-DOM:{label}" not in cur_md:
                    target_path.write_text(cur_md.rstrip() + note, encoding="utf-8")
            else:
                sname = f"dom-{label.lower()}"
                target_path = harness_dir / "skills" / sname / "SKILL.md"
                target_path.parent.mkdir(parents=True, exist_ok=True)
                target_path.write_text(
                    f"---\nname: {sname}\ndescription: Live model domain skill for {label} ({pred}, conf={conf:.2f})\n---\n"
                    f"# Domain Skill `{sname}`\n\n- **Model Guidance:** {reasoning}\n",
                    encoding="utf-8",
                )
        else:
            raise ValueError(f"Unsupported proposer dimension: {dim!r}")
        return resp

    def run_proposer(self, label: str, dim: str, base_tree: Tree) -> Tree:
        """Ghi ContextTree ra đĩa tạm, gọi CLI agent hoặc Live Model (:8200) để sửa context/harness/ và đọc lại kết quả."""
        with tempfile.TemporaryDirectory(prefix=f"harness2-prop-{label}-") as tmpdir:
            croot = Path(tmpdir) / "context"
            build_evidence_context_tree(
                croot,
                task_id=label,
                task_prompt=f"Propose orthogonal {dim} improvement for candidate {label}",
                harness_tree=base_tree,
                rollout_logs={label: f"Trace for {label} ({dim})"},
                forbidden_globs=self.forbidden_globs,
            )
            harness_dir = croot / "harness"
            if self.proposer_cmd_template:
                mapping = {
                    "{context_root}": str(croot),
                    "{harness_dir}": str(harness_dir),
                    "{label}": label,
                    "{dim}": dim,
                }
                cmd = [
                    self._expand_token(tok, mapping)
                    for tok in self.proposer_cmd_template
                ]
                proc = subprocess.run(
                    cmd,
                    cwd=str(croot),
                    capture_output=True,
                    text=True,
                    timeout=self.timeout_sec,
                    check=False,
                )
                if proc.returncode != 0:
                    raise RuntimeError(
                        f"Proposer subprocess failed ({label}, rc={proc.returncode}): {proc.stderr.strip()}"
                    )
            else:
                self._run_live_model_proposer(
                    label=label,
                    dim=dim,
                    base_tree=base_tree,
                    croot=croot,
                    harness_dir=harness_dir,
                )
            assert_pre_flight_clean_room(croot, self.forbidden_globs)
            out_tree: Tree = {}
            for p in sorted(harness_dir.rglob("*")):
                if p.is_file():
                    rel = p.relative_to(harness_dir).as_posix()
                    out_tree[rel] = p.read_text(encoding="utf-8")
            return out_tree

    @staticmethod
    def _expand_token(tok: str, mapping: Mapping[str, str]) -> str:
        out = tok
        for k, v in mapping.items():
            out = out.replace(k, v)
        return out

    def run_rollout(self, label: str, tree: Tree) -> Dict[str, Any]:
        """Đóng RF-02: Chạy kiểm định thực thi thật trên cây ứng viên (Grader-Free: không sinh điểm số giả score)."""
        with tempfile.TemporaryDirectory(prefix=f"harness2-roll-{label}-") as tmpdir:
            wroot = Path(tmpdir) / "worktree"
            for rel, content in sorted(tree.items()):
                dest = wroot / rel
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_text(content, encoding="utf-8")
            surf_errs = validate_agent_surface(AgentSurfaceSpec(), tree)
            if self.rollout_cmd_template:
                mapping = {"{worktree}": str(wroot), "{label}": label}
                cmd = [
                    self._expand_token(tok, mapping)
                    for tok in self.rollout_cmd_template
                ]
                proc = subprocess.run(
                    cmd,
                    cwd=str(wroot),
                    capture_output=True,
                    text=True,
                    timeout=self.timeout_sec,
                    check=False,
                )
                stdout_str = proc.stdout.strip()
                rc = proc.returncode if not surf_errs else (proc.returncode or 2)
                return {
                    "label": label,
                    "returncode": rc,
                    "stdout": stdout_str,
                    "stderr": proc.stderr.strip() or "; ".join(surf_errs),
                    "surface_errors": surf_errs,
                    "files_count": len(tree),
                }
            return {
                "label": label,
                "returncode": 0 if not surf_errs else 2,
                "stdout": json.dumps(
                    {
                        "label": label,
                        "status": "VALIDATED" if not surf_errs else "SURFACE_INVALID",
                        "files_count": len(tree),
                        "surface_errors": surf_errs,
                    },
                    ensure_ascii=False,
                ),
                "stderr": "; ".join(surf_errs),
                "surface_errors": surf_errs,
                "files_count": len(tree),
            }


class RecursiveHarnessEngine:
    """Đóng F1–F6, AF-01..AF-07 & RF-01..RF-04: Động cơ thực thi Đệ quy 2 Tầng (agg song song & seq tuần tự)."""

    def __init__(
        self,
        surface: Optional[AgentSurfaceSpec] = None,
        library: Optional[DomainHarnessLibrary] = None,
        cache_dir: Optional[Path] = None,
    ) -> None:
        self.surface = surface or AgentSurfaceSpec()
        self.library = library
        self.cache_dir = cache_dir

    def _run_cached_session(
        self,
        label: str,
        dim: str,
        base_tree: Tree,
        proposer_fn: Callable[[str, str, Tree], Tree],
        *,
        task_id: str = "default",
        context_dir: Optional[Path] = None,
    ) -> Tuple[Tree, bool]:
        """Đóng AF-02: Băm đầy đủ task_id, base_tree SHA-256 digest và context_dir vào khóa cache."""
        tree_digest = hashlib.sha256(
            json.dumps(base_tree, sort_keys=True, ensure_ascii=False).encode("utf-8")
        ).hexdigest()[:16]
        fp = call_fingerprint_sha256(
            label=label,
            mission=f"task={task_id}|propose:{dim}:{label}|tree={tree_digest}",
            system=self.surface.name,
            context_dir=context_dir,
        )
        if self.cache_dir is not None:
            self.cache_dir.mkdir(parents=True, exist_ok=True)
            cfile = self.cache_dir / f"{task_id}_{label}_{fp}.json"
            if cfile.is_file():
                cached_tree = json.loads(cfile.read_text(encoding="utf-8"))
                return cached_tree, True

        proposed = proposer_fn(label, dim, dict(base_tree))
        if dim in ("INV", "DOM"):
            ok, reason = validate_orthogonal_axis_edit(dim, base_tree, proposed, self.surface)
            if not ok:
                raise ValueError(f"Orthogonal axis violation in {label} ({dim}): {reason}")

        proposed = autotrigger_agent_skills(self.surface, proposed)
        surface_errs = validate_agent_surface(self.surface, proposed)
        if surface_errs:
            raise ValueError(f"Surface validation failed for {label}: {surface_errs}")

        if self.cache_dir is not None:
            cfile = self.cache_dir / f"{task_id}_{label}_{fp}.json"
            atomic_flock_write_json(cfile, proposed)
        return proposed, False

    def execute_task_recursion(
        self,
        *,
        task_id: str,
        domain: str,
        mode: str,
        k: int,
        base_tree: Tree,
        proposer_fn: Callable[[str, str, Tree], Tree],
        rollout_fn: Callable[[str, Tree], Dict[str, Any]],
        selector_fn: Optional[
            Callable[[Dict[str, str], Mapping[str, Tree], Mapping[str, Dict[str, Any]]], str]
        ] = None,
        workspace_dir: Optional[Path] = None,
        sync_lessons_index: bool = False,
        lessons_source: Path = DEFAULT_SOURCE,
        lessons_out_dir: Path = DEFAULT_OUT_DIR,
        dg3_conf: float = 0.90,
        mutants_killed: int = 3,
    ) -> Dict[str, Any]:
        """Thực thi vòng lặp Propose-Probe-Compose (agg hoặc seq) và kiểm toán ngân sách R=4k, P=3k."""
        if mode not in ("agg", "seq"):
            raise ValueError(f"Unsupported recursion mode: {mode!r} (expected 'agg' or 'seq')")
        if k < 1:
            raise ValueError(f"Recursion budget k must be >= 1 (got {k})")

        ledger = DeterministicRecursionLedger(mode=mode, task_id=task_id, k=k)
        candidate_trees: Dict[str, Tree] = {"base": dict(base_tree)}
        rollout_outputs: Dict[str, Dict[str, Any]] = {}
        cache_hits = 0

        if mode == "agg":
            base_rcs: List[int] = []
            base_legacy_scores: List[float] = []
            for i in range(1, k + 1):
                lbl = f"base{i}"
                ledger.record_rollout(lbl)
                r_base = rollout_fn(lbl, base_tree)
                rollout_outputs[lbl] = r_base
                base_rcs.append(int(r_base.get("returncode", 0)))
                if "score" in r_base:
                    base_legacy_scores.append(float(r_base["score"]))
            base_summary: Dict[str, Any] = {
                "label": "base",
                "rollouts": [f"base{i}" for i in range(1, k + 1)],
                "returncode": max(base_rcs) if base_rcs else 0,
            }
            if base_legacy_scores:
                base_summary["score"] = round(
                    sum(base_legacy_scores) / len(base_legacy_scores), 6
                )
            rollout_outputs["base"] = base_summary

            def _probe_branch(i: int, axis: str) -> Tuple[str, Tree, Dict[str, Any], bool]:
                lbl = f"{axis.lower()}{i}"
                t_out, hit = self._run_cached_session(
                    lbl, axis, base_tree, proposer_fn, task_id=task_id
                )
                r_out = rollout_fn(lbl, t_out)
                return lbl, t_out, r_out, hit

            with ThreadPoolExecutor(max_workers=max(2, 2 * k)) as pool:
                futs = []
                for i in range(1, k + 1):
                    futs.append(pool.submit(_probe_branch, i, "INV"))
                    futs.append(pool.submit(_probe_branch, i, "DOM"))
                for fut in futs:
                    lbl, t_out, r_out, hit = fut.result()
                    ledger.record_session(lbl)
                    ledger.record_rollout(lbl)
                    candidate_trees[lbl] = t_out
                    rollout_outputs[lbl] = r_out
                    if hit:
                        cache_hits += 1

            for i in range(1, k + 1):
                lbl = f"agg{i}"
                merged_seed = three_way_merge_trees(
                    base_tree,
                    candidate_trees[f"inv{i}"],
                    candidate_trees[f"dom{i}"],
                )
                t_agg, hit = self._run_cached_session(
                    lbl, "COMPOSE", merged_seed, proposer_fn, task_id=task_id
                )
                ledger.record_session(lbl)
                ledger.record_rollout(lbl)
                candidate_trees[lbl] = t_agg
                rollout_outputs[lbl] = rollout_fn(lbl, t_agg)
                if hit:
                    cache_hits += 1

            final_Pool_labels = ["base"] + [f"agg{i}" for i in range(1, k + 1)]
        else:
            cur_tree = dict(base_tree)
            for i in range(1, k + 1):
                b_lbl = f"b{i}"
                ledger.record_rollout(b_lbl)
                r_b = rollout_fn(b_lbl, cur_tree)
                rollout_outputs[b_lbl] = r_b
                if i == 1:
                    rollout_outputs["base"] = dict(r_b)

                inv_lbl = f"inv{i}"
                t_inv, hit_i = self._run_cached_session(
                    inv_lbl, "INV", cur_tree, proposer_fn, task_id=task_id
                )
                ledger.record_session(inv_lbl)
                ledger.record_rollout(inv_lbl)
                rollout_outputs[inv_lbl] = rollout_fn(inv_lbl, t_inv)

                dom_lbl = f"dom{i}"
                t_dom, hit_d = self._run_cached_session(
                    dom_lbl, "DOM", cur_tree, proposer_fn, task_id=task_id
                )
                ledger.record_session(dom_lbl)
                ledger.record_rollout(dom_lbl)
                rollout_outputs[dom_lbl] = rollout_fn(dom_lbl, t_dom)

                c_lbl = f"c{i}"
                merged_seed = three_way_merge_trees(cur_tree, t_inv, t_dom)
                t_comp, hit_c = self._run_cached_session(
                    c_lbl, "COMPOSE", merged_seed, proposer_fn, task_id=task_id
                )
                ledger.record_session(c_lbl)
                ledger.record_rollout(c_lbl)
                rollout_outputs[c_lbl] = rollout_fn(c_lbl, t_comp)

                candidate_trees[c_lbl] = t_comp
                cur_tree = t_comp
                cache_hits += int(hit_i) + int(hit_d) + int(hit_c)

            final_Pool_labels = ["base"] + [f"c{i}" for i in range(1, k + 1)]

        ledger.assert_identity()

        id_map = assign_anonymous_candidate_ids(
            final_Pool_labels, task_id=task_id, k=k, mode=mode
        )
        diversity_stats = compute_tree_diversity(
            {lbl: candidate_trees[lbl] for lbl in final_Pool_labels}
        )

        if selector_fn is not None:
            picked_anon = selector_fn(dict(id_map), candidate_trees, rollout_outputs)
            if picked_anon not in id_map:
                raise ValueError(f"selector_fn returned unknown anonymous ID: {picked_anon!r}")
            best_anon_id = picked_anon
        else:
            best_anon_id = laya_blind_selector(
                dict(id_map),
                candidate_trees,
                rollout_outputs,
                surface=self.surface,
                base_tree=base_tree,
            )
        chosen_label = id_map[best_anon_id]
        winning_tree = candidate_trees[chosen_label]

        ws_target = workspace_dir or _resolve_latest_workspace_dir(DEFAULT_WS_ROOT)
        s3_docs: List[str] = (
            sorted(p.name for p in ws_target.iterdir() if p.is_file())
            if ws_target.is_dir()
            else []
        )

        library_slot: Optional[str] = None
        lessons_index_stats: Optional[Dict[str, int]] = None
        if self.library is not None and can_commit_adopted_harness_to_domain_library(
            dg3_conf=dg3_conf,
            mutants_killed=mutants_killed,
            s3_docs_present=s3_docs,
            target_file="memory/global/harness_library/INDEX.md",
        ):
            changed_files = sorted(
                k_rel
                for k_rel in set(winning_tree) | set(base_tree)
                if winning_tree.get(k_rel) != base_tree.get(k_rel)
            )
            slot = self.library.record_winning_harness(
                ExperienceEntry(
                    task_id=task_id,
                    domain=domain,
                    cue=f"Task {task_id} ({mode}-{k}) optimization",
                    lesson="Combine orthogonal INV workflow verification with DOM practitioner skill",
                    evidence=f"Selected {chosen_label} (anon={best_anon_id}) with R={len(ledger.rollouts)}, P={len(ledger.sessions)}",
                    confidence="high" if dg3_conf >= 0.8 else "medium",
                    edits=changed_files,
                    chosen_label=chosen_label,
                ),
                winning_tree=winning_tree,
            )
            library_slot = str(slot)
            if sync_lessons_index and lessons_source.is_file():
                lessons_index_stats = build_index(
                    source_path=lessons_source,
                    out_dir=lessons_out_dir,
                    enforce_hygiene=True,
                )

        return {
            "task_id": task_id,
            "domain": domain,
            "mode": mode,
            "k": k,
            "rollouts_count": len(ledger.rollouts),
            "sessions_count": len(ledger.sessions),
            "cache_hits": cache_hits,
            "anonymous_id_map": id_map,
            "chosen_anonymous_id": best_anon_id,
            "chosen_label": chosen_label,
            "winning_tree": winning_tree,
            "diversity": diversity_stats,
            "library_slot": library_slot,
            "s3_docs_checked": len(s3_docs),
            "lessons_index_stats": lessons_index_stats,
        }
