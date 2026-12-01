#!/usr/bin/env python3
"""lint.py — B1 LINT cho skill `brd-jira-review` (0 LLM token, stdlib).

Đọc snapshot từ fetch_jira.py, áp luật data-driven `rules/brd/lint_rules.json`, ghi
`lint_<suffix>.json` gồm findings {id, severity, key, ref, quote, why, root_cause, confidence}.
`ref` luôn dạng `<brd_source.md>:<start>-<end>` (khối của ticket) để dùng được cho laya_gate.
Finding dựa trên suy luận từ comment/changelog có confidence=HYPOTHESIS.
"""
import argparse
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import KEY_RE, jaccard, load_json, load_rules, parse_ts, tokens  # noqa: E402


def has_term(text, terms):
    low = (text or "").lower()
    hits = []
    for t in terms:
        if re.search(r"(?<![\w])" + re.escape(t.lower()) + r"(?![\w])", low):
            hits.append(t)
    return hits


def lint(snapshot, md_path, rules):
    issues = snapshot["issues"]
    idx = snapshot.get("md_index", {})
    by_key = {i["key"]: i for i in issues}
    out = []

    def add(rid, sev, i, why, quote="", rc=None, conf="VERIFIED"):
        s, e = idx.get(i["key"], (1, 1))
        out.append({"id": rid, "severity": sev, "key": i["key"], "ref": f"{md_path}:{s}-{e}",
                    "quote": (quote or i["summary"])[:200], "why": why,
                    "root_cause": rc or f"{rid}:{i['key']}", "confidence": conf})

    for i in issues:
        is_epic = (i["type"] in rules["no_ac_required_types_exclude"]
                   or i["status"].lower() in rules["dropped_statuses"])
        body = (i["description"] or "") + "\n" + (i["ac"] or "")

        if not is_epic and not i["ac"].strip():
            add("B-BRD-01", "S1", i, "Không có Acceptance Criteria — không thể nghiệm thu/viết test.")
        if len((i["description"] or "").strip()) < rules["min_description_chars"] and not is_epic:
            add("B-BRD-02", "S1", i, f"Description < {rules['min_description_chars']} ký tự — thiếu bối cảnh/nghiệp vụ.",
                i["description"][:80])
        vague = has_term(body, rules["vague_terms"])
        if vague:
            add("B-BRD-03", "S2", i, "Từ mơ hồ không đo được: " + ", ".join(sorted(set(vague))[:6]), ", ".join(vague[:3]))
        unresolved = has_term(body, rules["unresolved_markers"])
        if unresolved:
            add("B-BRD-04", "S1", i, "Còn điểm chưa chốt: " + ", ".join(sorted(set(unresolved))[:6]), ", ".join(unresolved[:3]))
        if i["ac"].strip():
            low = i["ac"].lower()
            structured = any(m in low for m in rules["ac_structure_markers"])
            measurable = bool(re.search(r"\d", i["ac"]))
            if not structured and not measurable:
                add("B-BRD-05", "S2", i, "AC không có cấu trúc kiểm thử được (Given/When/Then, checklist) và không có số liệu/ngưỡng.",
                    i["ac"][:120])
        if not is_epic and not i["parent"] and not i["links"]:
            add("B-BRD-06", "S2", i, "Ticket mồ côi: không có parent/Epic và không có issue link — không truy vết được lên mục tiêu.")

        for l in i["links"]:
            tgt = by_key.get(l["key"])
            if tgt is None:
                add("B-BRD-10", "S2", i, f"Link tới {l['key']} nằm ngoài tập đang review — kiểm tra phạm vi.", l["key"],
                    rc=f"B-BRD-10:{l['key']}", conf="HYPOTHESIS")
            elif tgt["status"].lower() in rules["dropped_statuses"] and i["status"].lower() not in rules["dropped_statuses"]:
                add("B-BRD-11", "S1", i, f"Phụ thuộc/liên kết tới {l['key']} đã ở trạng thái '{tgt['status']}' trong khi ticket này còn sống.",
                    f"{l['label'] or l['type']} {l['key']}", rc=f"B-BRD-11:{l['key']}")

        ch = sorted([c for c in i["changelog"] if parse_ts(c["created"])], key=lambda c: parse_ts(c["created"]))
        moved = next((c for c in ch if c["field"] == "status" and c["from"].lower() in rules["initial_statuses"]
                      and c["to"].lower() not in rules["initial_statuses"]), None)
        if moved:
            t0 = parse_ts(moved["created"])
            late = [c for c in ch if c["field"] in ("description", "acceptance criteria") and parse_ts(c["created"]) > t0]
            if late:
                add("B-BRD-08", "S1", i, f"Description/AC bị sửa {len(late)} lần SAU khi ticket rời trạng thái '{moved['from']}' (scope drift).",
                    f"{late[0]['created']} {late[0]['field']}", rc=f"B-BRD-08:{i['key']}")
            last_desc = max((parse_ts(c["created"]) for c in ch if c["field"] in ("description", "acceptance criteria")), default=None)
        else:
            last_desc = max((parse_ts(c["created"]) for c in ch if c["field"] in ("description", "acceptance criteria")), default=None)
        baseline = last_desc or parse_ts(i["created"])
        for c in i["comments"]:
            ct = parse_ts(c["created"])
            terms = has_term(c["body"], rules["scope_change_terms"])
            if terms and baseline and ct and ct > baseline:
                add("B-BRD-09", "S1", i, "Comment sau lần sửa description cuối chứa tín hiệu đổi yêu cầu nhưng description/AC chưa cập nhật: " + ", ".join(terms[:3]),
                    c["body"][:160], rc=f"B-BRD-09:{i['key']}", conf="HYPOTHESIS")
                break

        for k in set(KEY_RE.findall(body)):
            if k != i["key"] and k not in by_key and not any(l["key"] == k for l in i["links"]):
                add("B-BRD-12", "S2", i, f"Description nhắc {k} nhưng không có issue link chính thức và nằm ngoài tập review.", k,
                    rc=f"B-BRD-12:{k}", conf="HYPOTHESIS")

    live = [i for i in issues if i["status"].lower() not in rules["dropped_statuses"] and i["type"] not in rules["no_ac_required_types_exclude"]]
    toks = {i["key"]: tokens(i["summary"] + " " + i["description"]) for i in live}
    for a in range(len(live)):
        for b in range(a + 1, len(live)):
            ka, kb = live[a]["key"], live[b]["key"]
            if any(l["key"] == kb and "dup" in (l["type"] + l["label"]).lower() for l in live[a]["links"]):
                continue
            j = jaccard(toks[ka], toks[kb])
            if j >= rules["duplicate_jaccard"]:
                add("B-BRD-07", "S1", live[a], f"Nghi trùng lặp với {kb} (Jaccard {j:.2f} >= {rules['duplicate_jaccard']}) mà không có link Duplicate.",
                    f"{ka} ~ {kb}", rc=f"B-BRD-07:{'-'.join(sorted([ka, kb]))}", conf="HYPOTHESIS")

    # gộp theo root_cause (kỷ luật báo cáo: 1 nguyên nhân = 1 finding)
    seen, merged = {}, []
    for f in out:
        k = f["root_cause"]
        if k in seen:
            seen[k]["also"] = seen[k].get("also", []) + [f["key"]]
            continue
        seen[k] = f
        merged.append(f)
    return merged


def verdict(findings):
    c = {s: sum(1 for f in findings if f["severity"] == s) for s in ("S0", "S1", "S2", "S3")}
    if c["S0"]:
        return "BLOCK", c
    if c["S1"]:
        return "REQUEST_CHANGES", c
    return "APPROVE", c


def main():
    ap = argparse.ArgumentParser(description="brd-jira-review B1 lint (0 LLM token)")
    ap.add_argument("--snapshot", required=True)
    ap.add_argument("--brd-source", required=True, help="đường dẫn brd_source_<suffix>.md (dùng làm REF)")
    ap.add_argument("--rules")
    ap.add_argument("--manifest")
    ap.add_argument("--suffix", required=True)
    ap.add_argument("--out-dir", required=True)
    a = ap.parse_args()
    snap = load_json(a.snapshot)
    findings = lint(snap, os.path.abspath(a.brd_source), load_rules(a.rules, a.manifest))
    v, c = verdict(findings)
    out = os.path.join(a.out_dir, f"lint_{a.suffix}.json")
    if os.path.exists(out):
        raise SystemExit(f"NO_OVERWRITE: {out} (Rule #17)")
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"verdict": v, "counts": c, "tickets": len(snap["issues"]), "findings": findings}, f, ensure_ascii=False, indent=2)
    print(json.dumps({"verdict": v, "counts": c, "tickets": len(snap["issues"]), "out": out}, ensure_ascii=False))


if __name__ == "__main__":
    main()
