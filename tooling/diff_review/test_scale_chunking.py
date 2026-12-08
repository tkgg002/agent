#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""50,000-LOC / 300-file stress & contract test suite for diff-review v2 + debate v2."""
from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from typing import Any, Dict, List, Tuple
from unittest.mock import patch

AGENT_TOOLING = Path(__file__).resolve().parents[1]
DIFF_REVIEW_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(AGENT_TOOLING))
sys.path.insert(0, str(DIFF_REVIEW_DIR))

import chunker  # noqa: E402
import coverage_check  # noqa: E402
import laya_gate  # noqa: E402
from laya_gate_lib import debate  # noqa: E402


def _git(repo: Path, *args: str) -> str:
    return subprocess.run(
        ["git", "-C", str(repo), *args], check=True, capture_output=True, text=True
    ).stdout


class TestDiffReviewScale50K(unittest.TestCase):
    def test_50k_loc_300_files_merge_base_3tier_and_read_file_limits(self) -> None:
        """Real git repo with ~50,000 added LOC across 300 files + lockfiles + oversized single file + diverged base."""
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            repo = root / "mega_repo"
            repo.mkdir()
            _git(repo, "init", "-q", "-b", "main")
            _git(repo, "config", "user.email", "test@example.com")
            _git(repo, "config", "user.name", "Test")

            (repo / "README.md").write_text("# base\n", encoding="utf-8")
            (repo / "internal/service").mkdir(parents=True)
            (repo / "internal/service/core.go").write_text("package service\nfunc Core() int { return 1 }\n", encoding="utf-8")
            _git(repo, "add", "-A")
            _git(repo, "commit", "-qm", "base")

            # Branch feat off base
            _git(repo, "checkout", "-q", "-b", "feat/mega")

            # 1) 240 Tier-1 prod files x ~160 lines = ~38,400 lines
            for i in range(240):
                mod = f"internal/service/mod_{i // 20:02d}"
                (repo / mod).mkdir(parents=True, exist_ok=True)
                lines = [f"package mod_{i // 20:02d}\n"]
                for j in range(160):
                    extra = " // amount balance" if (i == 5 and j == 10) else ""
                    lines.append(f"func Fn_{i}_{j}(v int) int {{ return v + {j} }}{extra}\n")
                (repo / mod / f"svc_{i:03d}.go").write_text("".join(lines), encoding="utf-8")

            # 2) 1 oversized single-file (~2,500 lines, 1 single giant hunk > 700 lines & > 38KB)
            giant_lines = ["package service\n"] + [
                f"func GiantHandlerLine_{k:04d}(x int) int {{ return x * 2 + {k} }}\n"
                for k in range(2500)
            ]
            (repo / "internal/service/giant_single_hunk.go").write_text("".join(giant_lines), encoding="utf-8")

            # 3) 49 test files (including root test/ and tests/ dirs + *_test.go) — MUST BE SKIPPED by default!
            for i in range(47):
                (repo / "internal/service").mkdir(parents=True, exist_ok=True)
                tlines = ["package service\n"] + [
                    f"func TestCase_{i}_{k}() {{ _ = {k} // balance amount }}\n" for k in range(180)
                ]
                (repo / f"internal/service/svc_{i:03d}_test.go").write_text("".join(tlines), encoding="utf-8")
            (repo / "test/framework").mkdir(parents=True, exist_ok=True)
            (repo / "test/framework/runner.ts").write_text(
                "\n".join(f"export const runnerLine_{k} = 'amount balance';" for k in range(700)) + "\n",
                encoding="utf-8",
            )
            (repo / "tests").mkdir(parents=True, exist_ok=True)
            (repo / "tests/settlement.test.cjs").write_text("test('ok', () => {});\n", encoding="utf-8")

            # 4) 10 Tier-3 noise files (lockfiles, vendor, pb.go, minified) — MUST NOT pollute chunks or god_files
            (repo / "vendor/dep").mkdir(parents=True)
            (repo / "dist").mkdir(parents=True)
            noise_files = {
                "package-lock.json": '{"lock": "' + ("balance amount " * 8000) + '"}\n',
                "go.sum": "\n".join(f"example.com/p{k} v1.0.0 h1:abc=" for k in range(1500)) + "\n",
                "vendor/dep/lib.go": "\n".join(f"// vendor line {k} amount" for k in range(1200)) + "\n",
                "api/v1/ledger.pb.go": "\n".join(f"// pb line {k} balance" for k in range(1200)) + "\n",
                "dist/app.min.js": ("var balance=1;" * 4000) + "\n",
                "yarn.lock": "\n".join(f"pkg-{k}@1.0.0:" for k in range(800)) + "\n",
                "pnpm-lock.yaml": "\n".join(f"  dep{k}: 1.0.0" for k in range(800)) + "\n",
                "Cargo.lock": "\n".join(f'name = "c{k}"' for k in range(800)) + "\n",
                "assets/logo.svg": "<svg>" + ("<path/>" * 500) + "</svg>\n",
                "build/out.map": '{"mappings":"' + ("A" * 10000) + '"}\n',
            }
            for rel, body in noise_files.items():
                p = repo / rel
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_text(body, encoding="utf-8")

            _git(repo, "add", "-A")
            _git(repo, "commit", "-qm", "feat: 50k mega diff")

            # Advance `main` with an unrelated commit AFTER branching (3-dot merge-base MUST ignore this!)
            _git(repo, "checkout", "-q", "main")
            (repo / "unrelated_on_main.go").write_text("package main\nfunc UnrelatedOnMain() {}\n", encoding="utf-8")
            _git(repo, "add", "-A")
            _git(repo, "commit", "-qm", "chore: unrelated main advance")

            manifest_path = root / "manifest.json"
            manifest_path.write_text(json.dumps({
                "review": {
                    "god_file_loc": 600,
                    "layer_order": ["handler", "service"],
                    "layers": {"handler": "internal/handler/", "service": "internal/service/"},
                    "money_path_keywords": ["balance", "amount"],
                }
            }), encoding="utf-8")

            scope_out = root / "scope.json"
            chunks_dir = root / "chunks"
            t0 = time.monotonic()
            proc = subprocess.run(
                [
                    sys.executable, str(DIFF_REVIEW_DIR / "scope.py"),
                    "--repo", str(repo),
                    "--base", "main",
                    "--head", "feat/mega",
                    "--manifest", str(manifest_path),
                    "--chunks-dir", str(chunks_dir),
                    "--out", str(scope_out),
                ],
                check=True, capture_output=True, text=True,
            )
            elapsed = time.monotonic() - t0
            self.assertLess(elapsed, 15.0, f"scope.py took too long on 300 files: {elapsed:.2f}s")
            self.assertIn("SCOPE written:", proc.stdout)

            scope = json.loads(scope_out.read_text(encoding="utf-8"))
            # 1) 3-dot merge-base ignored unrelated_on_main.go!
            all_reviewable_paths = {f["path"] for f in scope["files"]}
            self.assertNotIn("unrelated_on_main.go", all_reviewable_paths)

            # 2) Default skip_tests=True: 241 reviewable prod files, 49 skipped test files, 10 Tier-3 noise files
            self.assertEqual(scope["summary"]["files"], 300)
            self.assertEqual(scope["summary"]["reviewable_files"], 241)
            self.assertTrue(scope["summary"]["skip_tests"])
            self.assertEqual(scope["summary"]["skipped_test_files"], 49)
            self.assertEqual(scope["summary"]["tier1_files"], 241)
            self.assertEqual(scope["summary"]["tier2_files"], 0)
            self.assertEqual(scope["summary"]["tier3_noise_files"], 10)
            self.assertTrue(scope["summary"]["mega_diff"])
            self.assertGreaterEqual(scope["summary"]["reviewable_loc_added"], 40_000)
            skipped_paths = {s["path"] for s in scope["skipped_tests"]}
            self.assertIn("test/framework/runner.ts", skipped_paths)
            self.assertIn("tests/settlement.test.cjs", skipped_paths)
            self.assertIn("internal/service/svc_000_test.go", skipped_paths)

            # 3) Skipped test files & Tier-3 noise MUST NOT pollute god_files or money_path
            god_paths = {g["path"] for g in scope["god_files"]}
            self.assertEqual(god_paths, {"internal/service/giant_single_hunk.go"})
            self.assertEqual(scope["money_path"], ["internal/service/mod_00/svc_005.go"])

            # 4) Verify EVERY emitted chunk strictly fits 1 Antigravity read_file call (<= 38KB AND <= 700 lines)
            #    and contains ZERO test files when skip_tests=True!
            cm = json.loads((chunks_dir / "chunks_manifest.json").read_text(encoding="utf-8"))
            self.assertTrue(cm["skip_tests"])
            self.assertGreaterEqual(cm["chunk_count"], 40)
            self.assertEqual(len(cm["reviewable_files"]), 241)
            self.assertEqual(len(cm["skipped_tests"]), 49)
            self.assertEqual(len(cm["tier3_noise"]), 10)

            covered_by_chunks = set()
            for ch in cm["chunks"]:
                p = Path(ch["patch_path"])
                self.assertTrue(p.is_file(), f"missing chunk patch: {p}")
                raw = p.read_bytes()
                line_cnt = raw.decode("utf-8").count("\n")
                self.assertLessEqual(len(raw), chunker.MAX_CHUNK_BYTES, f"{ch['chunk_id']} exceeded byte cap: {len(raw)}")
                self.assertLessEqual(line_cnt, chunker.MAX_CHUNK_LINES, f"{ch['chunk_id']} exceeded line cap: {line_cnt}")
                for fn in ch["files"]:
                    self.assertFalse(chunker.is_test_file(fn), f"test file leaked into chunk {ch['chunk_id']}: {fn}")
                covered_by_chunks.update(ch["files"])
            self.assertEqual(covered_by_chunks, set(cm["reviewable_files"]))

            # 5) Opt-in --include-tests restores all 49 test files cleanly
            scope_inc_out = root / "scope_inc.json"
            chunks_inc_dir = root / "chunks_inc"
            subprocess.run(
                [
                    sys.executable, str(DIFF_REVIEW_DIR / "scope.py"),
                    "--repo", str(repo), "--base", "main", "--head", "feat/mega",
                    "--manifest", str(manifest_path), "--include-tests",
                    "--chunks-dir", str(chunks_inc_dir), "--out", str(scope_inc_out),
                ],
                check=True, capture_output=True, text=True,
            )
            scope_inc = json.loads(scope_inc_out.read_text(encoding="utf-8"))
            self.assertFalse(scope_inc["summary"]["skip_tests"])
            self.assertEqual(scope_inc["summary"]["reviewable_files"], 290)
            self.assertEqual(scope_inc["summary"]["skipped_test_files"], 0)
            self.assertEqual(scope_inc["summary"]["tier2_files"], 49)

            # Giant single-hunk file must have been cleanly split across >= 4 chunks
            giant_chunks = [c["chunk_id"] for c in cm["chunks"] if "internal/service/giant_single_hunk.go" in c["files"]]
            self.assertGreaterEqual(len(giant_chunks), 4)

    def test_coverage_check_fail_closed_parity_and_blind_pass2_dispute(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            fdir = root / "chunk_findings"
            fdir.mkdir()
            manifest = {
                "head_sha": "abc1234",
                "reviewable_files": ["pkg/pay.go", "pkg/auth.go", "pkg/pay_test.go"],
                "chunks": [
                    {"chunk_id": "chunk_01", "chunk_sha": "sha111", "files": ["pkg/pay.go", "pkg/auth.go"]},
                    {"chunk_id": "chunk_02", "chunk_sha": "sha222", "files": ["pkg/pay_test.go"]},
                ],
            }
            # 1) Missing chunk_02 -> BLOCK (exit 2)
            (fdir / "chunk_01.json").write_text(json.dumps({
                "chunk_id": "chunk_01",
                "chunk_sha": "sha111",
                "reviewed_files": ["pkg/pay.go", "pkg/auth.go"],
                "findings": [
                    {"id": "B-LOG-01", "severity": "S0", "ref": "pkg/pay.go:42-48", "root_cause": "double_debit", "quote": "x", "why": "y", "fix_hint": "z"},
                    {"id": "B-LOG", "severity": "S2", "ref": "pkg/auth.go:180-185", "root_cause": "far_generic", "quote": "x", "why": "y", "fix_hint": "z"},
                    {"id": "NO-REF", "severity": "S1", "ref": "", "root_cause": "ghost"},
                ],
            }), encoding="utf-8")
            payload1, rc1 = coverage_check.evaluate_coverage_and_reconcile(manifest, fdir)
            self.assertEqual(rc1, 2)
            self.assertEqual(payload1["coverage_status"], "INCOMPLETE")
            self.assertEqual(payload1["chunks_missing"], ["chunk_02"])

            # 2) Stale chunk_sha on chunk_02 -> BLOCK (exit 2)
            (fdir / "chunk_02.json").write_text(json.dumps({
                "chunk_id": "chunk_02",
                "chunk_sha": "STALE_SHA",
                "reviewed_files": ["pkg/pay_test.go"],
                "findings": [],
            }), encoding="utf-8")
            payload2, rc2 = coverage_check.evaluate_coverage_and_reconcile(manifest, fdir)
            self.assertEqual(rc2, 2)
            self.assertIn("chunk_02(stale_sha)", payload2["chunks_missing"])

            # 3) Valid chunk_02 + Round 2 Pass 1 missing 1 prev finding -> parity BLOCK (exit 2)
            (fdir / "chunk_02.json").write_text(json.dumps({
                "chunk_id": "chunk_02",
                "chunk_sha": "sha222",
                "reviewed_files": ["pkg/pay_test.go"],
                "findings": [],
            }), encoding="utf-8")
            prev = {"findings": [
                {"id": "B-LOG-01", "severity": "S0", "ref": "pkg/pay.go:40-45"},
                {"id": "B-SEC-09", "severity": "S1", "ref": "pkg/auth.go:10-12"},
            ]}
            pass1_missing = {"rechecked": [{"id": "B-LOG-01", "status": "FIXED", "ref": "pkg/pay.go:40-45"}]}
            payload3, rc3 = coverage_check.evaluate_coverage_and_reconcile(manifest, fdir, pass1_missing, prev)
            self.assertEqual(rc3, 2)
            self.assertEqual(payload3["parity_missing_ids"], ["B-SEC-09"])

            # 4) Full parity + Blind Pass 2 disputes B-LOG-01 FIXED, while far generic B-LOG does NOT dispute B-SEC-09
            pass1_full = {"rechecked": [
                {"id": "B-LOG-01", "severity": "S0", "status": "FIXED", "ref": "pkg/pay.go:40-45"},
                {"id": "B-LOG", "severity": "S2", "status": "FIXED", "ref": "pkg/auth.go:10-12"},
                {"id": "B-SEC-09", "severity": "S1", "status": "FIXED", "ref": "pkg/auth.go:10-12"},
            ]}
            payload4, rc4 = coverage_check.evaluate_coverage_and_reconcile(manifest, fdir, pass1_full, prev)
            self.assertEqual(rc4, 0)
            self.assertEqual(payload4["coverage_status"], "FULL")
            self.assertEqual(payload4["dropped_missing_ref_count"], 1)
            self.assertEqual(len(payload4["disputed_by_blind_pass2"]), 1)
            self.assertEqual(payload4["disputed_by_blind_pass2"][0]["old_id"], "B-LOG-01")
            by_id = {r["id"]: r["status"] for r in payload4["rechecked"]}
            self.assertEqual(by_id["B-LOG-01"], "DISPUTED_BY_BLIND_PASS2")
            self.assertEqual(by_id["B-LOG"], "FIXED")
            self.assertEqual(by_id["B-SEC-09"], "FIXED")

            # 5) Dual-schema compatibility: ai-orchestrator's `recheck_results` + `finding_id` + `new_ref`
            pass1_orch_schema = {"recheck_results": [
                {"finding_id": "B-LOG-01", "prev_severity": "S0", "status": "FIXED", "new_ref": "pkg/pay.go:40-45"},
                {"finding_id": "B-SEC-09", "prev_severity": "S1", "status": "FIXED", "new_ref": "pkg/auth.go:10-12"},
            ]}
            payload5, rc5 = coverage_check.evaluate_coverage_and_reconcile(manifest, fdir, pass1_orch_schema, prev)
            self.assertEqual(rc5, 0)
            self.assertEqual(len(payload5["disputed_by_blind_pass2"]), 1)
            self.assertEqual(payload5["disputed_by_blind_pass2"][0]["old_id"], "B-LOG-01")

    def test_debate_v2_hunk_windowing_and_scope_priority(self) -> None:
        # 1) Hunk-windowing covers middle & tail hunks beyond char 4,000
        hunks = []
        for idx in range(5):
            body = "".join(f"+    val_{idx}_{k} = {k}  # filler_payload_marker_{idx}\n" for k in range(35))
            hunks.append(f"@@ -{idx*50+1},3 +{idx*50+1},35 @@\n{body}")
        big_patch = "diff --git a/pkg/pay.py b/pkg/pay.py\n--- a/pkg/pay.py\n+++ b/pkg/pay.py\n" + "".join(hunks)
        self.assertGreater(len(big_patch), 8000)
        windows = debate.iter_hunk_windows(big_patch, max_chars=3800, max_windows=4)
        self.assertGreaterEqual(len(windows), 3)
        self.assertTrue(any("filler_payload_marker_4" in w for w in windows), "tail hunk must be covered!")

        # 2) cmd_review with --scope + --max-files skips lockfile, prioritizes chokepoint/money, fails-closed on later window
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            scope_p = tmp / "scope.json"
            scope_p.write_text(json.dumps({
                "chokepoints_touched": [{"id": "CP-1", "paths": ["pkg/pay.py"]}],
                "money_path": ["pkg/ledger.py"],
                "god_files": [],
                "forbidden_ifelse_touched": [],
            }), encoding="utf-8")
            diff_p = tmp / "mr.diff"
            diff_p.write_text(
                "diff --git a/package-lock.json b/package-lock.json\n--- a/package-lock.json\n+++ b/package-lock.json\n@@ -1 +1 @@\n+{}\n"
                + "diff --git a/test/framework/runner.ts b/test/framework/runner.ts\n--- a/test/framework/runner.ts\n+++ b/test/framework/runner.ts\n@@ -1 +1 @@\n+export const x = 1;\n"
                + "diff --git a/pkg/pay_test.go b/pkg/pay_test.go\n--- a/pkg/pay_test.go\n+++ b/pkg/pay_test.go\n@@ -1 +1 @@\n+package pkg\n"
                + big_patch
                + "diff --git a/pkg/ledger.py b/pkg/ledger.py\n--- a/pkg/ledger.py\n+++ b/pkg/ledger.py\n@@ -1 +1,2 @@\n+x = 1\n+sample = 'diff --git a/fake.py b/fake.py'\n"
                + "diff --git a/pkg/low_risk.py b/pkg/low_risk.py\n--- a/pkg/low_risk.py\n+++ b/pkg/low_risk.py\n@@ -1 +1 @@\n+y = 2\n",
                encoding="utf-8",
            )

            seen_files: List[str] = []

            def fake_post(url: str, state: Dict[str, Any], questions: Dict[str, Any], **kw: Any) -> Dict[str, Any]:
                fn = state["filename"]
                code = state["full_function_code"]
                seen_files.append(fn)
                # Inject a logic failure ONLY in the tail hunk (window 3+) of pkg/pay.py!
                if fn == "pkg/pay.py" and "filler_payload_marker_4" in code:
                    return {"status": "success", "result": {"answers": {"review_result": {"choice": "REJECT_LOGIC", "confidence": 0.90}}}}
                return {"status": "success", "result": {"answers": {"review_result": {"choice": "APPROVE", "confidence": 0.95}}}}

            args = laya_gate.build_parser().parse_args([
                "review",
                "--workspace", "ws_scale",
                "--diff-file", str(diff_p),
                "--scope", str(scope_p),
                "--max-files", "2",
                "--ws-root", str(tmp),
            ])
            rc = debate.cmd_review(args, resolve_url_fn=lambda u: "http://mock", post_fn=fake_post)
            self.assertEqual(rc, 2)  # BLOCK caught on tail window of pkg/pay.py!
            sum_f = next((tmp / "ws_scale").glob("06_laya_summary_dg3review_*.json"))
            summary = json.loads(sum_f.read_text(encoding="utf-8"))
            self.assertTrue(summary["skip_tests"])
            self.assertEqual(summary["skipped_noise_files"], ["package-lock.json"])
            self.assertEqual(summary["skipped_test_files"], ["test/framework/runner.ts", "pkg/pay_test.go"])
            self.assertEqual(summary["deferred_low_risk_files"], ["pkg/low_risk.py"])
            by_id = {c["id"]: c for c in summary["claims"]}
            self.assertEqual(by_id["pkg/pay.py"]["decision"], "BLOCK")
            self.assertGreaterEqual(by_id["pkg/pay.py"]["windows_audited"], 3)
            self.assertEqual(by_id["pkg/ledger.py"]["decision"], "ACCEPT")
            self.assertNotIn("package-lock.json", seen_files)
            self.assertNotIn("test/framework/runner.ts", seen_files)
            self.assertNotIn("pkg/pay_test.go", seen_files)

            # Opt-in --include-tests includes test files in debate review
            seen_inc: List[str] = []

            def fake_post_inc(url: str, state: Dict[str, Any], questions: Dict[str, Any], **kw: Any) -> Dict[str, Any]:
                seen_inc.append(state["filename"])
                return {"status": "success", "result": {"answers": {"review_result": {"choice": "APPROVE", "confidence": 0.95}}}}

            args_inc = laya_gate.build_parser().parse_args([
                "review", "--workspace", "ws_inc", "--diff-file", str(diff_p),
                "--scope", str(scope_p), "--max-files", "10", "--include-tests", "--ws-root", str(tmp),
            ])
            debate.cmd_review(args_inc, resolve_url_fn=lambda u: "http://mock", post_fn=fake_post_inc)
            self.assertIn("test/framework/runner.ts", seen_inc)
            self.assertIn("pkg/pay_test.go", seen_inc)

    def test_scope_auto_manifest_and_bidirectional_calibration(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            repo = root / "sample_repo"
            repo.mkdir()
            _git(repo, "init", "-b", "develop")
            _git(repo, "config", "user.email", "test@example.com")
            _git(repo, "config", "user.name", "Test")
            (repo / ".agent-project.json").write_text(json.dumps({
                "name": "sample_repo",
                "review": {
                    "profile": "memory/global/project/sample_repo/review_profile.md",
                    "extends_profile": "memory/global/project/_shared/base_profile.md",
                    "grounding_files": ["README.md"],
                    "god_file_loc": 500,
                },
            }), encoding="utf-8")
            (repo / "README.md").write_text("hello\n", encoding="utf-8")
            (repo / "app.py").write_text("x = 1\n", encoding="utf-8")
            _git(repo, "add", ".")
            _git(repo, "commit", "-m", "base")
            (repo / "app.py").write_text("x = 2\n", encoding="utf-8")
            _git(repo, "add", ".")
            _git(repo, "commit", "-m", "change")

            scope_out = root / "scope.json"
            proc = subprocess.run(
                [sys.executable, str(DIFF_REVIEW_DIR / "scope.py"), "--repo", str(repo), "--base", "HEAD~1", "--head", "HEAD", "--out", str(scope_out)],
                capture_output=True, text=True, check=True,
            )
            self.assertIn("SCOPE written", proc.stdout)
            scope = json.loads(scope_out.read_text(encoding="utf-8"))
            self.assertEqual(Path(scope["manifest"]).resolve(), (repo / ".agent-project.json").resolve())
            self.assertEqual(scope["config"]["profile"], "memory/global/project/sample_repo/review_profile.md")
            self.assertEqual(scope["config"]["extends_profile"], "memory/global/project/_shared/base_profile.md")
            self.assertEqual(scope["config"]["grounding_files"], ["README.md"])

            # Verify coverage_check bidirectional calibration + RETRACTED_FALSE_POSITIVE dispute guard
            fdir = root / "chunk_findings"
            fdir.mkdir()
            manifest = {
                "head_sha": "abc1234",
                "reviewable_files": ["pkg/pay.go", "pkg/svc.go"],
                "chunks": [{"chunk_id": "chunk_01", "chunk_sha": "sha1", "files": ["pkg/pay.go", "pkg/svc.go"]}],
            }
            (fdir / "chunk_01.json").write_text(json.dumps({
                "chunk_id": "chunk_01",
                "chunk_sha": "sha1",
                "reviewed_files": ["pkg/pay.go", "pkg/svc.go"],
                "findings": [
                    {"id": "B-SEC-99", "severity": "S1", "ref": "pkg/pay.go:10-15", "root_cause": "auth"},
                    {"id": "B-LOG-05", "severity": "S2", "ref": "pkg/svc.go:20-25", "root_cause": "empty_id"},
                ],
            }), encoding="utf-8")
            prev = {"findings": [
                {"id": "FINDING-01", "severity": "S1", "ref": "pkg/svc.go:20-25"},
                {"id": "FINDING-02", "severity": "S0", "ref": "pkg/pay.go:10-15"},
            ]}
            pass1 = {"rechecked": [
                {"id": "FINDING-01", "severity": "S1", "status": "STILL_OPEN", "ref": "pkg/svc.go:20-25"},
                {"id": "FINDING-02", "severity": "S0", "status": "RETRACTED_FALSE_POSITIVE", "ref": "pkg/pay.go:10-15"},
            ]}
            payload, rc = coverage_check.evaluate_coverage_and_reconcile(manifest, fdir, pass1, prev)
            self.assertEqual(rc, 0)
            self.assertEqual(len(payload["disputed_by_blind_pass2"]), 1)
            self.assertEqual(payload["disputed_by_blind_pass2"][0]["old_id"], "FINDING-02")
            self.assertEqual(len(payload["calibrated_by_blind_pass2"]), 1)
            self.assertEqual(payload["calibrated_by_blind_pass2"][0]["old_id"], "FINDING-01")
            self.assertEqual(payload["calibrated_by_blind_pass2"][0]["calibrated_severity"], "S2")

    def test_skip_tests_edge_cases_and_test_only_mr(self) -> None:
        must_be_test = [
            "test/framework/runner.ts",
            "test/README.md",
            "tests/settlement-harness.ts",
            "test/ops-screen.test.cjs",
            "pkg/__tests__/app.tsx",
            "pkg/__mocks__/db.js",
            "internal/testdata/fixture.json",
            "db/fixtures/seed.sql",
            "internal/service/pay_test.go",
            "test/publish/offline/executor_case.go",
            "tooling/test_runner.py",
            "tooling/conftest.py",
            "tooling/helper_test.py",
            "src/PayServiceTest.java",
            "src/PayServiceTests.kt",
            "src/PayServiceTest.cs",
            "src/PayServiceTest.php",
            "spec/pay_spec.rb",
        ]
        for p in must_be_test:
            self.assertTrue(chunker.is_test_file(p), f"chunker.is_test_file missed {p}")
            self.assertTrue(debate._is_test_file(p), f"debate._is_test_file missed {p}")

        must_not_be_test = [
            "README.md",
            "docs/api.md",
            ".npmrc",
            "internal/sinkworker/test_exports.go",
            "src/Contest.java",
            "src/Latest.kt",
            "src/Attest.php",
            "src/domain/payment.service.ts",
            "migrations/001_init.sql",
        ]
        for p in must_not_be_test:
            self.assertFalse(chunker.is_test_file(p), f"chunker.is_test_file false positive on {p}")
            self.assertFalse(debate._is_test_file(p), f"debate._is_test_file false positive on {p}")

        # Test-only diff: 0 chunks, coverage_check PASS (0/0), debate PASS (0 calls)
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            raw = (
                "diff --git a/test/foo.case.ts b/test/foo.case.ts\n--- a/test/foo.case.ts\n+++ b/test/foo.case.ts\n@@ -1 +1 @@\n+x=1\n"
                "diff --git a/pkg/foo_test.go b/pkg/foo_test.go\n--- a/pkg/foo_test.go\n+++ b/pkg/foo_test.go\n@@ -1 +1 @@\n+package pkg\n"
            )
            cdir = tmp / "chunks"
            manifest = chunker.build_chunks_on_disk(raw, cdir, head_sha="abc123", base_sha="000111")
            self.assertEqual(manifest["chunk_count"], 0)
            self.assertEqual(manifest["reviewable_files"], [])
            self.assertEqual(len(manifest["skipped_tests"]), 2)

            fdir = tmp / "findings"
            fdir.mkdir()
            payload, rc = coverage_check.evaluate_coverage_and_reconcile(manifest, fdir)
            self.assertEqual(rc, 0)
            self.assertEqual(payload["coverage_status"], "FULL")
            self.assertEqual(payload["skipped_tests_count"], 2)

            diff_p = tmp / "test_only.diff"
            diff_p.write_text(raw, encoding="utf-8")
            args = laya_gate.build_parser().parse_args([
                "review", "--workspace", "ws_testonly", "--diff-file", str(diff_p), "--ws-root", str(tmp),
            ])
            called = []
            rc_deb = debate.cmd_review(
                args,
                resolve_url_fn=lambda u: called.append("url") or "http://mock",
                post_fn=lambda *a, **k: called.append("post") or {},
            )
            self.assertEqual(rc_deb, 0)
            self.assertEqual(called, [])


if __name__ == "__main__":
    unittest.main()
