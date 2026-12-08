"""Tests for: laya_gate Vega-primary/Laya-fallback routing, hard_negative_feedback, evidence_run hook.

Real local HTTP servers (no mocks of our own code), isolated temp workspaces, no writes to live data.
"""
import contextlib
import io
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

AGENT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AGENT_ROOT / "tooling"))

import hard_negative_feedback as hnf  # noqa: E402
import laya_gate  # noqa: E402


class _Srv(BaseHTTPRequestHandler):
    """Fake decision sidecar: /health 200, records every POST body."""
    posts = []
    health = 200

    def log_message(self, *a):
        pass

    def do_GET(self):
        self.send_response(self.health if self.path == "/health" else 404)
        self.end_headers()
        self.wfile.write(b"{}")

    def do_POST(self):
        n = int(self.headers.get("Content-Length", 0))
        body = json.loads(self.rfile.read(n) or b"{}")
        _Srv.posts.append((self.path, body))
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps({"ok": True, "result": {"answers": {"verdict": {"choice": "CORRECT", "confidence": 0.9}}}}).encode())


def _start():
    srv = ThreadingHTTPServer(("127.0.0.1", 0), _Srv)
    Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}"


def _stop_server(srv: ThreadingHTTPServer) -> None:
    srv.shutdown()
    srv.server_close()


class TestResolveGateUrl(unittest.TestCase):
    def setUp(self):
        _Srv.posts.clear()
        _Srv.health = 200
        self.srv, self.base = _start()
        self.orig = (laya_gate.VEGA_URL, laya_gate.LAYA_FALLBACK_URL)

    def tearDown(self):
        _stop_server(self.srv)
        laya_gate.VEGA_URL, laya_gate.LAYA_FALLBACK_URL = self.orig

    def test_explicit_url_wins(self):
        self.assertEqual(laya_gate.resolve_gate_url("http://x/v1/predict"), "http://x/v1/predict")

    def test_vega_healthy_is_primary(self):
        laya_gate.VEGA_URL = self.base + "/v1/predict"
        laya_gate.LAYA_FALLBACK_URL = "http://127.0.0.1:1/v1/predict"
        self.assertEqual(laya_gate.resolve_gate_url(None), self.base + "/v1/predict")

    def test_vega_down_falls_back_to_laya_with_warning(self):
        laya_gate.VEGA_URL = "http://127.0.0.1:1/v1/predict"  # nothing listens
        laya_gate.LAYA_FALLBACK_URL = self.base + "/v1/predict"
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            got = laya_gate.resolve_gate_url(None)
        self.assertEqual(got, self.base + "/v1/predict")
        self.assertIn("GATE_FALLBACK", err.getvalue())

    def test_post_laya_sends_mode(self):
        laya_gate.post_laya(self.base + "/v1/predict", {"claim": "x"}, {"verdict": {"type": "choice"}}, retries=0)
        path, body = _Srv.posts[-1]
        self.assertEqual(path, "/v1/predict")
        self.assertEqual(body["mode"], laya_gate.GATE_MODE)
        self.assertEqual(body["state"], {"claim": "x"})


class _SlowSrv(BaseHTTPRequestHandler):
    """Vega with a hung /v1/predict: /health 200 but POST does not answer within the fail-fast window."""
    slow_posts = 0

    def log_message(self, *a):
        pass

    def do_GET(self):
        self.send_response(200)
        self.end_headers()

    def do_POST(self):
        _SlowSrv.slow_posts += 1
        time.sleep(2.5)


class TestFailFastFallback(unittest.TestCase):
    def setUp(self):
        _Srv.posts.clear()
        _SlowSrv.slow_posts = 0
        self.slow = ThreadingHTTPServer(("127.0.0.1", 0), _SlowSrv)
        Thread(target=self.slow.serve_forever, daemon=True).start()
        self.fast, self.fast_base = _start()
        self.slow_url = f"http://127.0.0.1:{self.slow.server_address[1]}/v1/predict"
        self.orig = (laya_gate.VEGA_URL, laya_gate.LAYA_FALLBACK_URL, laya_gate.VEGA_TIMEOUT,
                     laya_gate.VEGA_COOLDOWN, laya_gate._vega_skip_until)
        laya_gate.VEGA_URL = self.slow_url
        laya_gate.LAYA_FALLBACK_URL = self.fast_base + "/v1/predict"
        laya_gate.VEGA_TIMEOUT = 0.5
        laya_gate.VEGA_COOLDOWN = 60.0
        laya_gate._vega_skip_until = 0.0

    def tearDown(self):
        _stop_server(self.slow)
        _stop_server(self.fast)
        (laya_gate.VEGA_URL, laya_gate.LAYA_FALLBACK_URL, laya_gate.VEGA_TIMEOUT,
         laya_gate.VEGA_COOLDOWN, laya_gate._vega_skip_until) = self.orig

    def _post(self):
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            t = time.monotonic()
            raw = laya_gate.post_laya(self.slow_url, {"claim": "x"}, {"verdict": {"type": "choice"}}, retries=6, retry_wait=5.0)
        return raw, time.monotonic() - t, err.getvalue()

    def test_hung_vega_falls_to_laya_without_retry(self):
        raw, took, err = self._post()
        self.assertTrue(raw["ok"])
        self.assertLess(took, 2.0)
        self.assertEqual(_SlowSrv.slow_posts, 1)
        self.assertIn("GATE_FALLBACK", err)
        self.assertEqual(len(_Srv.posts), 1)

    def test_cooldown_skips_vega_on_next_call(self):
        self._post()
        raw, took, _ = self._post()
        self.assertTrue(raw["ok"])
        self.assertLess(took, 0.4)
        self.assertEqual(_SlowSrv.slow_posts, 1)

    def test_healthy_vega_does_not_touch_laya(self):
        laya_gate.VEGA_URL = self.fast_base + "/v1/predict"
        laya_gate.LAYA_FALLBACK_URL = self.slow_url
        raw = laya_gate.post_laya(laya_gate.VEGA_URL, {"claim": "x"}, {"verdict": {"type": "choice"}}, retries=0)
        self.assertTrue(raw["ok"])
        self.assertEqual(_SlowSrv.slow_posts, 0)

    def test_explicit_url_keeps_old_timeout_path(self):
        laya_gate.VEGA_URL = "http://127.0.0.1:1/v1/predict"
        raw = laya_gate.post_laya(self.fast_base + "/v1/predict", {"claim": "x"}, {"verdict": {"type": "choice"}}, retries=0)
        self.assertTrue(raw["ok"])

    def test_cold_to_warm_timeout_and_tight_override(self):
        orig_warm = laya_gate._vega_warm
        try:
            laya_gate._vega_warm = False
            laya_gate.VEGA_TIMEOUT = 12.0
            self.assertEqual(laya_gate._vega_call_timeout(), 30.0)
            laya_gate.VEGA_TIMEOUT = 0.5
            self.assertEqual(laya_gate._vega_call_timeout(), 1.25)
            laya_gate.VEGA_URL = self.fast_base + "/v1/predict"
            laya_gate.LAYA_FALLBACK_URL = self.slow_url
            laya_gate.post_laya(laya_gate.VEGA_URL, {"claim": "x"}, {"verdict": {"type": "choice"}}, retries=0)
            self.assertTrue(laya_gate._vega_warm)
            laya_gate.VEGA_TIMEOUT = 12.0
            self.assertEqual(laya_gate._vega_call_timeout(), 12.0)
        finally:
            laya_gate._vega_warm = orig_warm

    def test_concurrent_post_laya_serializes_vega_and_single_fallback(self):
        from concurrent.futures import ThreadPoolExecutor

        orig_warm = laya_gate._vega_warm
        laya_gate._vega_warm = False
        err = io.StringIO()
        try:
            with contextlib.redirect_stderr(err), ThreadPoolExecutor(max_workers=3) as pool:
                futs = [
                    pool.submit(
                        laya_gate.post_laya,
                        self.slow_url,
                        {"claim": f"c{i}"},
                        {"verdict": {"type": "choice"}},
                        6,
                        5.0,
                    )
                    for i in range(3)
                ]
                results = [f.result() for f in futs]
            self.assertTrue(all(r["ok"] for r in results))
            self.assertEqual(_SlowSrv.slow_posts, 1)
            self.assertEqual(len(_Srv.posts), 3)
            self.assertEqual(err.getvalue().count("GATE_FALLBACK"), 1)
        finally:
            laya_gate._vega_warm = orig_warm


class TestHardNegativeFeedback(unittest.TestCase):
    def setUp(self):
        _Srv.posts.clear()
        self.srv, self.base = _start()
        self.tmp = tempfile.TemporaryDirectory()
        self.ws = Path(self.tmp.name) / "ws"
        self.ws.mkdir()
        raw = self.ws / "06_laya_raw_dg1_20260101T000000.json"
        raw.write_text(json.dumps([
            {"id": "S1", "kind": "solution", "claim": "a", "evidence": "REF: f.py:1-1\nx=1", "flow": "fl"},
            {"id": "S2", "kind": "solution", "claim": "b", "evidence": "REF: f.py:2-2\ny=2"},
            {"id": "K1", "kind": "control_true", "claim": "c", "evidence": "e"},
        ]), encoding="utf-8")
        (self.ws / "06_laya_summary_dg1_20260101T000000.json").write_text(json.dumps({
            "stage": "dg1", "raw_file": str(raw), "gate": "PASS",
            "claims": [{"id": "S1", "kind": "solution", "claim": "a", "decision": "ACCEPT"},
                       {"id": "S2", "kind": "solution", "claim": "b", "decision": "FLAG"},
                       {"id": "K1", "kind": "control_true", "claim": "c", "decision": "ACCEPT"}],
        }), encoding="utf-8")

    def tearDown(self):
        _stop_server(self.srv)
        self.tmp.cleanup()

    def test_collect_only_accept_non_control(self):
        items = hnf.collect_hard_negatives(self.ws, "EV-1")
        self.assertEqual(len(items), 1)
        it = items[0]
        self.assertEqual(it["task_id"], "EV-1:S1")
        self.assertEqual(it["stage"], hnf.STAGE)
        self.assertEqual(it["labels"], {"verdict": "INCORRECT"})
        self.assertFalse(it["auto_fit"])
        self.assertEqual(it["state"], {"claim": "a", "evidence": "REF: f.py:1-1\nx=1", "flow": "fl"})

    def test_empty_workspace_yields_nothing(self):
        with tempfile.TemporaryDirectory() as td:
            self.assertEqual(hnf.collect_hard_negatives(Path(td), "EV-0"), [])
            self.assertEqual(hnf.feed_runtime_fail(Path(td), "EV-0", self.base + "/f")["candidates"], 0)

    def test_disabled_by_default(self):
        res = hnf.feed_runtime_fail(self.ws, "EV-OFF", self.base + "/v1/systemone/feedback")
        self.assertEqual((res["candidates"], res["sent"], res.get("skipped")), (0, 0, "disabled_by_default"))

    def test_post_sends_and_counts(self):
        res = hnf.feed_runtime_fail(self.ws, "EV-2", self.base + "/v1/systemone/feedback", enabled=True)
        self.assertEqual((res["candidates"], res["sent"], res["error"]), (1, 1, ""))
        path, body = _Srv.posts[-1]
        self.assertEqual(path, "/v1/systemone/feedback")
        self.assertEqual(body["labels"], {"verdict": "INCORRECT"})

    def test_sidecar_down_is_fail_soft(self):
        res = hnf.feed_runtime_fail(self.ws, "EV-3", "http://127.0.0.1:1/f", enabled=True)
        self.assertEqual((res["candidates"], res["sent"]), (1, 0))
        self.assertTrue(res["error"])

    def test_evidence_run_attaches_hard_negatives_on_fail_only(self):
        env = dict(
            os.environ,
            VEGA_FEEDBACK_URL=self.base + "/v1/systemone/feedback",
            VEGA_HARD_NEGATIVE_ENABLED="1",
        )
        cmd = [sys.executable, str(AGENT_ROOT / "tooling" / "evidence_run.py"), "--workspace", "ws",
               "--kind", "unit", "--ws-root", str(self.ws.parent), "--cwd", self.tmp.name, "--"]
        ok = subprocess.run(cmd + ["true"], capture_output=True, text=True, env=env)
        self.assertEqual(ok.returncode, 0, ok.stderr)
        bad = subprocess.run(cmd + ["false"], capture_output=True, text=True, env=env)
        self.assertEqual(bad.returncode, 1, "exit code must be preserved")
        recs = sorted((self.ws / "06_evidence").glob("EV-*.json"), key=lambda p: p.stat().st_mtime)
        self.assertEqual(len(recs), 2)
        ok_rec, bad_rec = (json.loads(p.read_text(encoding="utf-8")) for p in recs)
        self.assertNotIn("hard_negatives", ok_rec)
        self.assertEqual(bad_rec["hard_negatives"]["sent"], 1)


class TestGateCalibrationAndPoisonGuard(unittest.TestCase):
    def test_01_control_shorthand_file_lines_populated_and_empty_rejected(self):
        with tempfile.TemporaryDirectory() as td:
            td_p = Path(td)
            src = td_p / "mod.py"
            src.write_text("def add(a, b):\n    return a + b\n", encoding="utf-8")

            # Empty control evidence (neither evidence nor file+lines) -> exit 3
            bad_claims = td_p / "bad_claims.json"
            bad_claims.write_text(json.dumps([
                {"id": "S-1", "kind": "solution", "claim": "ok", "file": str(src), "lines": "1-2"},
                {"id": "CF-1", "kind": "control_false", "claim": "f1"},
                {"id": "CF-2", "kind": "control_false", "claim": "f2"},
                {"id": "CT-1", "kind": "control_true", "claim": "t1"},
            ]), encoding="utf-8")

            seen_states = []

            class _CalHandler(BaseHTTPRequestHandler):
                def log_message(self, *a):
                    pass

                def do_POST(self):
                    body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                    q_map = body["questions"]
                    q_key, q_spec = next(iter(q_map.items()))
                    seen_states.append((q_key, body.get("mode"), body["state"]))
                    opts = list((q_spec.get("criteria") or {}).keys())
                    is_false = "FALSE_TAG" in body["state"].get("claim", "")
                    choice = opts[1] if is_false else opts[0]
                    out = {"result": {"answers": {q_key: {"choice": choice, "confidence": 0.92}}}}
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.end_headers()
                    self.wfile.write(json.dumps(out).encode())

            srv = ThreadingHTTPServer(("127.0.0.1", 0), _CalHandler)
            Thread(target=srv.serve_forever, daemon=True).start()
            url = f"http://127.0.0.1:{srv.server_address[1]}/v1/predict"
            try:
                import argparse
                rc_bad = laya_gate.cmd_run(argparse.Namespace(
                    stage="dg1", workspace="ws1", claims=str(bad_claims), objective="obj",
                    url=url, ws_root=str(td_p), retries=0, retry_wait=0.1, workers=1,
                ))
                self.assertEqual(rc_bad, 3)

                good_claims = td_p / "good_claims.json"
                good_claims.write_text(json.dumps([
                    {"id": "S-1", "kind": "solution", "claim": "adds a and b", "file": str(src), "lines": "1-2"},
                    {"id": "CF-1", "kind": "control_false", "claim": "FALSE_TAG 1", "file": str(src), "lines": "1-2"},
                    {"id": "CF-2", "kind": "control_false", "claim": "FALSE_TAG 2", "file": str(src), "lines": "1-2"},
                    {"id": "CT-1", "kind": "control_true", "claim": "defines add", "file": str(src), "lines": "1-2"},
                ]), encoding="utf-8")
                rc_ok = laya_gate.cmd_run(argparse.Namespace(
                    stage="dg1", workspace="ws1", claims=str(good_claims), objective="obj",
                    url=url, ws_root=str(td_p), retries=0, retry_wait=0.1, workers=1,
                ))
                self.assertEqual(rc_ok, 0)
                # Every round of every claim (including controls!) must have non-empty code excerpt/evidence
                for q_key, md, st in seen_states:
                    self.assertEqual(q_key, "verdict")
                    ev_txt = st.get("evidence") or st.get("diff_lines") or st.get("code_excerpt") or ""
                    self.assertIn("return a + b", ev_txt, f"empty evidence sent for {q_key}/{md}: {st}")
                    # r1 sends mode="auto" (TTT head); r2 (now carrying "evidence" + "feature_objective") and r3 use mode="engine"
                    is_r1 = "evidence" in st and "feature_objective" not in st
                    expected_mode = "auto" if is_r1 else "engine"
                    self.assertEqual(md, expected_mode)
            finally:
                _stop_server(srv)

    def test_02_unvalidated_claims_never_pass_gate_and_vega_uncalibrated_falls_back_to_laya(self):
        # Rubber-stamp server: answers first option at 0.99 for everything -> trusted_rounds == []
        class _RubberSrv(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_GET(self):
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b'{"status": "ok"}')

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                q_key, q_spec = next(iter(body["questions"].items()))
                first = next(iter((q_spec.get("criteria") or {"CORRECT": ""}).keys()))
                out = {"result": {"answers": {q_key: {"choice": first, "confidence": 0.99}}}}
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps(out).encode())

        class _SmartLayaSrv(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                q_key, q_spec = next(iter(body["questions"].items()))
                opts = list((q_spec.get("criteria") or {}).keys())
                choice = opts[1] if "FALSE_TAG" in body["state"].get("claim", "") else opts[0]
                out = {"result": {"answers": {q_key: {"choice": choice, "confidence": 0.91}}}}
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps(out).encode())

        rub = ThreadingHTTPServer(("127.0.0.1", 0), _RubberSrv)
        smart = ThreadingHTTPServer(("127.0.0.1", 0), _SmartLayaSrv)
        Thread(target=rub.serve_forever, daemon=True).start()
        Thread(target=smart.serve_forever, daemon=True).start()
        rub_url = f"http://127.0.0.1:{rub.server_address[1]}/v1/predict"
        smart_url = f"http://127.0.0.1:{smart.server_address[1]}/v1/predict"
        orig = (laya_gate.VEGA_URL, laya_gate.LAYA_FALLBACK_URL, laya_gate._vega_skip_until)
        try:
            with tempfile.TemporaryDirectory() as td:
                td_p = Path(td)
                src = td_p / "m.py"
                src.write_text("x = 42\n", encoding="utf-8")
                cf = td_p / "c.json"
                cf.write_text(json.dumps([
                    {"id": "S-1", "kind": "solution", "claim": "sets x", "file": str(src), "lines": "1-1"},
                    {"id": "CF-1", "kind": "control_false", "claim": "FALSE_TAG 1", "file": str(src), "lines": "1-1"},
                    {"id": "CF-2", "kind": "control_false", "claim": "FALSE_TAG 2", "file": str(src), "lines": "1-1"},
                    {"id": "CT-1", "kind": "control_true", "claim": "x is 42", "file": str(src), "lines": "1-1"},
                ]), encoding="utf-8")
                import argparse
                # 1. Explicit rubber-stamp URL -> trusted_rounds=[], gate="UNVALIDATED", exit=2 (NOT PASS!)
                rc_unval = laya_gate.cmd_run(argparse.Namespace(
                    stage="dg3", workspace="ws_u", claims=str(cf), objective="obj",
                    url=rub_url, ws_root=str(td_p), retries=0, retry_wait=0.1, workers=1,
                ))
                self.assertEqual(rc_unval, 2)
                s_files = sorted((td_p / "ws_u").glob("06_laya_summary_dg3_*.json"))
                self.assertEqual(json.loads(s_files[-1].read_text())["gate"], "UNVALIDATED")

                # 2. Primary Vega uncalibrated (trusted_rounds=[]) -> auto-fallback to smart Laya -> PASS (exit=0)
                laya_gate.VEGA_URL = rub_url
                laya_gate.LAYA_FALLBACK_URL = smart_url
                laya_gate._vega_skip_until = 0.0
                rc_fb = laya_gate.cmd_run(argparse.Namespace(
                    stage="dg3", workspace="ws_fb", claims=str(cf), objective="obj",
                    url=None, ws_root=str(td_p), retries=0, retry_wait=0.1, workers=1,
                ))
                self.assertEqual(rc_fb, 0)
                fb_doc = json.loads(sorted((td_p / "ws_fb").glob("06_laya_summary_dg3_*.json"))[-1].read_text())
                self.assertEqual(fb_doc["gate"], "PASS")
                self.assertEqual(fb_doc["engine_url"], smart_url)

                # 3. Genuinely false real claim escalated to Laya MUST still be BLOCK (exit=2)
                cf_false = td_p / "c_false.json"
                cf_false.write_text(json.dumps([
                    {"id": "S-1", "kind": "solution", "claim": "FALSE_TAG real bug", "file": str(src), "lines": "1-1"},
                    {"id": "CF-1", "kind": "control_false", "claim": "FALSE_TAG 1", "file": str(src), "lines": "1-1"},
                    {"id": "CF-2", "kind": "control_false", "claim": "FALSE_TAG 2", "file": str(src), "lines": "1-1"},
                    {"id": "CT-1", "kind": "control_true", "claim": "x is 42", "file": str(src), "lines": "1-1"},
                ]), encoding="utf-8")
                rc_blk = laya_gate.cmd_run(argparse.Namespace(
                    stage="dg3", workspace="ws_blk", claims=str(cf_false), objective="obj",
                    url=None, ws_root=str(td_p), retries=0, retry_wait=0.1, workers=1,
                ))
                self.assertEqual(rc_blk, 2)
                blk_doc = json.loads(sorted((td_p / "ws_blk").glob("06_laya_summary_dg3_*.json"))[-1].read_text())
                self.assertEqual(blk_doc["gate"], "BLOCK")
        finally:
            laya_gate.VEGA_URL, laya_gate.LAYA_FALLBACK_URL, laya_gate._vega_skip_until = orig
            _stop_server(rub)
            _stop_server(smart)

    def test_03_health_busy_triggers_fallback_and_evidence_poison_guards(self):
        class _BusySrv(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_GET(self):
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b'{"status": "busy", "busy": true}')

        busy = ThreadingHTTPServer(("127.0.0.1", 0), _BusySrv)
        Thread(target=busy.serve_forever, daemon=True).start()
        try:
            busy_url = f"http://127.0.0.1:{busy.server_address[1]}/v1/predict"
            self.assertFalse(laya_gate._health_ok(busy_url))
        finally:
            _stop_server(busy)

        # Poison guards in evidence_run.py: --expect-fail, exit=2 (shell syntax), and external /tmp cwd
        _Srv.posts.clear()
        srv, base = _start()
        try:
            with tempfile.TemporaryDirectory(dir=str(AGENT_ROOT / "memory")) as ws_parent:
                ws = Path(ws_parent) / "ws_pg"
                ws.mkdir()
                raw = ws / "06_laya_raw_dg1_20260101T000000.json"
                raw.write_text(json.dumps([{"id": "S1", "kind": "solution", "claim": "a", "evidence": "REF: f.py:1-1\nx=1"}]), encoding="utf-8")
                (ws / "06_laya_summary_dg1_20260101T000000.json").write_text(json.dumps({
                    "stage": "dg1", "raw_file": str(raw), "gate": "PASS",
                    "claims": [{"id": "S1", "kind": "solution", "claim": "a", "decision": "ACCEPT"}],
                }), encoding="utf-8")
                env = dict(os.environ, VEGA_FEEDBACK_URL=base + "/v1/systemone/feedback")
                base_cmd = [sys.executable, str(AGENT_ROOT / "tooling" / "evidence_run.py"),
                            "--workspace", "ws_pg", "--kind", "unit", "--ws-root", ws_parent]
                # (a) --expect-fail -> exit 1 preserved, 0 feedback posts
                r1 = subprocess.run(base_cmd + ["--expect-fail", "--cwd", str(AGENT_ROOT), "--", "false"], capture_output=True, text=True, env=env)
                self.assertEqual(r1.returncode, 1)
                # (b) exit=2 (shell misuse) -> 0 feedback posts
                r2 = subprocess.run(base_cmd + ["--cwd", str(AGENT_ROOT), "--", "exit 2"], capture_output=True, text=True, env=env)
                self.assertEqual(r2.returncode, 2)
                # (c) external ephemeral /tmp cwd while ws_root is in memory/ -> 0 feedback posts
                with tempfile.TemporaryDirectory() as ext_tmp:
                    r3 = subprocess.run(base_cmd + ["--cwd", ext_tmp, "--", "false"], capture_output=True, text=True, env=env)
                    self.assertEqual(r3.returncode, 1)
                self.assertEqual(len(_Srv.posts), 0)
        finally:
            _stop_server(srv)


if __name__ == "__main__":
    unittest.main(verbosity=2)

