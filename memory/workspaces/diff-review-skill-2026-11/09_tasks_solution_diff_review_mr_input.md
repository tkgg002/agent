# 09 — Solution: `diff-review` nhận Merge Request làm input (1 phương án)

## Phát hiện
- **F1** `SKILL.md:25-26` chỉ nhận `--base/--head` thủ công, không biết MR → phải tự đoán nhánh, không có description để đối chiếu mục đích PR (R3.0 `SKILL.md:72-76` và `--objective` ở R5 `SKILL.md:64` đang phải tự viết tay).
- **F2** `scope.py:41-50` đã có helper `git()`/`die()` dùng lại được; `scope.py` không đụng mạng, nên **không nhét** logic MR vào đây (đơn trách nhiệm) → thêm script riêng.
- **F3 (VERIFIED runtime 2026-11-25)** token `glab` của `gitlab.goopay.vn` đã **hết hạn** (401 `Token is expired`) → không lấy được description/branch qua API cho tới khi anh đăng nhập lại. `git ls-remote` vẫn thấy `refs/merge-requests/120/head = 9b6bd85e…` (một lần), nhưng `fetch`/`curl` sau đó timeout.
- **F4** Git ref `refs/merge-requests/N/head` chỉ cho SHA, **không** có branch name / description → description bắt buộc đi qua API.

## Giải pháp: thêm bước **R0a MR-RESOLVE** (0 token) trước R0

`tooling/diff_review/mr_resolve.py --repo <r> --mr <url|/proj/-/merge_requests/N|!N> --out <ws>/mr_<suffix>.json`

Luồng nguồn dữ liệu (dừng ở nguồn đầu tiên thành công, ghi `source` vào JSON):
1. `glab api projects/<enc>/merge_requests/N` (host = từ URL hoặc `origin`).
2. REST + `GITLAB_TOKEN` env (chỉ đọc env, không ghi token ra file).
3. **git-only**: `ls-remote` lấy `head_sha`; `source_branch/description/title/state` = `UNAVAILABLE` (không suy diễn). Exit 0 nhưng in cảnh báo rõ.

Sau đó: `git fetch origin refs/merge-requests/N/head:refs/remotes/origin/mr/N` → `base_sha = merge-base(origin/<target_branch>, head)` → in sẵn lệnh `scope.py --base <base_sha> --head origin/mr/N`.

Output `mr_<suffix>.json`: `host, project, iid, url, title, description, state, source_branch, target_branch, head_sha, base_sha, source, unavailable[]`.

### Code Demo (rút gọn)
```python
MR_RX = re.compile(r"^(?:https?://([^/]+)/)?/?(.+?)/-/merge_requests/(\d+)|^!(\d+)$")

def parse_mr(arg, repo):
    m = MR_RX.match(arg.strip())
    if not m: die(f"invalid --mr: {arg}", 3)
    host, proj, iid = m.group(1), m.group(2), m.group(3) or m.group(4)
    o_host, o_proj = parse_remote(git(repo, "remote", "get-url", "origin").strip())
    host = host or o_host
    if not proj or "/" not in proj:          # "/centralized-export-service/-/..." chỉ có tên repo
        if proj and proj != o_proj.split("/")[-1]: die("mr repo != origin repo", 3)
        proj = o_proj                         # lấy namespace từ origin, không hardcode
    return host, proj, int(iid)

def fetch_meta(host, proj, iid):
    enc = urllib.parse.quote(proj, safe="")
    for name, fn in (("glab", via_glab), ("rest", via_rest_env_token)):
        data = fn(host, enc, iid)             # trả None nếu lỗi/401
        if data: return name, data
    return "git-only", None

def main():
    host, proj, iid = parse_mr(a.mr, a.repo)
    src, d = fetch_meta(host, proj, iid)
    head = git(a.repo, "ls-remote", "origin", f"refs/merge-requests/{iid}/head").split()[0]
    git(a.repo, "fetch", "origin", f"+refs/merge-requests/{iid}/head:refs/remotes/origin/mr/{iid}")
    target = d["target_branch"] if d else None
    base = git(a.repo, "merge-base", f"origin/{target or default_branch(a.repo)}", f"origin/mr/{iid}").strip()
    out = {"host": host, "project": proj, "iid": iid, "source": src,
           "title": (d or {}).get("title", "UNAVAILABLE"),
           "description": (d or {}).get("description", "UNAVAILABLE"),
           "state": (d or {}).get("state", "UNAVAILABLE"),
           "source_branch": (d or {}).get("source_branch", "UNAVAILABLE"),
           "target_branch": target or "UNAVAILABLE", "head_sha": head, "base_sha": base}
```

### Thay đổi `SKILL.md`
- Bảng Input thêm: `--mr <url|/repo/-/merge_requests/N>` (thay cho `--base/--head`; vẫn cho phép `--base/--head` thủ công).
- Pipeline thêm **R0a**; R3.0 đọc `description` để so mục đích PR với khuôn; R5 `--objective` = title + description rút gọn; dòng đầu report ghi `MR !N | source→target | state | source=<api|git-only>`.
- Kỷ luật: nếu `state` = `merged/closed` hoặc `source=git-only` thì nói rõ ở dòng đầu report; không được ra verdict dựa trên description `UNAVAILABLE`.
- Cấm: ghi token vào file; hardcode host/namespace (ADR-07).

### Selftest (không cần mạng)
Test `parse_mr` (URL đầy đủ, dạng `/repo/-/merge_requests/N`, `!N`, input sai → exit 3) + repo tạm có `refs/merge-requests/7/head` giả (bare remote cục bộ) → chế độ git-only chạy đúng và đánh dấu `UNAVAILABLE`.

## Việc anh cần làm để có description/branch thật
`glab auth login --hostname gitlab.goopay.vn` (hoặc export `GITLAB_TOKEN` có scope `read_api`). Không có → skill chỉ chạy git-only (không có branch/description).

## Definition of Done
Selftest PASS + chạy thật MR 120 (có `EV-...`) + SKILL.md cập nhật + `verify_governance.py` PASSED.
