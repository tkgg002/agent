#!/usr/bin/env python3
"""fetch_jira.py — B0 INTAKE cho skill `brd-jira-review` (0 LLM token, stdlib, READ-ONLY).

Chỉ dùng HTTP GET. Token đọc từ env (Rule #20), không bao giờ ghi ra đĩa.
  Cloud : JIRA_URL + JIRA_EMAIL + JIRA_API_TOKEN   (Basic)   -> /rest/api/3
  Server: JIRA_URL + JIRA_PAT                       (Bearer)  -> /rest/api/2
Offline: --from-json <file>  (raw Jira search response hoặc snapshot đã chuẩn hoá) — dùng cho test.

Output (trong --out-dir):
  snapshot_<suffix>.json   issue đã chuẩn hoá (mask email/secret/PAN)
  brd_source_<suffix>.md   bản đọc được, mỗi ticket 1 khối -> dùng làm `REF: <path>:<start>-<end>`
"""
import argparse
import base64
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import adf_to_text, extract_ac, load_brd_cfg, load_json, load_rules, mask  # noqa: E402

BASE_FIELDS = "summary,description,issuetype,status,priority,labels,parent,issuelinks,subtasks,comment,created,updated,components,fixVersions,resolution"


def http_get(url, headers, timeout=30):
    req = urllib.request.Request(url, headers=headers, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raise SystemExit(f"JIRA_HTTP_{e.code}: {url.split('?')[0]} — {e.reason}")
    except (urllib.error.URLError, OSError) as e:
        raise SystemExit(f"JIRA_UNREACHABLE: {e}")


def auth_headers():
    pat, email, tok = os.environ.get("JIRA_PAT"), os.environ.get("JIRA_EMAIL"), os.environ.get("JIRA_API_TOKEN")
    h = {"Accept": "application/json"}
    if pat:
        h["Authorization"] = "Bearer " + pat
        return h, "2"
    if email and tok:
        h["Authorization"] = "Basic " + base64.b64encode(f"{email}:{tok}".encode()).decode()
        return h, "3"
    raise SystemExit("JIRA_AUTH_MISSING: đặt JIRA_EMAIL+JIRA_API_TOKEN (Cloud) hoặc JIRA_PAT (Server) trong env; cấm ghi token vào file.")


def fetch_live(base_url, jql, ac_field, max_issues):
    headers, api = auth_headers()
    base = base_url.rstrip("/")
    fields = BASE_FIELDS + ("," + ac_field if ac_field else "")
    issues, token, start = [], None, 0
    while len(issues) < max_issues:
        if api == "3":
            q = {"jql": jql, "fields": fields, "expand": "changelog", "maxResults": 50}
            if token:
                q["nextPageToken"] = token
            data = http_get(f"{base}/rest/api/3/search/jql?" + urllib.parse.urlencode(q), headers)
            issues += data.get("issues", [])
            token = data.get("nextPageToken")
            if not token or data.get("isLast", True):
                break
        else:
            q = {"jql": jql, "fields": fields, "expand": "changelog", "maxResults": 50, "startAt": start}
            data = http_get(f"{base}/rest/api/2/search?" + urllib.parse.urlencode(q), headers)
            batch = data.get("issues", [])
            issues += batch
            start += len(batch)
            if not batch or start >= data.get("total", 0):
                break
    return issues[:max_issues]


def normalize(raw, ac_field, ac_headings):
    f = raw.get("fields", {}) or {}
    desc = mask(adf_to_text(f.get("description")))
    ac = ""
    if ac_field and f.get(ac_field):
        ac = mask(adf_to_text(f.get(ac_field)))
    if not ac:
        ac = extract_ac(desc, ac_headings)

    links = []
    for ln in f.get("issuelinks", []) or []:
        t = (ln.get("type") or {}).get("name", "")
        if ln.get("outwardIssue"):
            links.append({"type": t, "direction": "outward", "label": (ln["type"] or {}).get("outward", ""), "key": ln["outwardIssue"]["key"]})
        if ln.get("inwardIssue"):
            links.append({"type": t, "direction": "inward", "label": (ln["type"] or {}).get("inward", ""), "key": ln["inwardIssue"]["key"]})

    comments = []
    for c in ((f.get("comment") or {}).get("comments", []) or []):
        comments.append({"created": c.get("created", ""), "author": mask((c.get("author") or {}).get("displayName", "")), "body": mask(adf_to_text(c.get("body")))})

    changes = []
    for h in ((raw.get("changelog") or {}).get("histories", []) or []):
        for it in h.get("items", []) or []:
            changes.append({"created": h.get("created", ""), "field": (it.get("field") or "").lower(),
                            "from": mask(it.get("fromString") or ""), "to": mask(it.get("toString") or "")})

    parent = (f.get("parent") or {}).get("key", "")
    return {
        "key": raw.get("key", ""),
        "type": ((f.get("issuetype") or {}).get("name") or "").lower(),
        "summary": mask(f.get("summary") or ""),
        "status": ((f.get("status") or {}).get("name") or ""),
        "resolution": ((f.get("resolution") or {}).get("name") or ""),
        "priority": ((f.get("priority") or {}).get("name") or ""),
        "labels": f.get("labels") or [],
        "components": [c.get("name", "") for c in f.get("components") or []],
        "fix_versions": [v.get("name", "") for v in f.get("fixVersions") or []],
        "parent": parent,
        "subtasks": [s.get("key", "") for s in f.get("subtasks") or []],
        "links": links,
        "created": f.get("created", ""),
        "updated": f.get("updated", ""),
        "description": desc,
        "ac": ac,
        "comments": comments,
        "changelog": changes,
    }


def render_md(issues):
    """Mỗi ticket 1 khối; trả (text, index {key: (start,end)}) để làm REF."""
    lines, index = [], {}
    for i in issues:
        start = len(lines) + 1
        lines += [f"## {i['key']} — {i['summary']}",
                  f"- type: {i['type']} | status: {i['status']} | priority: {i['priority']} | parent: {i['parent'] or '-'}",
                  f"- labels: {', '.join(i['labels']) or '-'} | components: {', '.join(i['components']) or '-'} | updated: {i['updated']}",
                  "- links: " + ("; ".join(f"{l['label'] or l['type']} {l['key']}" for l in i["links"]) or "-"),
                  "", "### Description", i["description"] or "(trống)", "", "### Acceptance Criteria", i["ac"] or "(trống)", ""]
        if i["comments"]:
            lines.append("### Comments")
            for c in i["comments"]:
                lines.append(f"- [{c['created']}] {c['author']}: " + c["body"].replace("\n", " "))
            lines.append("")
        if i["changelog"]:
            lines.append("### Changelog")
            for c in i["changelog"]:
                lines.append(f"- [{c['created']}] {c['field']}: {c['from'][:80]!r} -> {c['to'][:80]!r}")
            lines.append("")
        index[i["key"]] = (start, len(lines))
    return "\n".join(lines) + "\n", index


def main():
    ap = argparse.ArgumentParser(description="brd-jira-review B0 intake (read-only, 0 LLM token)")
    ap.add_argument("--jql")
    ap.add_argument("--keys", help="CSV: PROJ-1,PROJ-2")
    ap.add_argument("--epic", help="Epic key; lấy epic + con (parent = KEY hoặc 'Epic Link' = KEY)")
    ap.add_argument("--base-url", default=os.environ.get("JIRA_URL", ""))
    ap.add_argument("--ac-field", help="id custom field chứa AC, vd customfield_10040 (mặc định lấy từ manifest brd.ac_field)")
    ap.add_argument("--manifest", help="<project>/.agent-project.json (khoá brd)")
    ap.add_argument("--from-json", help="offline: raw search response hoặc snapshot")
    ap.add_argument("--max", type=int, default=200)
    ap.add_argument("--suffix", required=True)
    ap.add_argument("--out-dir", required=True, help="thư mục workspace")
    a = ap.parse_args()

    cfg = load_brd_cfg(a.manifest)
    ac_field = a.ac_field or cfg.get("ac_field")
    rules = load_rules(manifest=a.manifest)

    if a.from_json:
        data = load_json(a.from_json)
        if isinstance(data, dict) and "issues" in data and data["issues"] and "fields" not in data["issues"][0]:
            issues = data["issues"]
        else:
            raws = data["issues"] if isinstance(data, dict) else data
            issues = [normalize(r, ac_field, rules["ac_headings"]) for r in raws]
    else:
        if not a.base_url:
            raise SystemExit("JIRA_URL_MISSING: truyền --base-url hoặc env JIRA_URL")
        jql = a.jql
        if a.keys:
            jql = "key in (%s)" % ",".join(k.strip() for k in a.keys.split(",") if k.strip())
        elif a.epic:
            jql = f'key = {a.epic} OR parent = {a.epic} OR "Epic Link" = {a.epic}'
        if not jql:
            raise SystemExit("INPUT_MISSING: cần --jql | --keys | --epic")
        raws = fetch_live(a.base_url, jql + " ORDER BY key ASC", ac_field, a.max)
        issues = [normalize(r, ac_field, rules["ac_headings"]) for r in raws]

    os.makedirs(a.out_dir, exist_ok=True)
    snap = os.path.join(a.out_dir, f"snapshot_{a.suffix}.json")
    md = os.path.join(a.out_dir, f"brd_source_{a.suffix}.md")
    for p in (snap, md):
        if os.path.exists(p):
            raise SystemExit(f"NO_OVERWRITE: {p} đã tồn tại (Rule #17) — dùng suffix mới")
    text, index = render_md(issues)
    with open(snap, "w", encoding="utf-8") as f:
        json.dump({"source": "offline" if a.from_json else "jira", "ac_field": ac_field, "issues": issues, "md_index": index}, f, ensure_ascii=False, indent=2)
    with open(md, "w", encoding="utf-8") as f:
        f.write(text)
    print(json.dumps({"issues": len(issues), "snapshot": snap, "brd_source": md}, ensure_ascii=False))


if __name__ == "__main__":
    main()
