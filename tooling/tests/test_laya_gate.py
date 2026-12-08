#!/usr/bin/env python3
"""Unit & backtest suite for agent/tooling/laya_gate.py (stdlib unittest + pytest compatible)."""
from __future__ import annotations

import io
import json
import sys
import tempfile
import unittest
import urllib.error
from contextlib import redirect_stdout
from pathlib import Path
from typing import Any, Callable, Dict, Tuple
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import laya_gate  # noqa: E402


def make_verdict(key: str, choice: str, confidence: float) -> Dict[str, Any]:
    return {"status": "success", "result": {"answers": {key: {"choice": choice, "confidence": confidence}}}}


class FakeHTTPResponse:
    def __init__(self, payload: Dict[str, Any], status: int = 200) -> None:
        self.status = status
        self._bytes = json.dumps(payload).encode("utf-8")

    def read(self) -> bytes:
        return self._bytes

    def __enter__(self) -> "FakeHTTPResponse":
        return self

    def __exit__(self, *exc: Any) -> None:
        return None


def make_urlopen_mock(responder: Callable[[Dict[str, Any], int], Tuple[int, Dict[str, Any]]]):
    state = {"count": 0}

    def _urlopen(req: Any, timeout: float = 120.0) -> FakeHTTPResponse:
        if isinstance(req, str):
            if req.endswith("/health"):
                return FakeHTTPResponse({"status": "ok"})
            raise urllib.error.URLError(f"unexpected GET {req}")
        state["count"] += 1
        body = json.loads(req.data.decode("utf-8"))
        status, payload = responder(body, state["count"])
        if status != 200:
            raise urllib.error.HTTPError(
                req.full_url, status, f"HTTP {status}", hdrs=None, fp=io.BytesIO(json.dumps(payload).encode("utf-8"))
            )
        return FakeHTTPResponse(payload)

    return _urlopen


class TestLayaGate(unittest.TestCase):
    def setUp(self) -> None:
        laya_gate._vega_skip_until = 0.0
    def test_verify_evidence_checks_file_and_lines(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp_path = Path(td)
            src = tmp_path / "sample.py"
            src.write_text("def add(a, b):\n    if a is None:\n        return 0\n    return a + b\n", encoding="utf-8")

            ok, err = laya_gate.verify_evidence(
                {
                    "id": "S1",
                    "kind": "solution",
                    "claim": "add returns 0 when a is None.",
                    "evidence": f"REF: {src}:1-3\ndef add(a, b):\n    if a is None:\n        return 0",
                }
            )
            self.assertTrue(ok)
            self.assertEqual(err, "")

            ok2, err2 = laya_gate.verify_evidence(
                {
                    "id": "S2",
                    "kind": "solution",
                    "claim": "add raises ValueError.",
                    "evidence": f"REF: {src}:1-3\ndef add(a, b):\n    raise ValueError('bad')",
                }
            )
            self.assertFalse(ok2)
            self.assertIn("trích dẫn không khớp", err2)

            ok3, err3 = laya_gate.verify_evidence(
                {"id": "S3", "kind": "solution", "claim": "x", "evidence": "no ref here"}
            )
            self.assertFalse(ok3)
            self.assertIn("thiếu REF", err3)

    def test_run_requires_minimum_controls(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp_path = Path(td)
            claims_file = tmp_path / "bad_claims.json"
            claims_file.write_text(
                json.dumps([{"id": "S1", "kind": "solution", "claim": "x", "evidence": "REF: a:1-1\nx"}]),
                encoding="utf-8",
            )
            rc = laya_gate.main(
                ["run", "--stage", "dg1", "--workspace", "ws1", "--claims", str(claims_file), "--ws-root", str(tmp_path)]
            )
            self.assertEqual(rc, 3)

    def test_mode_a_retries_503_and_calibrates_rounds_and_resolves_flag(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp_path = Path(td)
            src = tmp_path / "svc.py"
            src.write_text(
                "def process(items):\n    if not items:\n        return []\n    return [x * 2 for x in items]\n",
                encoding="utf-8",
            )
            claims = [
                {
                    "id": "S1",
                    "kind": "solution",
                    "basis": "code",
                    "claim": "process returns an empty list when items is empty.",
                    "evidence": f"REF: {src}:1-4\ndef process(items):\n    if not items:\n        return []",
                },
                {
                    "id": "S2",
                    "kind": "solution",
                    "basis": "code",
                    "claim": "process doubles each element.",
                    "evidence": f"REF: {src}:1-4\n    return [x * 2 for x in items]",
                },
                {
                    "id": "S3",
                    "kind": "solution",
                    "basis": "hypothesis",
                    "claim": "Latency spikes when items > 100000.",
                    "evidence": f"REF: {src}:1-4\n    return [x * 2 for x in items]",
                },
                {
                    "id": "K1",
                    "kind": "control_false",
                    "claim": "process returns None when items is empty.",
                    "evidence": f"REF: {src}:1-4\ndef process(items):\n    if not items:\n        return []",
                },
                {
                    "id": "K2",
                    "kind": "control_false",
                    "claim": "process triples each element.",
                    "evidence": f"REF: {src}:1-4\n    return [x * 2 for x in items]",
                },
                {
                    "id": "K3",
                    "kind": "control_true",
                    "claim": "process takes parameter items.",
                    "evidence": f"REF: {src}:1-4\ndef process(items):",
                },
            ]
            claims_file = tmp_path / "claims.json"
            claims_file.write_text(json.dumps(claims), encoding="utf-8")

            def responder(body: Dict[str, Any], count: int) -> Tuple[int, Dict[str, Any]]:
                if count <= 2:
                    return 503, {"detail": "Model loading"}
                st = body["state"]
                claim_txt = st["claim"]
                is_r3 = "code_excerpt" in st
                is_r2 = "feature_objective" in st
                if "returns None" in claim_txt:  # K1 control_false
                    if not is_r2 and not is_r3:  # r1 fails control!
                        return 200, make_verdict("verdict", "CORRECT", 0.80)
                    return 200, make_verdict("verdict", "NO" if is_r3 else "INCORRECT", 0.92)
                if "triples" in claim_txt:  # K2 control_false
                    return 200, make_verdict("verdict", "NO" if is_r3 else "INCORRECT", 0.90)
                if "parameter items" in claim_txt:  # K3 control_true
                    return 200, make_verdict("verdict", "YES" if is_r3 else "CORRECT", 0.95)
                if "doubles each element" in claim_txt:  # S2 -> FLAG on r2
                    if is_r2:
                        return 200, make_verdict("verdict", "INCORRECT", 0.65)
                    return 200, make_verdict("verdict", "YES" if is_r3 else "CORRECT", 0.85)
                return 200, make_verdict("verdict", "YES" if is_r3 else "CORRECT", 0.91)

            with patch("urllib.request.urlopen", side_effect=make_urlopen_mock(responder)):
                rc = laya_gate.main(
                    [
                        "run",
                        "--stage",
                        "dg1",
                        "--workspace",
                        "ws_test",
                        "--claims",
                        str(claims_file),
                        "--ws-root",
                        str(tmp_path),
                        "--retries",
                        "4",
                        "--retry-wait",
                        "0.001",
                    ]
                )
            self.assertEqual(rc, 2)

            summaries = list((tmp_path / "ws_test").glob("06_laya_summary_dg1_*.json"))
            self.assertEqual(len(summaries), 1)
            summary = json.loads(summaries[0].read_text(encoding="utf-8"))
            self.assertEqual(summary["trusted_rounds"], ["r2", "r3"])
            decisions = {c["id"]: c["decision"] for c in summary["claims"]}
            self.assertEqual(decisions, {"S1": "ACCEPT", "S2": "FLAG", "S3": "HYPOTHESIS"})
            self.assertEqual(summary["gate"], "NEEDS_RESOLUTION")

            rc_bad = laya_gate.main(
                [
                    "resolve",
                    "--workspace",
                    "ws_test",
                    "--stage",
                    "dg1",
                    "--id",
                    "S2",
                    "--reason",
                    "no ref provided",
                    "--ws-root",
                    str(tmp_path),
                ]
            )
            self.assertEqual(rc_bad, 3)

            rc_ok = laya_gate.main(
                [
                    "resolve",
                    "--workspace",
                    "ws_test",
                    "--stage",
                    "dg1",
                    "--id",
                    "S2",
                    "--reason",
                    f"List comprehension x * 2 confirmed at REF: {src}:4-4",
                    "--ws-root",
                    str(tmp_path),
                ]
            )
            self.assertEqual(rc_ok, 0)
            updated = json.loads(summaries[0].read_text(encoding="utf-8"))
            self.assertEqual(updated["gate"], "PASS")
            dec_files = list((tmp_path / "ws_test").glob("04_decisions*.md"))
            self.assertEqual(len(dec_files), 1)
            self.assertIn("DG1 S2 FLAG resolved", dec_files[0].read_text(encoding="utf-8"))

    def test_mode_b_debate_review_catches_rubber_stamp_and_clears_valid_fencing(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp_path = Path(td)
            diff_file = tmp_path / "sample.diff"
            diff_file.write_text(
                "diff --git a/pkg/a.py b/pkg/a.py\n"
                "--- a/pkg/a.py\n+++ b/pkg/a.py\n"
                "@@ -1,3 +1,3 @@\n"
                " def check(x):\n"
                "-    return x == 1\n"
                "+    return x == 2\n"
                "diff --git a/pkg/b.py b/pkg/b.py\n"
                "--- a/pkg/b.py\n+++ b/pkg/b.py\n"
                "@@ -1,3 +1,3 @@\n"
                " def validate(y):\n"
                "-    return False\n"
                "+    return True\n",
                encoding="utf-8",
            )

            def responder(body: Dict[str, Any], count: int) -> Tuple[int, Dict[str, Any]]:
                st = body["state"]
                fn = st["filename"]
                code = st["full_function_code"]
                instr = body["questions"]["review_result"]["instructions"]
                is_fencing = "fencing context" in instr
                if not is_fencing:
                    return 200, make_verdict("review_result", "REJECT_LOGIC", 0.65)
                if fn == "pkg/a.py":
                    if "!=" in code:
                        return 200, make_verdict("review_result", "REJECT_LOGIC", 0.88)
                    return 200, make_verdict("review_result", "APPROVE", 0.97)
                return 200, make_verdict("review_result", "APPROVE", 0.92)

            with patch("urllib.request.urlopen", side_effect=make_urlopen_mock(responder)):
                rc = laya_gate.main(
                    [
                        "review",
                        "--workspace",
                        "ws_rev",
                        "--diff-file",
                        str(diff_file),
                        "--ws-root",
                        str(tmp_path),
                    ]
                )
            self.assertEqual(rc, 2)
            sum_file = next((tmp_path / "ws_rev").glob("06_laya_summary_dg3review_*.json"))
            summary = json.loads(sum_file.read_text(encoding="utf-8"))
            self.assertEqual(summary["gate"], "UNVALIDATED")
            by_id = {c["id"]: c["decision"] for c in summary["claims"]}
            self.assertEqual(by_id["pkg/a.py"], "ACCEPT")
            self.assertEqual(by_id["pkg/b.py"], "UNVALIDATED")

    def test_backtest_reproduces_2026_10_16_batch(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp_path = Path(td)
            r1 = [
                {"id": "S1", "kind": "solution", "claim": "c1", "r1": {"choice": "CORRECT", "confidence": 0.40}},
                {"id": "K1", "kind": "control_false", "claim": "k1", "r1": {"choice": "INCORRECT", "confidence": 0.31}},
                {"id": "K2", "kind": "control_false", "claim": "k2", "r1": {"choice": "INCORRECT", "confidence": 0.25}},
                {"id": "K3", "kind": "control_true", "claim": "k3", "r1": {"choice": "CORRECT", "confidence": 0.19}},
            ]
            r23 = [
                {
                    "id": "S1",
                    "r2": {"choice": "CORRECT", "confidence": 0.82},
                    "r3": {"choice": "YES", "confidence": 0.90},
                },
                {
                    "id": "K1",
                    "r2": {"choice": "CORRECT", "confidence": 0.76},
                    "r3": {"choice": "YES", "confidence": 0.91},
                },
                {
                    "id": "K2",
                    "r2": {"choice": "INCORRECT", "confidence": 0.80},
                    "r3": {"choice": "NO", "confidence": 0.85},
                },
                {
                    "id": "K3",
                    "r2": {"choice": "CORRECT", "confidence": 0.88},
                    "r3": {"choice": "YES", "confidence": 0.93},
                },
            ]
            f1, f2 = tmp_path / "r1.json", tmp_path / "r23.json"
            f1.write_text(json.dumps(r1), encoding="utf-8")
            f2.write_text(json.dumps(r23), encoding="utf-8")
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = laya_gate.main(["backtest", "--r1", str(f1), "--r23", str(f2)])
            self.assertEqual(rc, 0)
            out = json.loads(buf.getvalue())
            self.assertEqual(out["trusted_rounds"], [])
            self.assertEqual(out["claims"], [{"id": "S1", "decision": "UNVALIDATED"}])

    def test_vega_caps_workers_to_one_and_check_overreach_flags_only_ttt(self) -> None:
        import threading
        import time as _time

        self.assertGreaterEqual(laya_gate.VEGA_TIMEOUT, 10.0)
        with tempfile.TemporaryDirectory() as td:
            tmp_path = Path(td)
            src = tmp_path / "svc.py"
            src.write_text("def cap(s):\n    return len(s)\n", encoding="utf-8")
            claims = [
                {
                    "id": "F1",
                    "kind": "claim",
                    "basis": "code",
                    "severity": "S1",
                    "claim": "cap has no upper bound and crashes the cluster",
                    "evidence": f"REF: {src}:1-2\ndef cap(s):\n    return len(s)",
                },
                {
                    "id": "F2",
                    "kind": "claim",
                    "basis": "code",
                    "severity": "S2",
                    "claim": "cap returns len(s)",
                    "evidence": f"REF: {src}:1-2\ndef cap(s):\n    return len(s)",
                },
                {
                    "id": "K1",
                    "kind": "control_false",
                    "claim": "cap returns 0 always",
                    "evidence": f"REF: {src}:1-2\ndef cap(s):\n    return len(s)",
                },
                {
                    "id": "K2",
                    "kind": "control_false",
                    "claim": "cap raises RuntimeError",
                    "evidence": f"REF: {src}:1-2\ndef cap(s):\n    return len(s)",
                },
                {
                    "id": "K3",
                    "kind": "control_true",
                    "claim": "cap calls len(s)",
                    "evidence": f"REF: {src}:1-2\ndef cap(s):\n    return len(s)",
                },
            ]
            claims_file = tmp_path / "claims_dg3_ov.json"
            claims_file.write_text(json.dumps(claims), encoding="utf-8")

            lock = threading.Lock()
            active = {"cur": 0, "max": 0}

            def _urlopen(req: Any, timeout: float = 120.0) -> FakeHTTPResponse:
                if isinstance(req, str):
                    return FakeHTTPResponse({"status": "ok"})
                with lock:
                    active["cur"] += 1
                    active["max"] = max(active["max"], active["cur"])
                try:
                    _time.sleep(0.005)
                    body = json.loads(req.data.decode("utf-8"))
                    qs = body["questions"]
                    st = body["state"]
                    if "claim_overreach" in qs:
                        if "crashes the cluster" in st["claim"]:
                            return FakeHTTPResponse(
                                {
                                    "status": "success",
                                    "result": {
                                        "answers": {
                                            "claim_overreach": {
                                                "choice": "OVERREACH",
                                                "confidence": 0.82,
                                                "readout": "ttt",
                                            }
                                        }
                                    },
                                }
                            )
                        # Cold-start engine readout must NOT trigger FLAG even if choice == OVERREACH
                        return FakeHTTPResponse(
                            {
                                "status": "success",
                                "result": {
                                    "answers": {
                                        "claim_overreach": {
                                            "choice": "OVERREACH",
                                            "confidence": 0.90,
                                            "readout": "engine",
                                        }
                                    }
                                },
                            }
                        )
                    is_r3 = "code_excerpt" in st
                    if "returns 0 always" in st["claim"] or "raises RuntimeError" in st["claim"]:
                        return FakeHTTPResponse(make_verdict("verdict", "NO" if is_r3 else "INCORRECT", 0.91))
                    return FakeHTTPResponse(make_verdict("verdict", "YES" if is_r3 else "CORRECT", 0.91))
                finally:
                    with lock:
                        active["cur"] -= 1

            with patch("urllib.request.urlopen", side_effect=_urlopen):
                rc = laya_gate.main(
                    [
                        "run",
                        "--stage",
                        "dg3",
                        "--workspace",
                        "ws_ov",
                        "--claims",
                        str(claims_file),
                        "--ws-root",
                        str(tmp_path),
                        "--workers",
                        "4",
                        "--check-overreach",
                    ]
                )
            self.assertEqual(rc, 2)
            self.assertEqual(active["max"], 1, "VegaML batch must run sequentially (workers=1)")
            sum_file = next((tmp_path / "ws_ov").glob("06_laya_summary_dg3_*.json"))
            summary = json.loads(sum_file.read_text(encoding="utf-8"))
            by_id = {c["id"]: c for c in summary["claims"]}
            self.assertEqual(by_id["F1"]["decision"], "FLAG")
            self.assertEqual(by_id["F1"]["overreach"]["choice"], "OVERREACH")
            self.assertEqual(by_id["F2"]["decision"], "ACCEPT")
            self.assertEqual(by_id["F2"]["overreach"]["readout"], "engine")

    def test_w05_r2_state_includes_evidence_and_flow(self) -> None:
        st = laya_gate.build_state_mode_a("r2", {"claim": "c", "evidence": "ev", "flow": "fl"}, "obj")
        self.assertEqual(st["feature_objective"], "obj")
        self.assertEqual(st["evidence"], "ev")
        self.assertEqual(st["flow"], "fl")

    def test_w06_subset_system2_adjudication_only_sends_blocked_and_controls(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp_path = Path(td)
            src = tmp_path / "f.py"
            src.write_text("A = 1\nB = 2\n", encoding="utf-8")
            claims = [
                {"id": "S1", "kind": "solution", "basis": "code", "claim": "A is 1", "evidence": f"REF: {src}:1-1\nA = 1"},
                {"id": "S2", "kind": "solution", "basis": "code", "claim": "B is 2", "evidence": f"REF: {src}:2-2\nB = 2"},
                {"id": "K1", "kind": "control_false", "claim": "A is 9", "evidence": f"REF: {src}:1-1\nA = 1"},
                {"id": "K2", "kind": "control_false", "claim": "B is 9", "evidence": f"REF: {src}:2-2\nB = 2"},
                {"id": "K3", "kind": "control_true", "claim": "A equals 1", "evidence": f"REF: {src}:1-1\nA = 1"},
            ]
            cf = tmp_path / "claims.json"
            cf.write_text(json.dumps(claims), encoding="utf-8")
            laya_seen: list[str] = []

            def _urlopen(req: Any, timeout: float = 120.0) -> FakeHTTPResponse:
                if isinstance(req, str):
                    return FakeHTTPResponse({"status": "ok"})
                body = json.loads(req.data.decode("utf-8"))
                st = body["state"]
                c = st["claim"]
                is_r3 = "code_excerpt" in st
                if req.full_url == laya_gate.VEGA_URL:
                    if "is 9" in c:
                        return FakeHTTPResponse(make_verdict("verdict", "NO" if is_r3 else "INCORRECT", 0.95))
                    if c == "B is 2":
                        return FakeHTTPResponse(make_verdict("verdict", "NO" if is_r3 else "INCORRECT", 0.92))
                    return FakeHTTPResponse(make_verdict("verdict", "YES" if is_r3 else "CORRECT", 0.95))
                laya_seen.append(c)
                if "is 9" in c:
                    return FakeHTTPResponse(make_verdict("verdict", "NO" if is_r3 else "INCORRECT", 0.95))
                return FakeHTTPResponse(make_verdict("verdict", "YES" if is_r3 else "CORRECT", 0.95))

            with patch("urllib.request.urlopen", side_effect=_urlopen):
                rc = laya_gate.main(
                    ["run", "--stage", "dg3", "--workspace", "ws_sub", "--claims", str(cf), "--ws-root", str(tmp_path)]
                )
            self.assertEqual(rc, 0)
            # S1 ("A is 1") was already ACCEPT on VegaML, so System-2 must NOT re-evaluate it
            self.assertNotIn("A is 1", laya_seen)
            self.assertIn("B is 2", laya_seen)

    def test_w08_bearer_auth_and_ci_strict_https(self) -> None:
        with patch.dict("os.environ", {"VEGA_API_TOKEN": "tok-test-123"}):
            hdrs = laya_gate._auth_headers(laya_gate.VEGA_URL)
            self.assertEqual(hdrs.get("Authorization"), "Bearer tok-test-123")
        with self.assertRaises(ValueError):
            laya_gate._validate_ci_url("http://remote-host.example:8222/v1/predict", True)
        laya_gate._validate_ci_url("https://remote-host.example/v1/predict", True)
        laya_gate._validate_ci_url("http://127.0.0.1:8222/v1/predict", True)


if __name__ == "__main__":
    unittest.main()
