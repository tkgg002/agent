#!/usr/bin/env python3
"""trace_check.py — B4 TRACE cho skill `brd-jira-review` (0 LLM token, stdlib).

Kiểm BRD đã hệ thống hoá (`brd_systematized_<suffix>.md`) đối chiếu snapshot Jira:
  T1 mọi requirement `### <PREFIX>-nnn` có dòng `Source:` chứa ≥1 Jira key
  T2 Source key phải tồn tại trong snapshot (không bịa nguồn)
  T3 mọi ticket còn sống (không Cancelled/Rejected/Epic) phải được phủ bởi ≥1 requirement
     hoặc nằm trong bảng `## Excluded` kèm lý do
  T4 mỗi requirement có ≥1 dòng `AC` (`- AC-<id>.<n>:`)
  T5 ID requirement không trùng
  T6 ticket đã Cancelled/Rejected không được làm Source của requirement active
  T7 có mục `## Open Questions` (có thể ghi "none")
Exit 0 nếu không có lỗi; 1 nếu có.
"""
import argparse
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import KEY_RE, load_json, load_rules  # noqa: E402

REQ_HEAD = re.compile(r"^###\s+((?:[A-Z]{2,5})-\d{3,})\b(.*)$")
H2 = re.compile(r"^##\s+(.*)$")


def parse_brd(text):
    reqs, excluded, has_oq = [], set(), False
    section, cur = "", None
    for n, line in enumerate(text.splitlines(), 1):
        m2 = H2.match(line)
        if m2:
            section = m2.group(1).strip().lower()
            cur = None
            if section.startswith("open questions"):
                has_oq = True
            continue
        m = REQ_HEAD.match(line)
        if m:
            cur = {"id": m.group(1), "line": n, "sources": set(), "ac": 0, "status": "active"}
            if re.search(r"\b(deprecated|dropped|removed)\b", m.group(2), re.I):
                cur["status"] = "dropped"
            reqs.append(cur)
            continue
        if section.startswith("excluded"):
            excluded.update(KEY_RE.findall(line))
        if cur:
            if re.match(r"^\s*[-*]\s*\**source", line, re.I):
                cur["sources"].update(KEY_RE.findall(line))
            if re.match(r"^\s*[-*]\s*\**AC[-\w.]*\**\s*[:：]", line, re.I):
                cur["ac"] += 1
    return reqs, excluded, has_oq


def check(brd_text, snapshot, rules, brd_path="brd"):
    reqs, excluded, has_oq = parse_brd(brd_text)
    by_key = {i["key"]: i for i in snapshot["issues"]}
    errs = []

    def e(code, msg, line=None):
        errs.append({"code": code, "msg": msg, "ref": f"{brd_path}:{line}" if line else brd_path})

    seen = {}
    for r in reqs:
        if r["id"] in seen:
            e("T5", f"ID trùng {r['id']} (dòng {seen[r['id']]} và {r['line']})", r["line"])
        seen[r["id"]] = r["line"]
        if not r["sources"]:
            e("T1", f"{r['id']} không có dòng `Source:` chứa Jira key", r["line"])
        for k in r["sources"]:
            if k not in by_key:
                e("T2", f"{r['id']} trích nguồn {k} không có trong snapshot", r["line"])
            elif r["status"] == "active" and by_key[k]["status"].lower() in rules["dropped_statuses"]:
                e("T6", f"{r['id']} active nhưng nguồn {k} đã '{by_key[k]['status']}'", r["line"])
        if r["ac"] == 0 and r["status"] == "active":
            e("T4", f"{r['id']} không có AC (`- AC-...:`)", r["line"])

    covered = set().union(*[r["sources"] for r in reqs]) if reqs else set()
    for i in snapshot["issues"]:
        if i["type"] in rules["no_ac_required_types_exclude"] or i["status"].lower() in rules["dropped_statuses"]:
            continue
        if i["key"] not in covered and i["key"] not in excluded:
            e("T3", f"Ticket {i['key']} ({i['summary'][:50]}) không được phủ bởi requirement nào và không nằm trong `## Excluded`")
    if not has_oq:
        e("T7", "Thiếu mục `## Open Questions` (ghi 'none' nếu không có)")

    return {"requirements": len(reqs), "tickets": len(snapshot["issues"]), "covered": len(covered & set(by_key)),
            "errors": errs, "pass": not errs}


def main():
    ap = argparse.ArgumentParser(description="brd-jira-review B4 trace check (0 LLM token)")
    ap.add_argument("--brd", required=True)
    ap.add_argument("--snapshot", required=True)
    ap.add_argument("--rules")
    ap.add_argument("--manifest")
    a = ap.parse_args()
    with open(a.brd, encoding="utf-8") as f:
        res = check(f.read(), load_json(a.snapshot), load_rules(a.rules, a.manifest), os.path.abspath(a.brd))
    print(json.dumps(res, ensure_ascii=False, indent=2))
    sys.exit(0 if res["pass"] else 1)


if __name__ == "__main__":
    main()
