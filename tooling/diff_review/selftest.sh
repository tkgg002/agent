#!/usr/bin/env bash
# selftest.sh — dựng git repo tạm, chạy scope.py có/không manifest, kiểm tra JSON đủ cờ.
# Usage: bash tooling/diff_review/selftest.sh   (exit 0 = PASS)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/scope_selftest.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT

R="$TMP/repo"; mkdir -p "$R/internal/handler/pay" "$R/internal/service/pay" "$R/internal/repository"
git -C "$R" init -q -b main
git -C "$R" config user.email t@t; git -C "$R" config user.name t
cat > "$R/internal/service/pay/svc.go" <<'EOF'
package pay
func Settle(x int) int { return x }
EOF
cat > "$R/internal/service/pay/legacy.go" <<'EOF'
package pay
// pre-existing god-file (>2 lines on base)
func Legacy() int { return 1 }
EOF
cat > "$R/internal/repository/repo.go" <<'EOF'
package repository
func Save() {}
EOF
git -C "$R" add -A && git -C "$R" commit -qm base
git -C "$R" tag base

# head: handler mới gọi service (OK); repository import handler (violation); money keyword; sửa chokepoint symbol; phình legacy god-file sẵn có
cat > "$R/internal/handler/pay/h.go" <<'EOF'
package pay
import "example.com/x/internal/service/pay"
func H() { pay.Settle(1) }
EOF
cat > "$R/internal/repository/repo.go" <<'EOF'
package repository
import "example.com/x/internal/handler/pay"
func Save() { var balance float64 = 1; _ = balance; pay.H() }
EOF
cat > "$R/internal/service/pay/svc.go" <<'EOF'
package pay
func Settle(x int) int { return x + 1 }
EOF
cat > "$R/internal/service/pay/legacy.go" <<'EOF'
package pay
// pre-existing god-file (>2 lines on base)
func Legacy() int { return 1 }
func LegacyExtra() int { return 2 }
EOF
cat > "$R/internal/service/pay/svc_test.go" <<'EOF'
package pay
import "testing"
func TestSettle(t *testing.T) { var balance = 100; _ = balance }
EOF
git -C "$R" add -A && git -C "$R" commit -qm head
git -C "$R" tag head

cat > "$TMP/manifest.json" <<'EOF'
{ "review": {
  "god_file_loc": 2,
  "layer_order": ["handler", "service", "repository"],
  "layers": { "handler": "internal/handler/", "service": "internal/service/", "repository": "internal/repository/" },
  "chokepoints": [ { "id": "CP-T", "paths": ["internal/service/pay/svc.go"], "symbols": ["Settle"] } ],
  "money_path_keywords": ["balance"]
} }
EOF

python3 -m py_compile "$HERE/scope.py"

python3 "$HERE/scope.py" --repo "$R" --base base --head head --manifest "$TMP/manifest.json" --out "$TMP/with.json"
python3 "$HERE/scope.py" --repo "$R" --base base --head head --manifest "$TMP/manifest.json" --include-tests --out "$TMP/with_tests.json"
python3 "$HERE/scope.py" --repo "$R" --base base --head head --out "$TMP/without.json"

python3 - "$TMP/with.json" "$TMP/without.json" "$TMP/with_tests.json" <<'EOF'
import json, sys
w = json.load(open(sys.argv[1])); n = json.load(open(sys.argv[2])); wt = json.load(open(sys.argv[3]))
for k in ["files", "skipped_tests", "god_files", "money_path", "chokepoints_touched", "layer_violations", "summary"]:
    assert k in w and k in n, f"missing key {k}"
assert w["summary"]["files"] == 5 and w["summary"]["reviewable_files"] == 4 and w["summary"]["skipped_test_files"] == 1 and w["summary"]["skip_tests"] is True, w["summary"]
assert [t["path"] for t in w["skipped_tests"]] == ["internal/service/pay/svc_test.go"], w["skipped_tests"]
assert w["chokepoints_touched"] and w["chokepoints_touched"][0]["id"] == "CP-T", w["chokepoints_touched"]
assert w["money_path"] == ["internal/repository/repo.go"], w["money_path"]
assert any(v["from_layer"] == "repository" and v["imports_layer"] == "handler" for v in w["layer_violations"]), w["layer_violations"]
god_by_path = {g["path"]: g for g in w["god_files"]}
assert "internal/service/pay/svc_test.go" not in god_by_path, god_by_path
assert "internal/repository/repo.go" in god_by_path and god_by_path["internal/repository/repo.go"]["pre_existing"] is False and god_by_path["internal/repository/repo.go"]["loc_before"] == 2, god_by_path
assert "internal/service/pay/legacy.go" in god_by_path and god_by_path["internal/service/pay/legacy.go"]["pre_existing"] is True and god_by_path["internal/service/pay/legacy.go"]["loc_before"] == 3, god_by_path
assert wt["summary"]["reviewable_files"] == 5 and wt["summary"]["skipped_test_files"] == 0 and wt["summary"]["skip_tests"] is False, wt["summary"]
assert n["chokepoints_touched"] == [] and n["layer_violations"] == [] and n["money_path"] == [], "no-manifest must yield empty flags"
assert n["summary"]["files"] == 5 and n["summary"]["reviewable_files"] == 4 and n["summary"]["skipped_test_files"] == 1
print("SELFTEST PASS: with-manifest flags & default skip-tests + --include-tests OK; without-manifest OK")
EOF

# ---- mr_resolve.py: không cần mạng ----
python3 -m py_compile "$HERE/mr_resolve.py"
B="$TMP/remote.git"; git init -q --bare -b main "$B"
M="$TMP/mrrepo"; git clone -q "$B" "$M" 2>/dev/null
git -C "$M" config user.email t@t; git -C "$M" config user.name t
echo a > "$M/a.txt"; git -C "$M" add -A; git -C "$M" commit -qm base; git -C "$M" push -q origin main
git -C "$M" checkout -q -b feat/x; echo b > "$M/b.txt"; git -C "$M" add -A; git -C "$M" commit -qm feat
git -C "$M" push -q origin feat/x:refs/merge-requests/7/head
git -C "$M" checkout -q main; git -C "$M" remote set-head origin main >/dev/null 2>&1 || true

python3 "$HERE/mr_resolve.py" --repo "$M" --mr "/remote/-/merge_requests/7" --out "$TMP/mr.json" 2>"$TMP/mr.err"
python3 "$HERE/mr_resolve.py" --repo "$M" --mr '!7' --out "$TMP/mr2.json" 2>/dev/null
set +e
python3 "$HERE/mr_resolve.py" --repo "$M" --mr 'not-a-mr' 2>/dev/null; RC_BAD=$?
python3 "$HERE/mr_resolve.py" --repo "$M" --mr '!99' 2>/dev/null; RC_MISS=$?
set -e

python3 - "$TMP/mr.json" "$TMP/mr2.json" "$RC_BAD" "$RC_MISS" "$TMP/mr.err" "$HERE" <<'EOF'
import json, sys
sys.path.insert(0, sys.argv[6])
import mr_resolve as m
a = json.load(open(sys.argv[1])); b = json.load(open(sys.argv[2]))
assert a["source"] == "git-only" and a["iid"] == 7, a
for k in ("title", "description", "state", "source_branch", "target_branch"):
    assert a[k] == "UNAVAILABLE", (k, a[k])
assert a["base_assumed"] is True and a["head_ref"] == "origin/mr/7"
assert a["head_sha"] == a["remote_head_sha"] and len(a["base_sha"]) == 40 and a["base_sha"] != a["head_sha"]
assert "UNAVAILABLE" in open(sys.argv[5]).read(), "must warn when metadata unavailable"
assert b["head_sha"] == a["head_sha"] and b["base_sha"] == a["base_sha"]
assert sys.argv[3] == "3" and sys.argv[4] == "2", (sys.argv[3], sys.argv[4])
o = "git@gitlab.example.com:grp/sub/repo.git"
assert m.parse_mr("https://gitlab.other.io/ns/proj/-/merge_requests/120", o) == ("gitlab.other.io", "ns/proj", 120)
assert m.parse_mr("/repo/-/merge_requests/120", o) == ("gitlab.example.com", "grp/sub/repo", 120)
assert m.parse_mr("!5", o) == ("gitlab.example.com", "grp/sub/repo", 5)
assert m.parse_mr("https://gitlab.example.com/grp/sub/repo/-/merge_requests/9/diffs", o)[2] == 9
assert m._normalize({"iid": 1, "title": "t", "description": None, "state": "opened", "source_branch": "s",
    "target_branch": "main", "sha": "h", "diff_refs": {"base_sha": "b"}})["description"] == ""
assert a["target_source"] == "UNAVAILABLE" and a["source_branch_candidates"] == [], a
assert [c["target"] for c in a["base_candidates"]] == ["main"] and a["base_candidates"][0]["commits"] == 1, a["base_candidates"]
print("SELFTEST PASS: mr_resolve parse/git-only/UNAVAILABLE/exit-codes OK")
EOF

# --target ghi đè khi API không có: base_assumed=false, target_source=user
python3 "$HERE/mr_resolve.py" --repo "$M" --mr '!7' --target main --out "$TMP/mr4.json" 2>/dev/null
python3 - "$TMP/mr4.json" <<'EOF'
import json, sys
d = json.load(open(sys.argv[1]))
assert d["target_branch"] == "main" and d["target_source"] == "user" and d["base_assumed"] is False and d["base_candidates"] == [], d
assert d["title"] == "UNAVAILABLE", "--target must not fabricate other metadata"
print("SELFTEST PASS: mr_resolve --target override OK")
EOF

# nhánh API: glab giả (chỉ chạy trong selftest) trả JSON MR; target_branch=main
mkdir -p "$TMP/fakebin"
cat > "$TMP/fakebin/glab" <<'EOF'
#!/usr/bin/env bash
echo '{"iid":7,"title":"Add b","description":"Thêm file b\nMục đích: demo","state":"opened","source_branch":"feat/x","target_branch":"main","sha":"deadbeef","diff_refs":{"base_sha":"cafebabe"},"web_url":"https://h/x/-/merge_requests/7"}'
EOF
chmod +x "$TMP/fakebin/glab"
PATH="$TMP/fakebin:$PATH" python3 "$HERE/mr_resolve.py" --repo "$M" --mr 'https://h.example/grp/repo/-/merge_requests/7' --out "$TMP/mr3.json" 2>"$TMP/mr3.err"
python3 - "$TMP/mr3.json" "$TMP/mr3.err" "$TMP/mr.json" <<'EOF'
import json, sys
c = json.load(open(sys.argv[1])); g = json.load(open(sys.argv[3]))
assert c["source"] == "glab" and c["source_branch"] == "feat/x" and c["target_branch"] == "main", c
assert c["description"].startswith("Thêm file b") and c["state"] == "opened" and c["unavailable"] == [], c
assert c["base_assumed"] is False and c["base_sha"] == g["base_sha"], "base must be local merge-base, not API base_sha"
assert c["head_sha"] == g["head_sha"], "head must be fetched SHA, not API sha"
err = open(sys.argv[2]).read()
assert "API head_sha" in err and "API base_sha" in err, "must warn on API/local SHA mismatch"
print("SELFTEST PASS: mr_resolve API path (fake glab) OK")
EOF
