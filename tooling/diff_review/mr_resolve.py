#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""mr_resolve.py — R0a MR-RESOLVE cho skill `diff-review` (0 LLM token, stdlib + git [+ glab]).

Usage:
  python3 tooling/diff_review/mr_resolve.py --repo <path> --mr <url|[ns/]repo/-/merge_requests/N|!N> \
      [--no-api] [--timeout 20] [--out mr.json]

Từ MR ref lấy: source/target branch, title, description, state, head/base SHA; fetch
`refs/merge-requests/N/head` -> `refs/remotes/origin/mr/N` để scope.py dùng làm --head.
Nguồn metadata (dừng ở nguồn đầu tiên thành công): glab -> REST (env GITLAB_TOKEN) -> git-only.
git-only: branch/title/description/state = "UNAVAILABLE" (không suy diễn).
Host & namespace lấy từ URL hoặc `origin` của repo (ADR-07: không hardcode). Token không bao giờ
được ghi ra file/stdout. Chỉ đọc API + `git fetch` ref MR; không push, không sửa source.

Exit: 0 OK | 2 git/fetch error | 3 invalid input.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Dict, Optional, Tuple

UNAVAILABLE = "UNAVAILABLE"
MR_PATH_RX = re.compile(r"^(?P<proj>.*?)/-/merge_requests/(?P<iid>\d+)(?:[/?#].*)?$")


def die(msg: str, code: int) -> None:
    print(f"ERROR: {msg}", file=sys.stderr)
    sys.exit(code)


def warn(msg: str) -> None:
    print(f"WARN: {msg}", file=sys.stderr)


def git(repo: str, *args: str, timeout: int = 60) -> str:
    try:
        return subprocess.run(
            ["git", "-C", repo, *args], check=True, capture_output=True, text=True, timeout=timeout
        ).stdout
    except FileNotFoundError:
        die("git not found", 2)
    except subprocess.TimeoutExpired:
        die(f"git {' '.join(args)}: timeout after {timeout}s", 2)
    except subprocess.CalledProcessError as e:
        die(f"git {' '.join(args)}: {e.stderr.strip()}", 2)
    return ""


def git_try(repo: str, *args: str, timeout: int = 60) -> Optional[str]:
    try:
        return subprocess.run(
            ["git", "-C", repo, *args], check=True, capture_output=True, text=True, timeout=timeout
        ).stdout
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired, FileNotFoundError):
        return None


def parse_remote(url: str) -> Tuple[Optional[str], str]:
    """Trả (host|None, 'ns/proj') từ remote URL ssh/scp-like/https/đường dẫn cục bộ."""
    u = url.strip()
    m = re.match(r"^[\w.-]+@([^:/]+):(.+)$", u) or re.match(r"^(?:ssh|https?|git)://(?:[^@/]+@)?([^/:]+)(?::\d+)?/(.+)$", u)
    if m:
        host, path = m.group(1), m.group(2)
    else:
        host, path = None, u
    path = re.sub(r"\.git/?$", "", path).strip("/")
    return host, path


def parse_mr(arg: str, origin_url: str) -> Tuple[str, str, int]:
    """Trả (host, project_path, iid). `!N` / `/repo/-/merge_requests/N` lấy phần thiếu từ origin."""
    s = arg.strip()
    o_host, o_proj = parse_remote(origin_url)
    m = re.match(r"^!(\d+)$", s)
    if m:
        host, proj, iid = o_host, o_proj, int(m.group(1))
    else:
        host = None
        hm = re.match(r"^https?://([^/]+)/(.*)$", s)
        rest = s
        if hm:
            host, rest = hm.group(1), hm.group(2)
        pm = MR_PATH_RX.match(rest.lstrip("/"))
        if not pm or not pm.group("proj"):
            die(f"invalid --mr: {arg!r} (expect URL, [ns/]repo/-/merge_requests/N, or !N)", 3)
        proj, iid = pm.group("proj").strip("/"), int(pm.group("iid"))
        host = host or o_host
        if "/" not in proj:
            if proj != o_proj.split("/")[-1]:
                die(f"--mr repo {proj!r} != origin repo {o_proj.split('/')[-1]!r}; pass full ns/repo", 3)
            proj = o_proj
    if iid <= 0:
        die(f"invalid MR iid in {arg!r}", 3)
    if not host:
        warn("host unknown (origin is a local path) -> API disabled, git-only")
    return host or "", proj, iid


def _normalize(d: Dict) -> Optional[Dict]:
    if not isinstance(d, dict) or "iid" not in d:
        return None
    refs = d.get("diff_refs") or {}
    return {
        "title": d.get("title") or "",
        "description": d.get("description") or "",
        "state": d.get("state") or UNAVAILABLE,
        "source_branch": d.get("source_branch") or UNAVAILABLE,
        "target_branch": d.get("target_branch") or UNAVAILABLE,
        "head_sha": d.get("sha") or refs.get("head_sha") or "",
        "base_sha": refs.get("base_sha") or "",
        "web_url": d.get("web_url") or "",
    }


def via_glab(host: str, enc: str, iid: int, timeout: int) -> Optional[Dict]:
    try:
        r = subprocess.run(
            ["glab", "api", f"projects/{enc}/merge_requests/{iid}", "--hostname", host],
            capture_output=True, text=True, timeout=timeout,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return None
    if r.returncode != 0:
        return None
    try:
        return _normalize(json.loads(r.stdout))
    except json.JSONDecodeError:
        return None


def via_rest(host: str, enc: str, iid: int, timeout: int) -> Optional[Dict]:
    token = os.environ.get("GITLAB_TOKEN") or os.environ.get("GITLAB_PRIVATE_TOKEN")
    if not token:
        return None
    req = urllib.request.Request(
        f"https://{host}/api/v4/projects/{enc}/merge_requests/{iid}", headers={"PRIVATE-TOKEN": token}
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return _normalize(json.loads(resp.read().decode("utf-8")))
    except (urllib.error.URLError, OSError, ValueError):
        return None


def fetch_meta(host: str, proj: str, iid: int, timeout: int, no_api: bool) -> Tuple[str, Optional[Dict]]:
    if no_api or not host:
        return "git-only", None
    enc = urllib.parse.quote(proj, safe="")
    for name, fn in (("glab", via_glab), ("rest", via_rest)):
        data = fn(host, enc, iid, timeout)
        if data:
            return name, data
    return "git-only", None


def default_branch(repo: str) -> Optional[str]:
    out = git_try(repo, "symbolic-ref", "--short", "refs/remotes/origin/HEAD")
    if out:
        return out.strip().split("/", 1)[-1]
    for cand in ("main", "master", "develop"):
        if git_try(repo, "rev-parse", "--verify", "-q", f"refs/remotes/origin/{cand}"):
            return cand
    return None


def source_branch_candidates(repo: str, sha: str) -> list:
    """Nhánh remote có tip == head SHA (sự thật từ git, không suy diễn)."""
    out = git_try(repo, "for-each-ref", "--points-at", sha, "--format=%(refname:short)", "refs/remotes/origin") or ""
    return [b.removeprefix("origin/") for b in out.split() if b not in ("origin", "origin/HEAD") and not b.startswith("origin/mr/")]


def base_candidates(repo: str, local_ref: str) -> list:
    """Top 5 nhánh remote (develop/main/master/release*/hotfix*...) ít commit nhất: merge-base + số commit/file MR thêm so với nó."""
    out = git_try(repo, "for-each-ref", "--format=%(refname:short)", "refs/remotes/origin") or ""
    cands = []
    for b in out.split():
        name = b.removeprefix("origin/")
        if b == "origin/HEAD" or name.startswith("mr/") or b == local_ref.removeprefix("refs/remotes/"):
            continue
        if not (name in ("main", "master", "develop", "dev", "staging") or name.startswith(("release", "hotfix"))):
            continue
        mb = (git_try(repo, "merge-base", b, local_ref) or "").strip()
        if not mb:
            continue
        n_commits = (git_try(repo, "rev-list", "--count", f"{b}..{local_ref}") or "0").strip()
        n_files = len((git_try(repo, "diff", "--name-only", mb, local_ref) or "").split())
        cands.append({"target": name, "merge_base": mb, "commits": int(n_commits), "files": n_files})
    return sorted(cands, key=lambda c: (c["commits"], c["files"]))[:5]


def main() -> None:
    ap = argparse.ArgumentParser(description="diff-review R0a MR resolve (0 LLM token)")
    ap.add_argument("--repo", required=True)
    ap.add_argument("--mr", required=True)
    ap.add_argument("--target", help="target branch (ghi đè; dùng khi API không khả dụng)")
    ap.add_argument("--no-api", action="store_true", help="skip glab/REST; git-only")
    ap.add_argument("--timeout", type=int, default=20)
    ap.add_argument("--out")
    a = ap.parse_args()

    if not Path(a.repo).is_dir():
        die(f"repo not a directory: {a.repo}", 3)
    git(a.repo, "rev-parse", "--is-inside-work-tree")
    origin = git(a.repo, "remote", "get-url", "origin").strip()

    host, proj, iid = parse_mr(a.mr, origin)
    source, meta = fetch_meta(host, proj, iid, a.timeout, a.no_api)
    unavailable = []
    if meta is None:
        warn("MR metadata UNAVAILABLE (glab/REST failed or disabled) -> git-only; no branch/description. "
             "Fix: `glab auth login --hostname <host>` or export GITLAB_TOKEN (scope read_api).")
        unavailable = ["title", "description", "state", "source_branch", "target_branch"]

    ref = f"refs/merge-requests/{iid}/head"
    ls = git(a.repo, "ls-remote", "origin", ref, timeout=a.timeout * 3).split()
    if not ls:
        die(f"origin has no {ref} (MR missing, or no access)", 2)
    remote_head = ls[0]
    local_ref = f"refs/remotes/origin/mr/{iid}"
    git(a.repo, "fetch", "--quiet", "origin", f"+{ref}:{local_ref}", timeout=a.timeout * 6)
    head_sha = git(a.repo, "rev-parse", local_ref).strip()

    if meta and meta["head_sha"] and meta["head_sha"] != head_sha:
        warn(f"API head_sha {meta['head_sha'][:8]} != fetched {head_sha[:8]} (MR vừa được push) -> dùng SHA đã fetch")

    target = meta["target_branch"] if meta else (a.target or UNAVAILABLE)
    target_source = "api" if meta else ("user" if a.target else UNAVAILABLE)
    base_ref_used, base_assumed = None, False
    if target != UNAVAILABLE:
        git_try(a.repo, "fetch", "--quiet", "origin", f"+refs/heads/{target}:refs/remotes/origin/{target}", timeout=a.timeout * 6)
        base_ref_used = f"origin/{target}"
    else:
        git_try(a.repo, "fetch", "--quiet", "origin", timeout=a.timeout * 6)
        d = default_branch(a.repo)
        if not d:
            die("target branch unknown and origin default branch not found; cannot compute base", 2)
        base_ref_used, base_assumed = f"origin/{d}", True
        warn(f"target branch UNAVAILABLE -> assuming {base_ref_used} (base_assumed=true). "
             f"Xem base_candidates trong JSON; chạy lại với --target <branch> nếu khác.")

    base_sha = (git_try(a.repo, "merge-base", base_ref_used, local_ref) or "").strip()
    if not base_sha:
        die(f"cannot compute merge-base({base_ref_used}, {local_ref})", 2)
    if meta and meta["base_sha"] and meta["base_sha"] != base_sha:
        warn(f"API base_sha {meta['base_sha'][:8]} != local merge-base {base_sha[:8]} -> dùng merge-base cục bộ")

    result = {
        "host": host or None, "project": proj, "iid": iid,
        "url": (meta or {}).get("web_url") or (f"https://{host}/{proj}/-/merge_requests/{iid}" if host else None),
        "source": source,
        "title": meta["title"] if meta else UNAVAILABLE,
        "description": meta["description"] if meta else UNAVAILABLE,
        "state": meta["state"] if meta else UNAVAILABLE,
        "source_branch": meta["source_branch"] if meta else UNAVAILABLE,
        "target_branch": target,
        "target_source": target_source,
        "base_assumed": base_assumed,
        "source_branch_candidates": source_branch_candidates(a.repo, head_sha) if not meta else [],
        "base_candidates": base_candidates(a.repo, local_ref) if base_assumed else [],
        "remote_head_sha": remote_head,
        "head_sha": head_sha, "base_sha": base_sha,
        "head_ref": f"origin/mr/{iid}", "base_ref_used": base_ref_used,
        "unavailable": unavailable,
        "scope_cmd": f"python3 tooling/diff_review/scope.py --repo {os.path.abspath(a.repo)} --base {base_sha} --head origin/mr/{iid}",
    }
    text = json.dumps(result, ensure_ascii=False, indent=2)
    if a.out:
        Path(a.out).parent.mkdir(parents=True, exist_ok=True)
        Path(a.out).write_text(text + "\n", encoding="utf-8")
        print(f"MR written: {a.out} !{iid} source={source} state={result['state']} "
              f"{result['source_branch']}->{target} head={head_sha[:8]} base={base_sha[:8]} unavailable={len(unavailable)}")
    else:
        print(text)


if __name__ == "__main__":
    main()
