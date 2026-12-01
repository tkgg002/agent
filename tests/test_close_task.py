"""Tests cho tooling/close_task.py — stub hàm `run` trong test (không gắn vào production), workspace tạm."""
import sys
import tempfile
import unittest
from pathlib import Path

AGENT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AGENT_ROOT / "tooling"))

import close_task  # noqa: E402


class TestCloseTask(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.ws_root = Path(self._tmp.name)
        (self.ws_root / "ws-a").mkdir()
        self.prog = self.ws_root / "ws-a" / "05_progress_sx.md"
        self.prog.write_text("- [2026-11-18T10:00:00+07:00] [Agent:T] START sx\n", encoding="utf-8")
        self._orig = (close_task.run, close_task.WS_ROOT)
        close_task.WS_ROOT = self.ws_root
        self.calls = []

    def tearDown(self) -> None:
        close_task.run, close_task.WS_ROOT = self._orig
        self._tmp.cleanup()

    def _stub(self, outputs):
        def fake(cmd):
            self.calls.append(cmd)
            return outputs.pop(0)
        close_task.run = fake

    def test_check_all_pass_parses_ev(self) -> None:
        self._stub([(0, "EVIDENCE EV-1-a exit=0"), (0, "EVIDENCE EV-2-b exit=0"), (0, '"gate": "PASS"')])
        rc = close_task.main(["check", "--workspace", "ws-a", "--claims", "c.json", "--test", "python3 -m unittest"])
        self.assertEqual(rc, 0)
        self.assertEqual(len(self.calls), 3)
        self.assertIn("dg3", self.calls[2])
        self.assertEqual(self.calls[1][-1], "git diff --stat")

    def test_check_fails_when_test_fails(self) -> None:
        self._stub([(1, "EVIDENCE EV-1-a exit=1"), (0, "EVIDENCE EV-2-b exit=0"), (0, "")])
        rc = close_task.main(["check", "--workspace", "ws-a", "--claims", "c.json", "--test", "false"])
        self.assertEqual(rc, 1)

    def test_check_fails_when_dg3_not_pass(self) -> None:
        self._stub([(0, "EVIDENCE EV-1-a exit=0"), (0, "EVIDENCE EV-2-b exit=0"), (2, "NEEDS_RESOLUTION")])
        self.assertEqual(close_task.main(["check", "--workspace", "ws-a", "--claims", "c.json", "--test", "true"]), 1)

    def test_finalize_appends_done_only_on_pass(self) -> None:
        self._stub([(1, "GOVERNANCE AUDIT FAILED")])
        self.assertEqual(close_task.main(["finalize", "--workspace", "ws-a", "--suffix", "sx", "--note", "n"]), 1)
        self.assertNotIn("DONE", self.prog.read_text(encoding="utf-8"))
        self._stub([(0, "GOVERNANCE AUDIT PASSED")])
        self.assertEqual(close_task.main(["finalize", "--workspace", "ws-a", "--suffix", "sx", "--note", "n", "--agent", "X"]), 0)
        lines = self.prog.read_text(encoding="utf-8").splitlines()
        self.assertEqual(len(lines), 2)
        self.assertTrue(lines[0].endswith("START sx"))
        self.assertRegex(lines[1], r"^- \[\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+\d{2}:\d{2}\] \[Agent:X\] DONE sx: n$")


if __name__ == "__main__":
    unittest.main()
