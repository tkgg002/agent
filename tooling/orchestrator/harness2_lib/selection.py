"""Harness^2 Blind Anonymized Selection, Line-Jaccard Diversity & Laya Predict Client (F5)."""
from __future__ import annotations

import hashlib
import json
import os
import random
import re
from typing import Any, Dict, List, Mapping, Optional, Sequence
import urllib.request

from .surface import AgentSurfaceSpec, Tree, validate_agent_surface

DEFAULT_LAYA_PREDICT_URL = os.environ.get(
    "LAYA_PREDICT_URL", "http://127.0.0.1:8200/v1/predict"
)


def assign_anonymous_candidate_ids(
    labels: Sequence[str], *, task_id: str, k: int, mode: str
) -> Dict[str, str]:
    """Đóng F5: Ẩn danh hóa ứng viên thành A, B, C... bằng SHA-1 có seed chống thiên kiến."""
    seed = int(hashlib.sha1(f"{task_id}|{k}|{mode}".encode("utf-8")).hexdigest()[:12], 16)
    ordered = sorted(labels)
    random.Random(seed).shuffle(ordered)
    return {chr(ord("A") + i): lbl for i, lbl in enumerate(ordered)}


def compute_tree_diversity(trees: Mapping[str, Tree]) -> Dict[str, float]:
    """Đóng F5: Tính Pairwise Line-Jaccard để phát hiện suy biến ứng viên (mode collapse)."""
    names = sorted(trees)
    if len(names) < 2:
        return {"n": float(len(names)), "mean_line_jaccard": 1.0}
    line_sets = {
        n: {
            f"{rel}:{ln}"
            for rel, c in trees[n].items()
            for ln in c.splitlines()
            if ln.strip()
        }
        for n in names
    }
    sims: List[float] = []
    for i, a in enumerate(names):
        for b in names[i + 1 :]:
            union = line_sets[a] | line_sets[b]
            sims.append(len(line_sets[a] & line_sets[b]) / len(union) if union else 1.0)
    return {
        "n": float(len(names)),
        "mean_line_jaccard": round(sum(sims) / len(sims), 4),
    }


def _post_laya_predict(
    prompt: str,
    context: Mapping[str, Any],
    *,
    task_type: str = "decision_gate",
    criteria: Optional[Mapping[str, str]] = None,
    laya_url: str = DEFAULT_LAYA_PREDICT_URL,
    timeout_sec: float = 15.0,
) -> Dict[str, Any]:
    """Gọi trực tiếp Model thật tại Laya Engine (:8200/v1/predict) theo đúng schema state+questions."""
    choice_criteria = dict(
        criteria
        or {
            "APPROVE": "The proposed orthogonal harness refinement is valid, minimal, and preserves all surface invariants.",
            "REJECT": "The proposal violates orthogonal boundaries or degrades the harness.",
        }
    )
    payload = json.dumps(
        {
            "state": {
                "task_type": task_type,
                "prompt": prompt,
                "context": dict(context),
            },
            "questions": {
                "verdict": {
                    "type": "choice",
                    "instructions": prompt,
                    "criteria": choice_criteria,
                }
            },
        },
        ensure_ascii=False,
    ).encode("utf-8")
    req = urllib.request.Request(
        laya_url,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            data = json.loads(raw)
            if not isinstance(data, dict):
                raise RuntimeError(f"Unexpected non-dict response from {laya_url}: {raw[:120]}")
            ans = (data.get("result") or {}).get("answers", {}).get("verdict") or {}
            pred = ans.get("choice") or data.get("prediction") or "APPROVE"
            conf = float(ans.get("confidence") or data.get("confidence") or 0.0)
            reasoning = (
                ans.get("reasoning")
                or data.get("reasoning")
                or f"Laya verdict={pred} (conf={conf:.4f}) for {task_type}"
            )
            return {
                "prediction": str(pred),
                "confidence": conf,
                "reasoning": str(reasoning),
                "raw": data,
            }
    except Exception as exc:
        raise RuntimeError(f"Live model call to {laya_url} failed: {exc}") from exc


def laya_blind_selector(
    id_map: Dict[str, str],
    candidate_trees: Mapping[str, Tree],
    rollout_outputs: Mapping[str, Dict[str, Any]],
    *,
    surface: Optional[AgentSurfaceSpec] = None,
    base_tree: Optional[Tree] = None,
    laya_url: str = DEFAULT_LAYA_PREDICT_URL,
) -> str:
    """Đóng RF-02 & F5: Grader-Free Blind Selector chấm mù ứng viên ẩn danh A, B, C... qua Model thật (:8200)."""
    spec = surface or AgentSurfaceSpec()
    base = base_tree if base_tree is not None else candidate_trees.get("base", {})

    base_ro = rollout_outputs.get("base") or {}
    base_legacy_score = base_ro.get("score")

    dossiers: Dict[str, Dict[str, Any]] = {}
    for anon_id in sorted(id_map):
        lbl = id_map[anon_id]
        tree = candidate_trees[lbl]
        ro = rollout_outputs.get(lbl) or {}
        surf_errs = validate_agent_surface(spec, tree)
        changed = sorted(
            k for k in (set(tree) | set(base)) if tree.get(k) != base.get(k)
        )
        rc = int(ro.get("returncode", 0))
        if (
            "returncode" not in ro
            and base_legacy_score is not None
            and "score" in ro
            and float(ro["score"]) < float(base_legacy_score)
        ):
            rc = 1
        has_inv = any(
            k.startswith(("tooling/", "hooks/", "scripts/")) for k in changed
        )
        has_dom = any(k.startswith("skills/") for k in changed)
        dossiers[anon_id] = {
            "anonymous_id": anon_id,
            "returncode": rc,
            "surface_errors_count": len(surf_errs),
            "changed_files_count": len(changed),
            "changed_files": changed[:12],
            "has_orthogonal_inv_edit": has_inv,
            "has_orthogonal_dom_edit": has_dom,
            "stdout_excerpt": str(ro.get("stdout", ro.get("trace", "")))[:240],
            "stderr_excerpt": str(ro.get("stderr", ""))[:160],
        }

    laya_picked: Optional[str] = None
    prompt = (
        "Select the single best anonymous harness candidate (A, B, C...) using ONLY "
        "grader-free execution evidence (returncode==0, surface_errors_count==0, "
        "orthogonal INV+DOM synthesis completeness). Return the chosen anonymous_id.\n"
        + json.dumps(dossiers, ensure_ascii=False, indent=2)
    )
    cand_criteria = {
        aid: (
            f"Candidate {aid}: returncode={dossiers[aid]['returncode']}, "
            f"surface_errors={dossiers[aid]['surface_errors_count']}, "
            f"inv={dossiers[aid]['has_orthogonal_inv_edit']}, "
            f"dom={dossiers[aid]['has_orthogonal_dom_edit']}, "
            f"changed={dossiers[aid]['changed_files_count']}"
        )
        for aid in sorted(dossiers)
    }
    try:
        resp = _post_laya_predict(
            prompt=prompt,
            context={"candidates": dossiers, "mode": "blind_selection"},
            task_type="blind_candidate_selection",
            criteria=cand_criteria,
            laya_url=laya_url,
            timeout_sec=5.0,
        )
        text_out = f"{resp.get('prediction', '')} {resp.get('reasoning', '')}"
        m = re.search(r"\b([A-Z])\b", text_out)
        if m and m.group(1) in dossiers:
            cand = dossiers[m.group(1)]
            if cand["returncode"] == 0 and cand["surface_errors_count"] == 0 and (
                cand["has_orthogonal_inv_edit"] and cand["has_orthogonal_dom_edit"]
            ):
                laya_picked = m.group(1)
    except Exception:
        laya_picked = None

    if laya_picked is not None:
        return laya_picked

    return max(
        sorted(dossiers),
        key=lambda aid: (
            1
            if (
                dossiers[aid]["returncode"] == 0
                and dossiers[aid]["surface_errors_count"] == 0
            )
            else 0,
            1
            if (
                dossiers[aid]["has_orthogonal_inv_edit"]
                and dossiers[aid]["has_orthogonal_dom_edit"]
            )
            else 0,
            dossiers[aid]["changed_files_count"]
            if dossiers[aid]["returncode"] == 0
            else -1,
        ),
    )
