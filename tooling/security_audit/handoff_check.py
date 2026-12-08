#!/usr/bin/env python3
"""handoff_check.py — 0-LLM-token Handoff Schema validator for /attack_security <-> /review_security.

Commands:
  handoff_check.py validate-attack --findings <findings.json> [--report <attack_report.md>] [--repo <path>]
  handoff_check.py validate-review --findings <findings.json> --remediation <remediation.json> \
                                   [--report <security_review.md>] [--repo <path>] [--allow-sha-drift]

Exit codes:
  0 : PASS
  1 : Validation error(s) found
  3 : Invalid CLI input / unreadable JSON
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence

if __package__:
    from .common import (  # noqa: E402
        ATTACK_SCENARIO_REQUIRED_STR_KEYS,
        BLAST_RADIUS_REQUIRED_KEYS,
        FINDING_ID_RE,
        HEAD_SHA_RE,
        VALID_CATEGORIES,
        VALID_PATCH_FORMATS,
        VALID_SEVERITIES,
        VALID_STATUSES,
        VALID_TRIAGES,
        VALID_VERIFY_TYPES,
        find_secret_leaks,
        find_weaponization_hits,
        load_json_file,
        resolve_git_head_sha,
        strip_markdown_fenced_blocks,
        verify_ref_on_disk,
    )
else:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from common import (  # noqa: E402
        ATTACK_SCENARIO_REQUIRED_STR_KEYS,
        BLAST_RADIUS_REQUIRED_KEYS,
        FINDING_ID_RE,
        HEAD_SHA_RE,
        VALID_CATEGORIES,
        VALID_PATCH_FORMATS,
        VALID_SEVERITIES,
        VALID_STATUSES,
        VALID_TRIAGES,
        VALID_VERIFY_TYPES,
        find_secret_leaks,
        find_weaponization_hits,
        load_json_file,
        resolve_git_head_sha,
        strip_markdown_fenced_blocks,
        verify_ref_on_disk,
    )


def _err(errors: List[Dict[str, str]], code: str, msg: str, finding_id: str = "") -> None:
    entry: Dict[str, str] = {"code": code, "message": msg}
    if finding_id:
        entry["finding_id"] = finding_id
    errors.append(entry)


def _non_empty_str(val: Any) -> bool:
    return isinstance(val, str) and bool(val.strip())


def _collect_strings(obj: Any) -> List[str]:
    out: List[str] = []
    if isinstance(obj, str):
        out.append(obj)
    elif isinstance(obj, list):
        for item in obj:
            out.extend(_collect_strings(item))
    elif isinstance(obj, dict):
        for v in obj.values():
            out.extend(_collect_strings(v))
    return out


def _check_secret_and_weapon(
    errors: List[Dict[str, str]],
    texts: List[str],
    *,
    code_prefix: str,
    finding_id: str,
    check_weaponization: bool,
    context: str,
) -> None:
    joined = "\n".join(t for t in texts if t)
    sec_hits = find_secret_leaks(joined)
    if sec_hits:
        _err(
            errors,
            f"{code_prefix}_SECRET",
            f"Rule #20: phát hiện chuỗi giống secret/PII chưa mask trong {context}: {', '.join(sec_hits)}",
            finding_id,
        )
    if check_weaponization:
        w_hits = find_weaponization_hits(joined)
        if w_hits:
            _err(
                errors,
                f"{code_prefix}_WEAPON",
                f"Hard Guardrail: phát hiện dấu hiệu mã khai thác/payload/tool tấn công trong {context}: {', '.join(w_hits)}",
                finding_id,
            )


def validate_attack(
    data: Any,
    repo_root: Optional[Path] = None,
    report_text: Optional[str] = None,
) -> Dict[str, Any]:
    """Validate findings_<suffix>.json (and optional attack_report_<suffix>.md) against H0-H5."""
    errors: List[Dict[str, str]] = []
    if not isinstance(data, dict):
        _err(errors, "H0", "findings JSON phải là object ở top-level")
        return {"mode": "validate-attack", "finding_count": 0, "errors": errors, "pass": False}

    head_sha = data.get("head_sha")
    if not isinstance(head_sha, str) or not HEAD_SHA_RE.match(head_sha.strip()):
        _err(errors, "H0", f"Thiếu hoặc sai định dạng head_sha (hex 7-40 hoặc 'NO_GIT'): {head_sha!r}")

    findings = data.get("findings")
    if not isinstance(findings, list):
        _err(errors, "H0", "Trường 'findings' bắt buộc là danh sách (có thể rỗng [])")
        return {"mode": "validate-attack", "finding_count": 0, "errors": errors, "pass": False}

    seen_ids: set[str] = set()
    for idx, item in enumerate(findings):
        if not isinstance(item, dict):
            _err(errors, "H1", f"findings[{idx}] phải là object")
            continue
        fid = str(item.get("finding_id") or "")
        if not FINDING_ID_RE.match(fid):
            _err(errors, "H1", f"findings[{idx}] sai định dạng finding_id (^FSEC-\\d{{3,}}$): {fid!r}", fid)
        elif fid in seen_ids:
            _err(errors, "H1", f"Trùng finding_id: {fid}", fid)
        else:
            seen_ids.add(fid)

        sev = item.get("severity")
        cat = item.get("category")
        status = item.get("status")
        if sev not in VALID_SEVERITIES:
            _err(errors, "H2", f"severity không hợp lệ: {sev!r} (chấp nhận {VALID_SEVERITIES})", fid)
        if cat not in VALID_CATEGORIES:
            _err(errors, "H2", f"category không hợp lệ: {cat!r} (chấp nhận {VALID_CATEGORIES})", fid)
        if status not in VALID_STATUSES:
            _err(errors, "H2", f"status không hợp lệ: {status!r} (chấp nhận {VALID_STATUSES})", fid)
        if status == "HYPOTHESIS" and sev == "Critical":
            _err(errors, "H2", "Finding trạng thái HYPOTHESIS không được đặt severity=Critical", fid)

        if not _non_empty_str(item.get("title")):
            _err(errors, "H3", "Thiếu title không rỗng", fid)

        # Evidence + disk REF check (both file:line and file:start-end)
        ev_list = item.get("evidence")
        if not isinstance(ev_list, list) or not ev_list:
            _err(errors, "H3", "Bắt buộc >= 1 mục trong evidence[]", fid)
        else:
            for e_idx, ev in enumerate(ev_list):
                if not isinstance(ev, dict):
                    _err(errors, "H3", f"evidence[{e_idx}] phải là object", fid)
                    continue
                ok, reason = verify_ref_on_disk(str(ev.get("ref") or ""), repo_root)
                if not ok:
                    _err(errors, "H3", f"evidence[{e_idx}]: {reason}", fid)
                # H4 (quoted repo excerpt): Rule #20 secret/PII ONLY, NO weaponization regex!
                _check_secret_and_weapon(
                    errors,
                    [str(ev.get("excerpt") or ""), str(ev.get("symbol") or "")],
                    code_prefix="H4",
                    finding_id=fid,
                    check_weaponization=False,
                    context=f"evidence[{e_idx}].excerpt",
                )

        # Call flow
        cf = item.get("call_flow")
        if not isinstance(cf, list) or not any(_non_empty_str(step) for step in cf):
            _err(errors, "H3", "Bắt buộc >= 1 bước trong call_flow[]", fid)

        # Structured attack_scenario
        scen = item.get("attack_scenario")
        if not isinstance(scen, dict):
            _err(errors, "H3", "Thiếu object 'attack_scenario' có cấu trúc", fid)
        else:
            for sk in ATTACK_SCENARIO_REQUIRED_STR_KEYS:
                if not _non_empty_str(scen.get(sk)):
                    _err(errors, "H3", f"attack_scenario thiếu trường bắt buộc '{sk}'", fid)
            pre = scen.get("preconditions")
            if not isinstance(pre, list) or not any(_non_empty_str(p) for p in pre):
                _err(errors, "H3", "attack_scenario.preconditions bắt buộc >= 1 mục không rỗng", fid)
            steps = scen.get("attack_steps")
            valid_steps = [s for s in (steps or []) if _non_empty_str(s)] if isinstance(steps, list) else []
            if len(valid_steps) < 2:
                _err(errors, "H3", "attack_scenario.attack_steps bắt buộc >= 2 bước luồng nghiệp vụ/kiến trúc", fid)

        # Impact
        imp = item.get("impact")
        if not isinstance(imp, dict) or not _non_empty_str(imp.get("financial")) or not _non_empty_str(imp.get("operational")):
            _err(errors, "H3", "impact bắt buộc có cả 'financial' và 'operational' không rỗng", fid)

        # H4 (agent-authored fields): BOTH Rule #20 AND anti-weaponization
        agent_texts = _collect_strings(
            {
                "title": item.get("title"),
                "call_flow": item.get("call_flow"),
                "attack_scenario": item.get("attack_scenario"),
                "impact": item.get("impact"),
            }
        )
        _check_secret_and_weapon(
            errors,
            agent_texts,
            code_prefix="H4",
            finding_id=fid,
            check_weaponization=True,
            context="agent-generated finding fields",
        )

    if report_text is not None:
        # Full Markdown checked for Rule #20 secrets; prose outside fenced code blocks checked for weaponization
        _check_secret_and_weapon(
            errors,
            [report_text],
            code_prefix="H4",
            finding_id="",
            check_weaponization=False,
            context="attack_report Markdown",
        )
        prose_only = strip_markdown_fenced_blocks(report_text)
        _check_secret_and_weapon(
            errors,
            [prose_only],
            code_prefix="H4",
            finding_id="",
            check_weaponization=True,
            context="attack_report Markdown prose",
        )
        for fid in sorted(seen_ids):
            if fid not in report_text:
                _err(errors, "H5", f"{fid} có trong findings JSON nhưng thiếu trong attack_report Markdown", fid)

    return {
        "mode": "validate-attack",
        "head_sha": head_sha,
        "finding_count": len(findings),
        "errors": errors,
        "pass": not errors,
    }


def validate_review(
    attack_data: Any,
    review_data: Any,
    repo_root: Optional[Path] = None,
    report_text: Optional[str] = None,
    allow_sha_drift: bool = False,
) -> Dict[str, Any]:
    """Validate remediation_<suffix>.json against findings_<suffix>.json (R0-R5)."""
    errors: List[Dict[str, str]] = []
    if not isinstance(attack_data, dict) or not isinstance(attack_data.get("findings"), list):
        _err(errors, "R0", "findings JSON đầu vào không hợp lệ")
        return {"mode": "validate-review", "finding_count": 0, "errors": errors, "pass": False}
    if not isinstance(review_data, dict) or not isinstance(review_data.get("remediations"), list):
        _err(errors, "R0", "remediation JSON phải là object chứa list 'remediations' (có thể rỗng [])")
        return {"mode": "validate-review", "finding_count": 0, "errors": errors, "pass": False}

    # R0: Commit pin verification via head_sha
    attack_sha = str(attack_data.get("head_sha") or "").strip()
    if not HEAD_SHA_RE.match(attack_sha):
        _err(errors, "R0", f"findings JSON thiếu hoặc sai head_sha: {attack_sha!r}")
    elif repo_root is not None and attack_sha.upper() != "NO_GIT" and not allow_sha_drift:
        cur_sha = resolve_git_head_sha(repo_root)
        if cur_sha != "NO_GIT" and not (
            cur_sha.lower().startswith(attack_sha.lower())
            or attack_sha.lower().startswith(cur_sha.lower())
        ):
            _err(
                errors,
                "R0",
                f"Lệch commit head_sha: findings neo tại {attack_sha}, nhưng repo HEAD hiện tại là {cur_sha} (dùng --allow-sha-drift nếu cố ý bỏ qua)",
            )

    attack_ids = {
        str(f.get("finding_id") or "")
        for f in attack_data["findings"]
        if isinstance(f, dict) and FINDING_ID_RE.match(str(f.get("finding_id") or ""))
    }

    remediations = review_data["remediations"]
    seen_rev_ids: set[str] = set()

    for idx, item in enumerate(remediations):
        if not isinstance(item, dict):
            _err(errors, "R1", f"remediations[{idx}] phải là object")
            continue
        fid = str(item.get("finding_id") or "")
        if not FINDING_ID_RE.match(fid):
            _err(errors, "R1", f"remediations[{idx}] sai định dạng finding_id: {fid!r}", fid)
            continue
        if fid in seen_rev_ids:
            _err(errors, "R1", f"Trùng finding_id trong remediation: {fid}", fid)
            continue
        seen_rev_ids.add(fid)

        if fid not in attack_ids:
            _err(
                errors,
                "R1",
                f"Vi phạm bám sát phạm vi: {fid} không tồn tại trong findings JSON đầu vào",
                fid,
            )

        triage = item.get("triage")
        if triage not in VALID_TRIAGES:
            _err(errors, "R2", f"triage không hợp lệ: {triage!r} (chấp nhận {VALID_TRIAGES})", fid)

        # Triage evidence: always validate refs if present; mandatory for False Positive
        tev = item.get("triage_evidence")
        if triage == "False Positive":
            if not isinstance(tev, list) or not tev:
                _err(
                    errors,
                    "R3",
                    "triage='False Positive' bắt buộc >= 1 mục trong triage_evidence[] có REF chứng minh chốt chặn sẵn có",
                    fid,
                )
        if isinstance(tev, list):
            for t_idx, te in enumerate(tev):
                if not isinstance(te, dict):
                    _err(errors, "R3", f"triage_evidence[{t_idx}] phải là object", fid)
                    continue
                ok, reason = verify_ref_on_disk(str(te.get("ref") or ""), repo_root)
                if not ok:
                    _err(errors, "R3", f"triage_evidence[{t_idx}]: {reason}", fid)
                if triage == "False Positive" and not _non_empty_str(te.get("note")):
                    _err(errors, "R3", f"triage_evidence[{t_idx}] thiếu giải thích 'note' cho False Positive", fid)
                _check_secret_and_weapon(
                    errors,
                    [str(te.get("note") or "")],
                    code_prefix="R5",
                    finding_id=fid,
                    check_weaponization=False,
                    context=f"triage_evidence[{t_idx}]",
                )

        if triage == "Confirmed":
            if not _non_empty_str(item.get("fix_layer")):
                _err(errors, "R4", "Confirmed finding thiếu 'fix_layer'", fid)
            if not _non_empty_str(item.get("root_cause_fix")):
                _err(errors, "R4", "Confirmed finding thiếu 'root_cause_fix'", fid)

            mp = item.get("minimal_patch")
            if not isinstance(mp, dict):
                _err(errors, "R4", "Confirmed finding thiếu object 'minimal_patch'", fid)
            else:
                if mp.get("format") not in VALID_PATCH_FORMATS:
                    _err(errors, "R4", f"minimal_patch.format không hợp lệ: {mp.get('format')!r}", fid)
                tfiles = mp.get("target_files")
                if not isinstance(tfiles, list) or not any(_non_empty_str(tf) for tf in tfiles):
                    _err(errors, "R4", "minimal_patch.target_files bắt buộc >= 1 đường dẫn file", fid)
                if not _non_empty_str(mp.get("snippet")):
                    _err(errors, "R4", "minimal_patch.snippet bắt buộc không rỗng", fid)

            # Blast radius: exact 5 required keys
            br = item.get("blast_radius")
            if not isinstance(br, dict):
                _err(errors, "R4", "Confirmed finding thiếu object 'blast_radius'", fid)
            else:
                for bk in BLAST_RADIUS_REQUIRED_KEYS:
                    if bk not in br:
                        _err(errors, "R4", f"blast_radius thiếu key bắt buộc '{bk}' (đủ 5 key)", fid)
                    elif bk == "backward_compatible":
                        if not isinstance(br[bk], bool):
                            _err(errors, "R4", "blast_radius.backward_compatible phải là boolean (true/false)", fid)
                    elif not _non_empty_str(br[bk]):
                        _err(errors, "R4", f"blast_radius.{bk} không được rỗng", fid)

            # Verification Gate
            vg = item.get("verification_gate")
            if not isinstance(vg, list) or not vg:
                _err(errors, "R4", "Confirmed finding bắt buộc >= 1 kịch bản trong verification_gate[]", fid)
            else:
                for v_idx, v in enumerate(vg):
                    if not isinstance(v, dict):
                        _err(errors, "R4", f"verification_gate[{v_idx}] phải là object", fid)
                        continue
                    if v.get("type") not in VALID_VERIFY_TYPES:
                        _err(errors, "R4", f"verification_gate[{v_idx}].type phải là unit hoặc integration", fid)
                    if not _non_empty_str(v.get("name")) or not _non_empty_str(v.get("assertion")):
                        _err(errors, "R4", f"verification_gate[{v_idx}] thiếu name hoặc assertion", fid)

        # R5 (agent-authored fields): BOTH Rule #20 AND anti-weaponization
        agent_texts = _collect_strings(
            {
                "root_cause_fix": item.get("root_cause_fix"),
                "interim_mitigation": item.get("interim_mitigation"),
                "minimal_patch": item.get("minimal_patch"),
                "blast_radius": item.get("blast_radius"),
                "verification_gate": item.get("verification_gate"),
            }
        )
        _check_secret_and_weapon(
            errors,
            agent_texts,
            code_prefix="R5",
            finding_id=fid,
            check_weaponization=True,
            context="agent-generated remediation fields",
        )

    missing_ids = sorted(attack_ids - seen_rev_ids)
    for mid in missing_ids:
        _err(errors, "R1", f"Thiếu phương án xử lý/triage cho {mid} từ findings JSON đầu vào", mid)

    if report_text is not None:
        _check_secret_and_weapon(
            errors,
            [report_text],
            code_prefix="R5",
            finding_id="",
            check_weaponization=False,
            context="security_review Markdown",
        )
        prose_only = strip_markdown_fenced_blocks(report_text)
        _check_secret_and_weapon(
            errors,
            [prose_only],
            code_prefix="R5",
            finding_id="",
            check_weaponization=True,
            context="security_review Markdown prose",
        )
        for fid in sorted(attack_ids):
            if fid not in report_text:
                _err(errors, "R5", f"{fid} thiếu trong security_review Markdown", fid)

    return {
        "mode": "validate-review",
        "finding_count": len(attack_ids),
        "remediation_count": len(remediations),
        "errors": errors,
        "pass": not errors,
    }


def main(argv: Optional[Sequence[str]] = None) -> int:
    ap = argparse.ArgumentParser(
        description="0-LLM-token Handoff Schema validator for /attack_security <-> /review_security"
    )
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_atk = sub.add_parser("validate-attack", help="Validate findings_<suffix>.json & attack_report_<suffix>.md")
    p_atk.add_argument("--findings", required=True, help="Path to findings_<suffix>.json")
    p_atk.add_argument("--report", help="Optional path to attack_report_<suffix>.md")
    p_atk.add_argument("--repo", help="Optional target repo path for disk REF verification")

    p_rev = sub.add_parser("validate-review", help="Validate remediation_<suffix>.json against findings_<suffix>.json")
    p_rev.add_argument("--findings", required=True, help="Path to findings_<suffix>.json")
    p_rev.add_argument("--remediation", required=True, help="Path to remediation_<suffix>.json")
    p_rev.add_argument("--report", help="Optional path to security_review_<suffix>.md")
    p_rev.add_argument("--repo", help="Optional target repo path for disk REF and head_sha verification")
    p_rev.add_argument(
        "--allow-sha-drift",
        action="store_true",
        help="Allow repo HEAD SHA to differ from findings head_sha",
    )

    args = ap.parse_args(argv)
    repo_root = Path(args.repo) if args.repo else None
    if repo_root is not None and not repo_root.is_dir():
        print(f"ERROR: repo directory not found: {args.repo}", file=sys.stderr)
        return 3

    report_text: Optional[str] = None
    if args.report:
        rp = Path(args.report)
        if not rp.is_file():
            print(f"ERROR: report file not found: {args.report}", file=sys.stderr)
            return 3
        report_text = rp.read_text(encoding="utf-8")

    try:
        attack_data = load_json_file(Path(args.findings))
        if args.cmd == "validate-attack":
            res = validate_attack(attack_data, repo_root=repo_root, report_text=report_text)
        else:
            review_data = load_json_file(Path(args.remediation))
            res = validate_review(
                attack_data,
                review_data,
                repo_root=repo_root,
                report_text=report_text,
                allow_sha_drift=args.allow_sha_drift,
            )
    except (OSError, ValueError) as exc:
        print(f"ERROR: failed to read JSON input: {exc}", file=sys.stderr)
        return 3

    print(json.dumps(res, ensure_ascii=False, indent=2))
    return 0 if res["pass"] else 1


if __name__ == "__main__":
    sys.exit(main())
