import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
BR = os.path.abspath(os.path.join(HERE, "..", "brd_review"))
sys.path.insert(0, BR)

import common  # noqa: E402
import lint as lint_mod  # noqa: E402
import trace_check  # noqa: E402


def adf(*paras):
    return {"type": "doc", "version": 1, "content": [
        {"type": "paragraph", "content": [{"type": "text", "text": p}]} if not isinstance(p, dict) else p for p in paras]}


def heading(t, lvl=2):
    return {"type": "heading", "attrs": {"level": lvl}, "content": [{"type": "text", "text": t}]}


def issue(key, summary, desc, typ="Story", status="In Progress", links=None, parent=None, comments=None, changelog=None):
    return {"key": key, "fields": {
        "summary": summary, "description": desc, "issuetype": {"name": typ}, "status": {"name": status},
        "priority": {"name": "High"}, "labels": [], "components": [], "fixVersions": [],
        "parent": {"key": parent} if parent else None, "issuelinks": links or [], "subtasks": [],
        "comment": {"comments": comments or []}, "created": "2026-01-01T09:00:00.000+0700", "updated": "2026-02-01T09:00:00.000+0700"},
        "changelog": {"histories": changelog or []}}


GOOD_AC = [heading("Acceptance Criteria"), adf("Given a user, When pay, Then balance decreases by 100").get("content")[0]]


def fixture():
    long_desc = "Người dùng thanh toán đơn hàng bằng ví nội bộ, hệ thống trừ tiền và ghi nhận giao dịch với mã tham chiếu duy nhất."
    return {"issues": [
        issue("PAY-1", "Epic thanh toán", adf("Epic"), typ="Epic", status="In Progress"),
        issue("PAY-2", "Thanh toán bằng ví", {"type": "doc", "version": 1, "content": [
            {"type": "paragraph", "content": [{"type": "text", "text": long_desc}]}, heading("Acceptance Criteria"),
            {"type": "paragraph", "content": [{"type": "text", "text": "Given ví đủ 100, When thanh toán 100, Then số dư giảm 100"}]}]}, parent="PAY-1"),
        issue("PAY-3", "Hạn mức giao dịch", adf("Hệ thống phải xử lý nhanh và thân thiện với người dùng, hạn mức TBD."), parent="PAY-1"),
        issue("PAY-4", "Hoàn tiền", adf(long_desc + " Hoàn tiền về ví khi huỷ đơn."), parent="PAY-1",
              links=[{"type": {"name": "Blocks", "outward": "blocks", "inward": "is blocked by"}, "outwardIssue": {"key": "PAY-5"}}]),
        issue("PAY-5", "Phí giao dịch cũ", adf(long_desc), status="Cancelled", parent="PAY-1"),
        issue("PAY-6", "Đổi hạn mức", adf(long_desc + " Hạn mức theo ngày là 50 triệu."), parent="PAY-1",
              comments=[{"created": "2026-03-01T10:00:00.000+0700", "author": {"displayName": "BA"},
                         "body": adf("Thay vì 50 triệu, hạn mức đổi thành 20 triệu. Liên hệ a.b@example.com")}],
              changelog=[
                  {"created": "2026-01-05T09:00:00.000+0700", "items": [{"field": "status", "fromString": "To Do", "toString": "In Progress"}]},
                  {"created": "2026-01-10T09:00:00.000+0700", "items": [{"field": "description", "fromString": "a", "toString": "b"}]}]),
    ]}


class TestCommon(unittest.TestCase):
    def test_adf_heading_list_table(self):
        d = {"type": "doc", "content": [heading("AC"), {"type": "bulletList", "content": [
            {"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "một"}]}]}]}]}
        t = common.adf_to_text(d)
        self.assertIn("## AC", t)
        self.assertIn("- một", t)

    def test_extract_ac(self):
        d = "Mô tả dài.\n## Acceptance Criteria\n- Given x\n- Then y\n## Notes\nkhác"
        self.assertEqual(common.extract_ac(d, ["acceptance criteria"]), "- Given x\n- Then y")
        self.assertEqual(common.extract_ac("Không có gì", ["acceptance criteria"]), "")

    def test_mask(self):
        m = common.mask("mail a.b@example.com token=abcdefgh12345 pan 4111 1111 1111 1111")
        self.assertNotIn("example.com", m)
        self.assertNotIn("abcdefgh12345", m)
        self.assertNotIn("4111", m)


class TestPipeline(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp()
        cls.raw = os.path.join(cls.tmp, "raw.json")
        json.dump(fixture(), open(cls.raw, "w"))
        r = subprocess.run([sys.executable, os.path.join(BR, "fetch_jira.py"), "--from-json", cls.raw, "--suffix", "t", "--out-dir", cls.tmp],
                           capture_output=True, text=True)
        assert r.returncode == 0, r.stderr
        cls.snap = json.load(open(os.path.join(cls.tmp, "snapshot_t.json")))
        cls.md = os.path.join(cls.tmp, "brd_source_t.md")
        cls.rules = common.load_rules()
        cls.findings = lint_mod.lint(cls.snap, cls.md, cls.rules)

    def ids(self, key):
        return {f["id"] for f in self.findings if f["key"] == key}

    def test_snapshot_masked_and_ref_valid(self):
        s = open(os.path.join(self.tmp, "snapshot_t.json")).read()
        self.assertNotIn("a.b@example.com", s)
        n = len(open(self.md).read().splitlines())
        for f in self.findings:
            path, rng = f["ref"].rsplit(":", 1)
            a, b = map(int, rng.split("-"))
            self.assertTrue(1 <= a <= b <= n, f)

    def test_clean_ticket_has_no_ac_or_vague_finding(self):
        self.assertNotIn("B-BRD-01", self.ids("PAY-2"))
        self.assertNotIn("B-BRD-03", self.ids("PAY-2"))

    def test_bad_ticket_flags(self):
        got = self.ids("PAY-3")
        for rid in ("B-BRD-01", "B-BRD-02", "B-BRD-03", "B-BRD-04"):
            self.assertIn(rid, got)

    def test_epic_exempt_from_ac(self):
        self.assertNotIn("B-BRD-01", self.ids("PAY-1"))

    def test_cancelled_ticket_exempt_from_ac(self):
        self.assertNotIn("B-BRD-01", self.ids("PAY-5"))

    def test_link_to_cancelled(self):
        self.assertIn("B-BRD-11", self.ids("PAY-4"))

    def test_scope_drift_and_comment_change(self):
        got = self.ids("PAY-6")
        self.assertIn("B-BRD-08", got)
        self.assertIn("B-BRD-09", got)
        f9 = next(f for f in self.findings if f["id"] == "B-BRD-09")
        self.assertEqual(f9["confidence"], "HYPOTHESIS")

    def test_verdict(self):
        v, c = lint_mod.verdict(self.findings)
        self.assertEqual(v, "REQUEST_CHANGES")
        self.assertEqual(lint_mod.verdict([])[0], "APPROVE")

    def test_no_overwrite(self):
        r = subprocess.run([sys.executable, os.path.join(BR, "fetch_jira.py"), "--from-json", self.raw, "--suffix", "t", "--out-dir", self.tmp],
                           capture_output=True, text=True)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("NO_OVERWRITE", r.stderr)

    def test_live_requires_auth(self):
        env = {k: v for k, v in os.environ.items() if not k.startswith("JIRA_")}
        r = subprocess.run([sys.executable, os.path.join(BR, "fetch_jira.py"), "--base-url", "http://127.0.0.1:9", "--keys", "PAY-1",
                            "--suffix", "x", "--out-dir", self.tmp], capture_output=True, text=True, env=env)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("JIRA_AUTH_MISSING", r.stderr)


class TestTrace(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.snap = {"issues": [
            {"key": "PAY-2", "type": "story", "status": "Done", "summary": "a"},
            {"key": "PAY-3", "type": "story", "status": "To Do", "summary": "b"},
            {"key": "PAY-5", "type": "story", "status": "Cancelled", "summary": "c"},
            {"key": "PAY-1", "type": "epic", "status": "Done", "summary": "e"}]}
        cls.rules = common.load_rules()

    def run_brd(self, text):
        return trace_check.check(text, self.snap, self.rules)

    GOOD = ("## 3. Yêu cầu\n### FR-001 — Pay\n- **Source:** PAY-2, PAY-3\n- **AC-001.1:** Given x\n"
            "## Excluded\n| PAY-5 | cancelled |\n## Open Questions\nnone\n")

    def test_good(self):
        self.assertTrue(self.run_brd(self.GOOD)["pass"], self.run_brd(self.GOOD))

    def codes(self, text):
        return {e["code"] for e in self.run_brd(text)["errors"]}

    def test_missing_source_ac_oq(self):
        c = self.codes("## 3\n### FR-001 — x\n- **Mô tả:** y\n")
        self.assertTrue({"T1", "T4", "T7", "T3"} <= c, c)

    def test_fake_source(self):
        t = self.GOOD.replace("PAY-2, PAY-3", "PAY-2, PAY-3, PAY-99")
        self.assertIn("T2", self.codes(t))

    def test_uncovered_ticket(self):
        t = self.GOOD.replace("PAY-2, PAY-3", "PAY-2")
        self.assertIn("T3", self.codes(t))

    def test_cancelled_source_active(self):
        t = self.GOOD.replace("PAY-2, PAY-3", "PAY-2, PAY-3, PAY-5")
        self.assertIn("T6", self.codes(t))

    def test_duplicate_id(self):
        t = self.GOOD.replace("## Excluded", "### FR-001 — dup\n- **Source:** PAY-2\n- **AC-001.1:** z\n## Excluded")
        self.assertIn("T5", self.codes(t))


if __name__ == "__main__":
    unittest.main()
