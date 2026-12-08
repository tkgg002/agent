#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""coverage_check.py — 0-token Fail-Closed Coverage Gate, Lossless Reducer & Blind Pass-2 Reconciler.

Ensures 100% of chunks and 100% of Tier 1/2 reviewable files in `chunks_manifest.json`
were actually reviewed (no silent partial review, no stale cached chunk_sha), merges
chunk findings losslessly, enforces 100% Round N-1 parity when `--prev-findings` is
supplied, and cross-checks Pass-1 `FIXED`/`OBSOLETE_SCOPE` against Blind Pass-2
findings (`DISPUTED_BY_BLIND_PASS2`).

Exit: 0 PASS | 2 COVERAGE/PARITY BLOCK | 3 invalid input.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

GENERIC_IDS = {"B-LOG", "B-SEC", "B-DES", "B-CON", "F-SEC", "F-LOG", "FINDING", "ISSUE", "BUG"}
REF_RE = re.compile(r"^(?:REF:\s*)?(.+?):(\d+)(?:-(\d+))?$")


def normalize_ref(ref: str) -> Tuple[str, int]:
    """Parse `path:start[-end]` into (normalized_path, start_line)."""
    s = (ref or "").strip()
    m = REF_RE.match(s)
    if m:
        return (m.group(1).strip().replace("\\", "/"), int(m.group(2)))
    path, _, span = s.partition(":")
    digits = span.split("-")[0].strip() if span else ""
    start = int(digits) if digits.isdigit() else 0
    return (path.strip().replace("\\", "/"), start)


def _same_file_path(a: str, b: str) -> bool:
    if not a or not b:
        return False
    na = a.lstrip("./")
    nb = b.lstrip("./")
    return na == nb or na.endswith("/" + nb) or nb.endswith("/" + na)


def _extract_finding_refs(item: Dict[str, Any]) -> List[str]:
    refs: List[str] = []
    for field in ("ref", "new_ref", "prev_ref"):
        if isinstance(item.get(field), str) and item[field].strip() and item[field].strip() not in refs:
            refs.append(item[field].strip())
    for r in item.get("refs") or []:
        if isinstance(r, str) and r.strip() and r.strip() not in refs:
            refs.append(r.strip())
    return refs


def _extract_finding_id(item: Dict[str, Any]) -> str:
    return str(item.get("id") or item.get("finding_id") or "").strip().upper()


def find_blind_corroborator(
    old_f: Dict[str, Any],
    blind_findings: List[Dict[str, Any]],
    used: Set[int],
) -> Optional[Dict[str, Any]]:
    """Best-match ownership check matching ai-orchestrator's anti-confirmation-bias reconciler."""
    old_id = _extract_finding_id(old_f)
    old_refs = _extract_finding_refs(old_f)
    old_parsed = [normalize_ref(r) for r in old_refs]

    best_idx = -1
    best_score = -1
    for i, bf in enumerate(blind_findings):
        if i in used:
            continue
        b_id = _extract_finding_id(bf)
        b_refs = _extract_finding_refs(bf)
        b_parsed = [normalize_ref(r) for r in b_refs]

        same_file = False
        near_line = False
        for op, ol in old_parsed:
            for bp, bl in b_parsed:
                if _same_file_path(op, bp):
                    same_file = True
                    if ol > 0 and bl > 0 and abs(ol - bl) <= 25:
                        near_line = True
        if not same_file:
            continue

        score = 0
        if old_id and b_id and old_id == b_id and old_id not in GENERIC_IDS:
            score += 4
        if near_line:
            score += 3
        if score >= 3 and score > best_score:
            best_idx, best_score = i, score

    if best_idx >= 0:
        used.add(best_idx)
        return blind_findings[best_idx]
    return None


def _severity_rank(sev: str) -> int:
    return {"S0": 0, "S1": 1, "S2": 2, "S3": 3}.get(str(sev or "").upper(), 4)


def evaluate_coverage_and_reconcile(
    manifest: Dict[str, Any],
    findings_dir: Path,
    pass1_data: Optional[Dict[str, Any]] = None,
    prev_findings_data: Optional[Dict[str, Any]] = None,
) -> Tuple[Dict[str, Any], int]:
    """Verify 100% chunk/file coverage, merge findings losslessly, and reconcile Pass 1 vs Blind Pass 2."""
    missing_chunks: List[str] = []
    covered_files: Set[str] = set()
    merged: List[Dict[str, Any]] = []
    dropped_missing_ref: List[Dict[str, Any]] = []
    seen_keys: Dict[Tuple[str, str], int] = {}

    for ch in manifest.get("chunks", []):
        cid = ch["chunk_id"]
        fp = findings_dir / f"{cid}.json"
        if not fp.is_file():
            missing_chunks.append(cid)
            continue
        try:
            data = json.loads(fp.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            missing_chunks.append(f"{cid}(invalid_json)")
            continue
        if data.get("chunk_sha") != ch.get("chunk_sha"):
            missing_chunks.append(f"{cid}(stale_sha)")
            continue

        ch_reviewed = set(data.get("reviewed_files") or [])
        ch_expected = set(ch.get("files") or [])
        ch_uncovered = sorted(ch_expected - ch_reviewed)
        if ch_uncovered:
            missing_chunks.append(f"{cid}(uncovered:{len(ch_uncovered)})")
        covered_files.update(ch_reviewed)

        for raw_item in data.get("findings") or []:
            if not isinstance(raw_item, dict):
                continue
            item = dict(raw_item)
            refs = _extract_finding_refs(item)
            if not refs:
                item["source_chunk"] = cid
                dropped_missing_ref.append(item)
                continue
            item["ref"] = refs[0]
            item["refs"] = refs
            norm_path, norm_line = normalize_ref(refs[0])
            rc_key = str(item.get("root_cause") or item.get("id") or "").strip().lower()
            dedup_key = (rc_key, f"{norm_path}:{norm_line}")
            if dedup_key in seen_keys:
                existing = merged[seen_keys[dedup_key]]
                if _severity_rank(item.get("severity", "")) < _severity_rank(existing.get("severity", "")):
                    existing["severity"] = item.get("severity")
                for r in refs:
                    if r not in existing["refs"]:
                        existing["refs"].append(r)
                chunks_list = existing.setdefault("source_chunks", [existing.get("source_chunk", cid)])
                if cid not in chunks_list:
                    chunks_list.append(cid)
                continue
            item["source_chunk"] = cid
            item["source_chunks"] = [cid]
            seen_keys[dedup_key] = len(merged)
            merged.append(item)

    merged.sort(key=lambda x: (_severity_rank(x.get("severity", "")), str(x.get("id", "")), str(x.get("ref", ""))))

    expected_files = set(manifest.get("reviewable_files") or [])
    missing_files = sorted(expected_files - covered_files)

    # Round N >= 2: 100% Parity Check + Bidirectional Blind Pass-2 Cross-Check
    parity_missing: List[str] = []
    disputes: List[Dict[str, Any]] = []
    calibrated_by_blind: List[Dict[str, Any]] = []
    rechecked_out: List[Dict[str, Any]] = []

    if pass1_data is not None:
        raw_rechecked = (
            (pass1_data.get("rechecked") if pass1_data.get("rechecked") is not None else pass1_data.get("recheck_results"))
            if isinstance(pass1_data, dict)
            else []
        )
        rechecked_out = [dict(x) for x in (raw_rechecked or []) if isinstance(x, dict)]
        if prev_findings_data is not None:
            prev_list = prev_findings_data.get("findings") if isinstance(prev_findings_data, dict) else prev_findings_data
            rechecked_ids = {_extract_finding_id(x) for x in rechecked_out}
            for pf in prev_list or []:
                pid = _extract_finding_id(pf)
                if pid and pid not in rechecked_ids:
                    parity_missing.append(pid)
                    rechecked_out.append({
                        "id": pf.get("id") or pf.get("finding_id"),
                        "severity": pf.get("severity", "S1"),
                        "ref": pf.get("ref") or pf.get("new_ref") or "",
                        "status": "UNVERIFIED",
                        "reason": "Missing from Pass 1 recheck output (100% parity gate)",
                    })

        used: Set[int] = set()
        for item in rechecked_out:
            status = str(item.get("status") or "").strip().upper()
            prev_sev = str(item.get("severity") or item.get("prev_severity") or "").strip().upper()
            if status in ("FIXED", "OBSOLETE_SCOPE", "RETRACTED_FALSE_POSITIVE"):
                match = find_blind_corroborator(item, merged, used)
                if match is not None:
                    match_sev = str(match.get("severity") or "S1").strip().upper()
                    if status == "RETRACTED_FALSE_POSITIVE" and _severity_rank(match_sev) > 1:
                        item["original_pass1_status"] = status
                        item["status"] = "CALIBRATED_DOWN"
                        item["calibrated_severity"] = match_sev
                        item["blind_pass2_id"] = match.get("id")
                        item["blind_pass2_ref"] = match.get("ref")
                        calibrated_by_blind.append({
                            "old_id": item.get("id") or item.get("finding_id"),
                            "prev_severity": prev_sev,
                            "calibrated_severity": match_sev,
                            "blind_pass2_id": match.get("id"),
                            "blind_pass2_ref": match.get("ref"),
                        })
                    else:
                        item["original_pass1_status"] = status
                        item["status"] = "DISPUTED_BY_BLIND_PASS2"
                        item["blind_pass2_id"] = match.get("id")
                        item["blind_pass2_ref"] = match.get("ref")
                        disputes.append({
                            "old_id": item.get("id") or item.get("finding_id"),
                            "original_pass1_status": status,
                            "blind_pass2_id": match.get("id"),
                            "blind_pass2_ref": match.get("ref"),
                        })
            elif status in ("STILL_OPEN", "PARTIALLY_FIXED") and prev_sev == "S1":
                match = find_blind_corroborator(item, merged, used)
                if match is not None:
                    match_sev = str(match.get("severity") or "").strip().upper()
                    if _severity_rank(match_sev) > _severity_rank(prev_sev):
                        item["calibrated_severity"] = match_sev
                        item["blind_pass2_id"] = match.get("id")
                        item["blind_pass2_ref"] = match.get("ref")
                        calibrated_by_blind.append({
                            "old_id": item.get("id") or item.get("finding_id"),
                            "prev_severity": prev_sev,
                            "calibrated_severity": match_sev,
                            "blind_pass2_id": match.get("id"),
                            "blind_pass2_ref": match.get("ref"),
                        })

    severity_counts = {"S0": 0, "S1": 0, "S2": 0, "S3": 0}
    for f in merged:
        sev = str(f.get("severity") or "").upper()
        if sev in severity_counts:
            severity_counts[sev] += 1

    blocked = bool(missing_chunks or missing_files or parity_missing)
    skipped_tests_count = len(manifest.get("skipped_tests") or [])
    payload = {
        "head_sha": manifest.get("head_sha", ""),
        "coverage_status": "FULL" if not (missing_chunks or missing_files) else "INCOMPLETE",
        "parity_status": "FULL" if not parity_missing else "INCOMPLETE",
        "chunks_expected": len(manifest.get("chunks", [])),
        "chunks_missing": missing_chunks,
        "files_expected": len(expected_files),
        "files_covered": len(expected_files & covered_files),
        "files_missing": missing_files,
        "skipped_tests_count": skipped_tests_count,
        "parity_missing_ids": parity_missing,
        "dropped_missing_ref_count": len(dropped_missing_ref),
        "severity_counts": severity_counts,
        "findings_count": len(merged),
        "disputed_by_blind_pass2": disputes,
        "calibrated_by_blind_pass2": calibrated_by_blind,
        "rechecked": rechecked_out,
        "findings": merged,
    }
    return payload, (2 if blocked else 0)


def main(argv: Optional[List[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="0-token Fail-Closed Coverage Gate & Blind Pass-2 Reconciler")
    ap.add_argument("--manifest", required=True, help="Path to chunks_manifest.json")
    ap.add_argument("--findings-dir", required=True, help="Directory containing chunk_XX.json outputs")
    ap.add_argument("--pass1-recheck", default="", help="Optional Pass 1 recheck JSON (Round N>=2)")
    ap.add_argument("--prev-findings", default="", help="Optional Round N-1 findings JSON for 100% parity check")
    ap.add_argument("--out", required=True, help="Output merged JSON path")
    a = ap.parse_args(argv)

    mpath = Path(a.manifest)
    if not mpath.is_file():
        print(f"ERROR: manifest not found: {a.manifest}", file=sys.stderr)
        return 3
    manifest = json.loads(mpath.read_text(encoding="utf-8"))

    pass1_data = None
    if a.pass1_recheck:
        p1 = Path(a.pass1_recheck)
        if not p1.is_file():
            print(f"ERROR: pass1-recheck file not found: {a.pass1_recheck}", file=sys.stderr)
            return 3
        pass1_data = json.loads(p1.read_text(encoding="utf-8"))

    prev_data = None
    if a.prev_findings:
        pf = Path(a.prev_findings)
        if not pf.is_file():
            print(f"ERROR: prev-findings file not found: {a.prev_findings}", file=sys.stderr)
            return 3
        prev_data = json.loads(pf.read_text(encoding="utf-8"))

    payload, rc = evaluate_coverage_and_reconcile(manifest, Path(a.findings_dir), pass1_data, prev_data)
    out_p = Path(a.out)
    out_p.parent.mkdir(parents=True, exist_ok=True)
    out_p.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    if rc != 0:
        print(
            f"COVERAGE_GATE_BLOCK: missing_chunks={payload['chunks_missing']} "
            f"missing_files={len(payload['files_missing'])} parity_missing={payload['parity_missing_ids']}",
            file=sys.stderr,
        )
        return rc
    print(
        f"COVERAGE_GATE_PASS: {payload['files_covered']}/{payload['files_expected']} files across "
        f"{payload['chunks_expected']} chunks; skipped_tests={payload['skipped_tests_count']}; "
        f"findings={payload['findings_count']} "
        f"(S0={payload['severity_counts']['S0']} S1={payload['severity_counts']['S1']}); "
        f"disputes={len(payload['disputed_by_blind_pass2'])}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
