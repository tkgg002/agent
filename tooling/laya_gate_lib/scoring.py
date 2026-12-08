"""Mode A claim calibration, round trust, gate verdicts, and FLAG resolution."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from .evidence import (
    AGENT_ROOT,
    FALLBACK_STATE_ROOT,
    INLINE_REF_RE,
    find_summary_files,
    now_iso,
    resolve_ref_path,
    write_workspace_json,
)

DECISIVE_CONF = 0.5
BLOCK_CONF = 0.8
DEBATE_APPROVE_CONF = 0.95

CRIT_3WAY = {
    "CORRECT": "The claim is directly and accurately supported by the provided code excerpt and flow.",
    "INCORRECT": "The claim contradicts the provided code excerpt or states something false about it.",
    "UNSUPPORTED": "The provided code excerpt does not contain enough information to verify the claim.",
}

QUESTIONS_MODE_A = {
    "r1": {
        "type": "choice",
        "instructions": (
            "You are a strict code auditor. Compare the claim against the exact code evidence. "
            "Choose CORRECT only if the evidence directly proves the claim, INCORRECT if the "
            "evidence contradicts the claim, or UNSUPPORTED if the evidence is insufficient."
        ),
        "criteria": CRIT_3WAY,
    },
    "r2": {
        "type": "choice",
        "instructions": (
            "Read the feature_objective, function_workflow, and evidence carefully. "
            "Evaluate whether the claim is CORRECT, INCORRECT, or UNSUPPORTED."
        ),
        "criteria": CRIT_3WAY,
    },
    "r3": {
        "type": "choice",
        "instructions": "Answer strictly YES or NO based solely on the code_excerpt.",
        "criteria": {
            "YES": "The claim is true for the code_excerpt shown.",
            "NO": "The claim is false or not shown in the code_excerpt.",
        },
    },
}

OVERREACH_QUESTION: Dict[str, Any] = {
    "claim_overreach": {
        "type": "choice",
        "instructions": (
            "Assess whether the review claim stays strictly within what the quoted code evidence proves "
            "(GROUNDED) or exaggerates severity/impact beyond the quoted evidence (OVERREACH)."
        ),
        "criteria": {
            "GROUNDED": "Claim scope, runtime consequence, and severity are directly proved by the evidence.",
            "OVERREACH": "Claim extrapolates unproved outage, panic, or high severity beyond the evidence.",
        },
    }
}

POS_CHOICE = {"r1": "CORRECT", "r2": "CORRECT", "r3": "YES"}
NEG_CHOICE = {"r1": "INCORRECT", "r2": "INCORRECT", "r3": "NO"}


def build_state_mode_a(rnd: str, c: Dict[str, Any], objective: str) -> Dict[str, Any]:
    if rnd == "r1":
        return {"claim": c["claim"], "evidence": c.get("evidence", ""), "flow": c.get("flow", "")}
    if rnd == "r2":
        return {
            "feature_objective": objective,
            "function_workflow": c.get("flow", ""),
            "flow": c.get("flow", ""),
            "evidence": c.get("evidence", ""),
            "claim": c["claim"],
        }
    return {"code_excerpt": c.get("evidence", ""), "claim": c["claim"]}


def check_controls(
    claims: List[Dict[str, Any]], rows: Optional[List[Dict[str, Any]]] = None
) -> Tuple[bool, List[str], str]:
    f_cnt = sum(1 for c in claims if str(c.get("kind") or c.get("type") or "").startswith("control_false"))
    t_cnt = sum(1 for c in claims if str(c.get("kind") or c.get("type") or "").startswith("control_true"))
    if f_cnt < 2 or t_cnt < 1:
        return False, [], f"Need >=2 control_false (got {f_cnt}) and >=1 control_true (got {t_cnt})"
    if rows is None:
        return True, ["r1", "r2", "r3"], ""
    trusted = [rnd for rnd in ("r1", "r2", "r3") if is_round_trusted(rows, rnd)]
    if not trusted:
        return False, [], "No round passed control calibration"
    return True, trusted, ""


def is_round_trusted(rows: List[Dict[str, Any]], rnd: str) -> bool:
    """A round is trusted iff:
    (a) no control claim is answered with the wrong choice at confidence >= DECISIVE_CONF, AND
    (b) at least one control claim is answered with the expected choice at confidence >= DECISIVE_CONF.
    """
    hit_correct = False
    for r in rows:
        kind = r.get("kind", "")
        if not kind.startswith("control_"):
            continue
        expected = POS_CHOICE[rnd] if kind == "control_true" else NEG_CHOICE[rnd]
        v = r.get(rnd) or {}
        conf = float(v.get("confidence") or 0.0)
        choice = v.get("choice")
        if conf >= DECISIVE_CONF and choice != expected:
            return False
        if conf >= DECISIVE_CONF and choice == expected:
            hit_correct = True
    return hit_correct


def decide_claim(row: Dict[str, Any], trusted_rounds: List[str]) -> str:
    if not row.get("evidence_ok", True):
        return "BLOCK"
    if row.get("basis") == "hypothesis":
        return "HYPOTHESIS"
    if not trusted_rounds:
        return "UNVALIDATED"
    verdicts = [(rnd, row.get(rnd) or {}) for rnd in trusted_rounds]
    if any(v.get("choice") == NEG_CHOICE[rnd] and float(v.get("confidence") or 0.0) >= BLOCK_CONF for rnd, v in verdicts):
        return "BLOCK"
    if any(v.get("choice") == NEG_CHOICE[rnd] and float(v.get("confidence") or 0.0) >= DECISIVE_CONF for rnd, v in verdicts):
        return "FLAG"
    if any(v.get("choice") == POS_CHOICE[rnd] and float(v.get("confidence") or 0.0) >= DECISIVE_CONF for rnd, v in verdicts):
        return "ACCEPT"
    return "FLAG"


def compute_gate(summary: Dict[str, Any]) -> str:
    decisions = [c["decision"] for c in summary.get("claims", [])]
    if "BLOCK" in decisions:
        return "BLOCK"
    if "UNVALIDATED" in decisions:
        return "UNVALIDATED"
    if any(c["decision"] == "FLAG" and not c.get("resolved") for c in summary.get("claims", [])):
        return "NEEDS_RESOLUTION"
    return "PASS"


def resolve_flags(
    args: argparse.Namespace,
    agent_root: Path = AGENT_ROOT,
    fallback_state_root: Path = FALLBACK_STATE_ROOT,
) -> int:
    req_ids = list(dict.fromkeys(x.strip() for x in str(args.id or "").split(",") if x.strip()))
    if not req_ids or any(rid.upper() == "ALL" for rid in req_ids):
        print("INVALID_INPUT: cấm dùng --id ALL; bắt buộc liệt kê tường minh từng claim ID đang FLAG", file=sys.stderr)
        return 3

    ws_root = Path(args.ws_root)
    summaries = find_summary_files(ws_root, args.workspace, args.stage, fallback_state_root=fallback_state_root)
    if not summaries:
        print(f"INVALID_INPUT: không tìm thấy summary cho stage {args.stage} trong {args.workspace}", file=sys.stderr)
        return 3
    latest_path = summaries[-1]
    summary = json.loads(latest_path.read_text(encoding="utf-8"))
    by_id = {c.get("id"): c for c in summary.get("claims", []) if isinstance(c, dict)}
    missing_ids = [rid for rid in req_ids if rid not in by_id]
    if missing_ids:
        print(f"INVALID_INPUT: không tìm thấy claim id={','.join(missing_ids)}", file=sys.stderr)
        return 3
    targets = [by_id[rid] for rid in req_ids]
    if any(tc.get("decision") == "BLOCK" for tc in targets):
        bad_blk = ",".join(tc["id"] for tc in targets if tc.get("decision") == "BLOCK")
        print(f"INVALID_INPUT: claim {bad_blk} đang là BLOCK — không được resolve bằng lời, phải sửa và chạy lại", file=sys.stderr)
        return 2
    non_flag = [tc["id"] for tc in targets if tc.get("decision") != "FLAG"]
    if non_flag:
        print(f"INVALID_INPUT: chỉ được resolve claim đang FLAG (không hợp lệ: {','.join(non_flag)})", file=sys.stderr)
        return 3

    reason_str = str(getattr(args, "reason", None) or getattr(args, "evidence", None) or "").strip()
    refs = list(INLINE_REF_RE.finditer(reason_str))
    if not refs:
        print("INVALID_INPUT: --reason bắt buộc chứa 'REF: <path>:<line>'", file=sys.stderr)
        return 3
    for m in refs:
        ref_path = resolve_ref_path(m.group(1), [Path.cwd(), agent_root, agent_root.parent])
        if not ref_path:
            print(f"INVALID_INPUT: file trong REF không tồn tại: {m.group(1)}", file=sys.stderr)
            return 3

    for tc in targets:
        tc["resolved"] = reason_str
    summary["gate"] = compute_gate(summary)
    write_workspace_json(ws_root, args.workspace, latest_path.name, summary, fallback_state_root=fallback_state_root)

    synced_dg2 = False
    if args.stage == "dg1":
        dg2_cand = latest_path.with_name(latest_path.name.replace("_dg1_", "_dg2_", 1))
        if not dg2_cand.is_file():
            dg2_files = find_summary_files(ws_root, args.workspace, "dg2", fallback_state_root=fallback_state_root)
            dg2_cand = dg2_files[-1] if dg2_files else dg2_cand
        if dg2_cand.is_file():
            dg2_data = json.loads(dg2_cand.read_text(encoding="utf-8"))
            req_set = set(req_ids)
            for c2 in dg2_data.get("claims", []):
                if isinstance(c2, dict) and c2.get("id") in req_set and c2.get("decision") == "FLAG":
                    c2["resolved"] = reason_str
                    synced_dg2 = True
            if synced_dg2:
                dg2_data["gate"] = compute_gate(dg2_data)
                write_workspace_json(ws_root, args.workspace, dg2_cand.name, dg2_data, fallback_state_root=fallback_state_root)

    resolved_label = ",".join(tc["id"] for tc in targets)
    sync_tag = " (DG1+DG2)" if synced_dg2 else ""
    log_line = f"- [{now_iso()}] [Agent:laya_gate] {args.stage.upper()} {resolved_label} FLAG resolved{sync_tag}: {reason_str}\n"
    for root in (ws_root / args.workspace, fallback_state_root / args.workspace):
        try:
            root.mkdir(parents=True, exist_ok=True)
            decs = sorted(root.glob("04_decisions*.md"))
            dec_file = decs[-1] if decs else (root / f"04_decisions_{args.workspace}.md")
            existing = dec_file.read_text(encoding="utf-8") if dec_file.is_file() else "# 04 — Decisions (Append ONLY)\n\n"
            if not existing.endswith("\n"):
                existing += "\n"
            dec_file.write_text(existing + log_line, encoding="utf-8")
            break
        except PermissionError:
            continue
        except OSError:
            break

    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0 if summary["gate"] == "PASS" else 2
