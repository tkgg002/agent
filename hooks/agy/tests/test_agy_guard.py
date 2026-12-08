#!/usr/bin/env python3
"""Unit & fixture tests for hooks/agy/agy_guard.py (16 scenarios, H1-H7)."""
from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import agy_guard  # noqa: E402


class TestAgyGuard(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp.name)
        self.mem_root = self.tmp / "memory"
        self.ws_root = self.mem_root / "workspaces"
        self.state_dir = self.tmp / "state"
        self.ws_root.mkdir(parents=True, exist_ok=True)
        self.state_dir.mkdir(parents=True, exist_ok=True)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _write_transcript(self, lines: list[dict]) -> str:
        tr = self.tmp / "transcript.jsonl"
        tr.write_text("\n".join(json.dumps(x) for x in lines) + "\n", encoding="utf-8")
        return str(tr)

    # 1. H2: Overwrite existing memory file -> deny
    def test_01_h2_overwrite_existing_memory_denied(self) -> None:
        lessons = self.mem_root / "global" / "lessons.md"
        lessons.parent.mkdir(parents=True, exist_ok=True)
        lessons.write_text("# Lessons\n", encoding="utf-8")
        res = agy_guard.handle_pre_write(
            {
                "toolCall": {
                    "name": "write_to_file",
                    "args": {"TargetFile": str(lessons), "Overwrite": True, "CodeContent": "x"},
                }
            },
            mem_root=self.mem_root,
            ws_root=self.ws_root,
        )
        self.assertEqual(res["decision"], "deny")
        self.assertIn("Rule 17", res["reason"])

    # 2. H2: Append-only file without preserving TargetContent -> deny
    def test_02_h2_append_only_strip_target_denied(self) -> None:
        prog = self.ws_root / "demo" / "05_progress.md"
        prog.parent.mkdir(parents=True, exist_ok=True)
        prog.write_text("- [2026-10-16] [Agent:Brain] Init\n", encoding="utf-8")
        res = agy_guard.handle_pre_write(
            {
                "toolCall": {
                    "name": "replace_file_content",
                    "args": {
                        "TargetFile": str(prog),
                        "TargetContent": "old line",
                        "ReplacementContent": "new line without old",
                    },
                }
            },
            mem_root=self.mem_root,
            ws_root=self.ws_root,
        )
        self.assertEqual(res["decision"], "deny")
        self.assertIn("append-only", res["reason"])

    # 3. H2: Append-only file preserving TargetContent -> ask
    def test_03_h2_append_only_preserving_target_allowed(self) -> None:
        prog = self.ws_root / "demo" / "05_progress.md"
        prog.parent.mkdir(parents=True, exist_ok=True)
        prog.write_text("old line\n", encoding="utf-8")
        res = agy_guard.handle_pre_write(
            {
                "toolCall": {
                    "name": "replace_file_content",
                    "args": {
                        "TargetFile": str(prog),
                        "TargetContent": "old line",
                        "ReplacementContent": "old line\n- [2026-10-16] [Agent:Brain] Added",
                    },
                }
            },
            mem_root=self.mem_root,
            ws_root=self.ws_root,
        )
        self.assertEqual(res["decision"], "ask")

    # 4. H3: Unmasked secret/connection URI in memory file -> deny
    def test_04_h3_unmasked_secret_in_memory_denied(self) -> None:
        prog = self.ws_root / "demo" / "05_progress.md"
        res = agy_guard.handle_pre_write(
            {
                "toolCall": {
                    "name": "write_to_file",
                    "args": {
                        "TargetFile": str(prog),
                        "Overwrite": False,
                        "CodeContent": "DB URI: postgresql://admin:123456@db:5432/prod",
                    },
                }
            },
            mem_root=self.mem_root,
            ws_root=self.ws_root,
        )
        self.assertEqual(res["decision"], "deny")
        self.assertIn("Rule 20", res["reason"])

    # 5. H3: Masked URI in memory file -> ask
    def test_05_h3_masked_secret_in_memory_allowed(self) -> None:
        prog = self.ws_root / "demo" / "05_progress.md"
        res = agy_guard.handle_pre_write(
            {
                "toolCall": {
                    "name": "write_to_file",
                    "args": {
                        "TargetFile": str(prog),
                        "Overwrite": False,
                        "CodeContent": "DB URI: postgresql://admin:***@db:5432/prod",
                    },
                }
            },
            mem_root=self.mem_root,
            ws_root=self.ws_root,
        )
        self.assertEqual(res["decision"], "ask")

    # 6. H4: Source edit without workspace -> deny
    def test_06_h4_source_edit_without_workspace_denied(self) -> None:
        tr = self._write_transcript([])
        src_file = self.tmp / "app" / "service.go"
        res = agy_guard.handle_pre_write(
            {
                "transcriptPath": tr,
                "toolCall": {
                    "name": "replace_file_content",
                    "args": {"TargetFile": str(src_file), "ReplacementContent": "package main"},
                },
            },
            mem_root=self.mem_root,
            ws_root=self.ws_root,
        )
        self.assertEqual(res["decision"], "deny")
        self.assertIn("Rule 4/16", res["reason"])

    # 7. H4: Source edit when DG1 is BLOCK -> deny
    def test_07_h4_source_edit_dg1_block_denied(self) -> None:
        ws_dir = self.ws_root / "feat-x"
        ws_dir.mkdir(parents=True, exist_ok=True)
        (ws_dir / "06_laya_summary_dg1_test.json").write_text(
            json.dumps({"gate": "BLOCK"}), encoding="utf-8"
        )
        tr = self._write_transcript(
            [
                {
                    "tool_calls": [
                        {
                            "name": "write_to_file",
                            "args": {"TargetFile": str(ws_dir / "05_progress_x.md")},
                        }
                    ]
                }
            ]
        )
        src_file = self.tmp / "app" / "service.go"
        res = agy_guard.handle_pre_write(
            {
                "transcriptPath": tr,
                "toolCall": {
                    "name": "replace_file_content",
                    "args": {"TargetFile": str(src_file), "ReplacementContent": "package main"},
                },
            },
            mem_root=self.mem_root,
            ws_root=self.ws_root,
        )
        self.assertEqual(res["decision"], "deny")
        self.assertIn("DG1", res["reason"])

    # 8. H4: Source edit with DG1=PASS + 05_progress but no User APPROVE -> force_ask
    def test_08_h4_source_edit_without_approve_force_ask(self) -> None:
        ws_dir = self.ws_root / "feat-x"
        ws_dir.mkdir(parents=True, exist_ok=True)
        (ws_dir / "06_laya_summary_dg1_test.json").write_text(
            json.dumps({"gate": "PASS"}), encoding="utf-8"
        )
        tr = self._write_transcript(
            [
                {
                    "tool_calls": [
                        {
                            "name": "write_to_file",
                            "args": {"TargetFile": str(ws_dir / "05_progress_x.md")},
                        },
                        {
                            "name": "write_to_file",
                            "args": {"TargetFile": str(ws_dir / "09_tasks_solution_x.md")},
                        },
                    ]
                },
                {"type": "USER_INPUT", "content": "giải thích thêm chỗ này"},
            ]
        )
        src_file = self.tmp / "app" / "service.go"
        res = agy_guard.handle_pre_write(
            {
                "transcriptPath": tr,
                "toolCall": {
                    "name": "replace_file_content",
                    "args": {"TargetFile": str(src_file), "ReplacementContent": "package main"},
                },
            },
            mem_root=self.mem_root,
            ws_root=self.ws_root,
        )
        self.assertEqual(res["decision"], "force_ask")
        self.assertIn("Rule 13", res["reason"])

    # 9. H4: Source edit with DG1=PASS + 05_progress + User APPROVE -> ask
    def test_09_h4_source_edit_with_approve_allowed(self) -> None:
        ws_dir = self.ws_root / "feat-x"
        ws_dir.mkdir(parents=True, exist_ok=True)
        (ws_dir / "06_laya_summary_dg1_test.json").write_text(
            json.dumps({"gate": "PASS"}), encoding="utf-8"
        )
        tr = self._write_transcript(
            [
                {
                    "tool_calls": [
                        {
                            "name": "write_to_file",
                            "args": {"TargetFile": str(ws_dir / "05_progress_x.md")},
                        },
                        {
                            "name": "write_to_file",
                            "args": {"TargetFile": str(ws_dir / "09_tasks_solution_x.md")},
                        },
                    ]
                },
                {"type": "USER_INPUT", "content": "ok duyệt làm đi"},
            ]
        )
        src_file = self.tmp / "app" / "service.go"
        res = agy_guard.handle_pre_write(
            {
                "transcriptPath": tr,
                "toolCall": {
                    "name": "replace_file_content",
                    "args": {"TargetFile": str(src_file), "ReplacementContent": "package main"},
                },
            },
            mem_root=self.mem_root,
            ws_root=self.ws_root,
        )
        self.assertEqual(res["decision"], "ask")

    # 10. H5: git push -> deny
    def test_10_h5_git_push_denied(self) -> None:
        res = agy_guard.handle_pre_command(
            {"toolCall": {"name": "run_command", "args": {"CommandLine": "git push origin main"}}}
        )
        self.assertEqual(res["decision"], "deny")
        self.assertIn("Rule 15", res["reason"])

    # 11. H5: direct DB write CLI -> force_ask
    def test_11_h5_direct_db_delete_force_ask(self) -> None:
        res = agy_guard.handle_pre_command(
            {
                "toolCall": {
                    "name": "run_command",
                    "args": {"CommandLine": "psql -c 'DELETE FROM orders'"},
                }
            }
        )
        self.assertEqual(res["decision"], "force_ask")
        self.assertIn("Rule 12", res["reason"])

    # 12. H7: Stop missing component runtime_check -> continue
    def test_12_h7_stop_missing_runtime_check_continues(self) -> None:
        proj = self.tmp / "proj"
        proj.mkdir(parents=True, exist_ok=True)
        (proj / ".agent-project.json").write_text(
            json.dumps(
                {
                    "version": 1,
                    "components": [
                        {
                            "name": "api-svc",
                            "path": ".",
                            "checks": ["go test ./..."],
                            "runtime_check": "curl -sf http://127.0.0.1:18080/health",
                        }
                    ],
                }
            ),
            encoding="utf-8",
        )
        src_file = proj / "service.go"
        src_file.write_text("package main\n", encoding="utf-8")
        ws_dir = self.ws_root / "feat-x"
        ws_dir.mkdir(parents=True, exist_ok=True)
        (ws_dir / "06_laya_summary_dg3_test.json").write_text(
            json.dumps({"gate": "PASS"}), encoding="utf-8"
        )
        tr = self._write_transcript(
            [
                {
                    "tool_calls": [
                        {
                            "name": "replace_file_content",
                            "args": {"TargetFile": str(src_file)},
                        }
                    ]
                },
                {
                    "tool_calls": [
                        {
                            "name": "replace_file_content",
                            "args": {"TargetFile": str(ws_dir / "05_progress_x.md")},
                        },
                        {
                            "name": "write_to_file",
                            "args": {"TargetFile": str(ws_dir / "06_validation_x.md")},
                        },
                    ]
                },
            ]
        )
        res = agy_guard.handle_stop(
            {"conversationId": "c1", "transcriptPath": tr},
            mem_root=self.mem_root,
            ws_root=self.ws_root,
            state_dir=self.state_dir,
            run_linter=False,
        )
        self.assertEqual(res.get("decision"), "continue")
        self.assertIn("api-svc", res.get("reason", ""))

    # 13. H7: Stop 3rd time when counter >= 2 -> {} (loop breaker)
    def test_13_h7_stop_third_time_loop_breaker(self) -> None:
        (self.state_dir / "c2.stop").write_text("2", encoding="utf-8")
        res = agy_guard.handle_stop(
            {"conversationId": "c2", "transcriptPath": ""},
            mem_root=self.mem_root,
            ws_root=self.ws_root,
            state_dir=self.state_dir,
            run_linter=False,
        )
        self.assertEqual(res, {})

    # 14. H7: Stop on T0 (no source edits, no solution/audit files) -> {}
    def test_14_h7_stop_tier_t0_passes(self) -> None:
        tr = self._write_transcript(
            [{"type": "USER_INPUT", "content": "giải thích rule 0"}]
        )
        res = agy_guard.handle_stop(
            {"conversationId": "c3", "transcriptPath": tr},
            mem_root=self.mem_root,
            ws_root=self.ws_root,
            state_dir=self.state_dir,
            run_linter=False,
        )
        self.assertEqual(res, {})

    # 15. H6/H7: Repo without .agent-project.json -> graceful no-op
    def test_15_repo_without_manifest_graceful(self) -> None:
        orphan = self.tmp / "no_manifest" / "main.py"
        orphan.parent.mkdir(parents=True, exist_ok=True)
        orphan.write_text("print(1)\n", encoding="utf-8")
        root, comp = agy_guard.component_for(str(orphan))
        self.assertIsNone(root)
        self.assertIsNone(comp)

    # 16. H6/H7: Nested components in .agent-project.json -> longest path wins
    def test_16_nested_components_longest_prefix_match(self) -> None:
        proj = self.tmp / "monorepo"
        api_dir = proj / "services" / "api"
        api_dir.mkdir(parents=True, exist_ok=True)
        (proj / ".agent-project.json").write_text(
            json.dumps(
                {
                    "version": 1,
                    "components": [
                        {"name": "root", "path": ".", "checks": ["echo root"]},
                        {"name": "api", "path": "services/api", "checks": ["echo api"]},
                    ],
                }
            ),
            encoding="utf-8",
        )
        f = api_dir / "handler.go"
        f.write_text("package api\n", encoding="utf-8")
        _, comp = agy_guard.component_for(str(f))
        self.assertIsNotNone(comp)
        self.assertEqual(comp["name"], "api")

    # 17. Quoted TargetFile in real Antigravity transcript.jsonl -> properly unquoted & detected
    def test_17_quoted_target_file_in_transcript_detected(self) -> None:
        src_file = self.tmp / "app" / "handler.go"
        quoted_path = json.dumps(str(src_file))  # "\"/path/to/handler.go\""
        st = [
            {
                "tool_calls": [
                    {
                        "name": "replace_file_content",
                        "args": {"TargetFile": quoted_path},
                    }
                ]
            }
        ]
        edits = agy_guard.src_edits(st, mem_root=self.mem_root)
        self.assertEqual(len(edits), 1)
        self.assertEqual(edits[0][1], str(src_file))

    # 18. H1: Boot injects once per USER_INPUT turn and re-injects on a new USER_INPUT turn
    def test_18_h1_boot_reinjects_on_new_user_turn(self) -> None:
        tr1 = self._write_transcript([{"type": "USER_INPUT", "content": "task 1"}])
        r1 = agy_guard.handle_pre_invocation(
            {"conversationId": "c18", "transcriptPath": tr1}, state_dir=self.state_dir
        )
        self.assertIn("injectSteps", r1)

        # Second invocation in the same user turn -> no-op
        r2 = agy_guard.handle_pre_invocation(
            {"conversationId": "c18", "transcriptPath": tr1}, state_dir=self.state_dir
        )
        self.assertEqual(r2, {})

        # New USER_INPUT turn -> re-injects BOOT_MSG
        tr2 = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "task 1"},
                {"type": "PLANNER_RESPONSE", "content": "done 1"},
                {"type": "USER_INPUT", "content": "task 2"},
            ]
        )
        r3 = agy_guard.handle_pre_invocation(
            {"conversationId": "c18", "transcriptPath": tr2}, state_dir=self.state_dir
        )
        self.assertIn("injectSteps", r3)

    # 19. H4a: S1 Intake Gate blocks creating 09_tasks_solution_<suffix>.md without 01/08/05_progress
    def test_19_h4_s1_gate_blocks_solution_without_req_tasks_progress(self) -> None:
        ws_dir = self.ws_root / "feat-s1"
        ws_dir.mkdir(parents=True, exist_ok=True)
        sol_file = ws_dir / "09_tasks_solution_v2.md"
        tr_empty = self._write_transcript([{"type": "USER_INPUT", "content": "fix bug"}])

        # Missing 01, 08, and 05_progress -> deny
        res1 = agy_guard.handle_pre_write(
            {
                "transcriptPath": tr_empty,
                "toolCall": {
                    "name": "write_to_file",
                    "args": {"TargetFile": str(sol_file), "Overwrite": False, "CodeContent": "# Sol"},
                },
            },
            mem_root=self.mem_root,
            ws_root=self.ws_root,
        )
        self.assertEqual(res1["decision"], "deny")
        self.assertIn("Rule 9", res1["reason"])

        # After creating 01, 08 and touching 05_progress in current turn -> ask
        (ws_dir / "01_requirements_v2.md").write_text("tier: T2\n", encoding="utf-8")
        (ws_dir / "08_tasks_v2.md").write_text("- [ ] T1\n", encoding="utf-8")
        tr_ok = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "fix bug"},
                {
                    "tool_calls": [
                        {
                            "name": "replace_file_content",
                            "args": {"TargetFile": json.dumps(str(ws_dir / "05_progress_v2.md"))},
                        }
                    ]
                },
            ]
        )
        res2 = agy_guard.handle_pre_write(
            {
                "transcriptPath": tr_ok,
                "toolCall": {
                    "name": "write_to_file",
                    "args": {"TargetFile": str(sol_file), "Overwrite": False, "CodeContent": "# Sol"},
                },
            },
            mem_root=self.mem_root,
            ws_root=self.ws_root,
        )
        self.assertEqual(res2["decision"], "ask")

    # 20. H7: Blocks Shadow Analysis (>=4 project file reads without workspace docs)
    def test_20_h7_blocks_shadow_analysis_without_workspace_docs(self) -> None:
        proj = self.tmp / "data-hub"
        tr = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "check bug luồng đối soát"},
                {
                    "tool_calls": [
                        {"name": "view_file", "args": {"AbsolutePath": str(proj / "a.go")}},
                        {"name": "view_file", "args": {"AbsolutePath": str(proj / "b.go")}},
                        {"name": "view_file", "args": {"AbsolutePath": str(proj / "c.go")}},
                        {"name": "grep_search", "args": {"SearchPath": str(proj / "d.go")}},
                    ]
                },
            ]
        )
        res = agy_guard.handle_stop(
            {"conversationId": "c20", "transcriptPath": tr},
            mem_root=self.mem_root,
            ws_root=self.ws_root,
            state_dir=self.state_dir,
            run_linter=False,
        )
        self.assertEqual(res.get("decision"), "continue")
        self.assertIn("No Shadow Files", res.get("reason", ""))

    # 21. H4: Denies production mock closure pollution (*Fn func, sqlmock) in prod code, allows in test files
    def test_21_h4_denies_production_mock_pollution_allows_in_test_files(self) -> None:
        prod_file = self.tmp / "app" / "service.go"
        res_prod = agy_guard.handle_pre_write(
            {
                "toolCall": {
                    "name": "replace_file_content",
                    "args": {
                        "TargetFile": str(prod_file),
                        "ReplacementContent": "type Service struct { lookupMasterTargetsFn func() error }",
                    },
                }
            },
            mem_root=self.mem_root,
            ws_root=self.ws_root,
        )
        self.assertEqual(res_prod["decision"], "deny")
        self.assertIn("Anti-Smoke-Speculation", res_prod["reason"])

        # Same pattern inside a *_test.go file -> not denied by mock pollution check
        ws_dir = self.ws_root / "feat-x"
        ws_dir.mkdir(parents=True, exist_ok=True)
        (ws_dir / "06_laya_summary_dg1_test.json").write_text(
            json.dumps({"gate": "PASS"}), encoding="utf-8"
        )
        tr = self._write_transcript(
            [
                {
                    "tool_calls": [
                        {"name": "write_to_file", "args": {"TargetFile": str(ws_dir / "05_progress_x.md")}},
                        {"name": "write_to_file", "args": {"TargetFile": str(ws_dir / "09_tasks_solution_x.md")}},
                    ]
                },
                {"type": "USER_INPUT", "content": "APPROVE"},
            ]
        )
        test_file = self.tmp / "app" / "service_test.go"
        res_test = agy_guard.handle_pre_write(
            {
                "transcriptPath": tr,
                "toolCall": {
                    "name": "replace_file_content",
                    "args": {
                        "TargetFile": str(test_file),
                        "ReplacementContent": "type mockSvc struct { runEventsFn func() error }",
                    },
                },
            },
            mem_root=self.mem_root,
            ws_root=self.ws_root,
        )
        self.assertEqual(res_test["decision"], "ask")

    # 22. H6: Auto-injects FINAL_AUDIT_MSG whenever source code is edited
    def test_22_h6_auto_injects_final_audit_msg_on_source_edit(self) -> None:
        src_file = self.tmp / "app" / "worker.go"
        tr = self._write_transcript(
            [
                {
                    "tool_calls": [
                        {"name": "replace_file_content", "args": {"TargetFile": str(src_file)}}
                    ]
                }
            ]
        )
        res = agy_guard.handle_post_invocation(
            {"conversationId": "c22", "transcriptPath": tr},
            mem_root=self.mem_root,
            state_dir=self.state_dir,
        )
        self.assertIn("injectSteps", res)
        msg = res["injectSteps"][0]["ephemeralMessage"]
        self.assertIn("MANDATORY FINAL ADVERSARIAL AUDIT", msg)
        self.assertIn("worker.go", msg)

    # 23. H7: Blocks when audit_report_<suffix>.md is missing or incomplete after source edits
    def test_23_h7_blocks_missing_or_incomplete_audit_report(self) -> None:
        ws_dir = self.ws_root / "feat-audit"
        ws_dir.mkdir(parents=True, exist_ok=True)
        (ws_dir / "06_laya_summary_dg3_test.json").write_text(
            json.dumps({"gate": "PASS"}), encoding="utf-8"
        )
        # Write an incomplete audit_report (missing sections 2-6)
        audit_file = ws_dir / "audit_report_v1.md"
        audit_file.write_text("# Audit\n## 1. Line-by-Line git diff\n", encoding="utf-8")

        src_file = self.tmp / "app" / "worker.go"
        tr = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "APPROVE"},
                {"tool_calls": [{"name": "replace_file_content", "args": {"TargetFile": str(src_file)}}]},
                {
                    "tool_calls": [
                        {"name": "replace_file_content", "args": {"TargetFile": str(ws_dir / "05_progress_v1.md")}},
                        {"name": "write_to_file", "args": {"TargetFile": str(ws_dir / "06_validation_v1.md")}},
                        {"name": "write_to_file", "args": {"TargetFile": str(audit_file)}},
                        {
                            "name": "run_command",
                            "args": {"CommandLine": "python3 laya_gate.py run --stage dg3"},
                        },
                    ]
                },
            ]
        )
        res = agy_guard.handle_stop(
            {"conversationId": "c23", "transcriptPath": tr},
            mem_root=self.mem_root,
            ws_root=self.ws_root,
            state_dir=self.state_dir,
            run_linter=False,
        )
        self.assertEqual(res.get("decision"), "continue")
        self.assertIn("thiếu nội dung bắt buộc", res.get("reason", ""))

    # 24. H7: Passes when audit_report_<suffix>.md has all 6 required sections and post-edit DG3 PASS
    def test_24_h7_passes_with_complete_audit_report_and_post_edit_dg3(self) -> None:
        ws_dir = self.ws_root / "feat-audit-ok"
        ws_dir.mkdir(parents=True, exist_ok=True)
        (ws_dir / "06_laya_summary_dg3_test.json").write_text(
            json.dumps({"gate": "PASS"}), encoding="utf-8"
        )
        audit_file = ws_dir / "audit_report_v1.md"
        audit_file.write_text(
            "# Final Adversarial Audit Report\n"
            "## 1. Line-by-Line git diff & task critique\n"
            "## 2. Anti-Smoke-Speculation: no mockup, no hallucination, runtime trace verified\n"
            "## 3. Concurrency, Multi-worker, Timeout/Heartbeat AckWait & Watermark Continuity\n"
            "## 4. Anti-Speculation & Honesty check (không suy diễn, không báo cáo láo)\n"
            "## 5. Self-Improvement Loop & lessons check\n"
            "## 6. /laya_router DG3 verdict PASS\n",
            encoding="utf-8",
        )
        src_file = self.tmp / "app" / "worker.go"
        tr = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "APPROVE"},
                {"tool_calls": [{"name": "replace_file_content", "args": {"TargetFile": str(src_file)}}]},
                {
                    "tool_calls": [
                        {"name": "replace_file_content", "args": {"TargetFile": str(ws_dir / "05_progress_v1.md")}},
                        {"name": "write_to_file", "args": {"TargetFile": str(ws_dir / "06_validation_v1.md")}},
                        {"name": "write_to_file", "args": {"TargetFile": str(audit_file)}},
                        {
                            "name": "run_command",
                            "args": {"CommandLine": "python3 laya_gate.py run --stage dg3"},
                        },
                    ]
                },
            ]
        )
        res = agy_guard.handle_stop(
            {"conversationId": "c24", "transcriptPath": tr},
            mem_root=self.mem_root,
            ws_root=self.ws_root,
            state_dir=self.state_dir,
            run_linter=False,
        )
        self.assertEqual(res, {})

    # 25. H4a: Clean-Room mode blocks 09_tasks_solution without Clean-Room Approved Spec, allows when present, and preserves replace_file_content partial edits (F1)
    def test_25_h4a_clean_room_requires_approved_spec_and_supports_partial_replace(self) -> None:
        ws_dir = self.ws_root / "cr-ws"
        ws_dir.mkdir(parents=True, exist_ok=True)
        (ws_dir / "01_requirements_cr1.md").write_text(
            "tier: T2\nmode: clean-room\n", encoding="utf-8"
        )
        (ws_dir / "08_tasks_cr1.md").write_text("- [ ] Task 1\n", encoding="utf-8")
        sol_file = ws_dir / "09_tasks_solution_cr1.md"
        tr = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "Rebuild feature"},
                {
                    "tool_calls": [
                        {"name": "replace_file_content", "args": {"TargetFile": str(ws_dir / "05_progress_cr1.md")}}
                    ]
                },
            ]
        )
        # Missing Clean-Room Approved Spec -> deny
        res_deny = agy_guard.handle_pre_write(
            {
                "transcriptPath": tr,
                "toolCall": {
                    "name": "write_to_file",
                    "args": {"TargetFile": str(sol_file), "CodeContent": "# Solution without spec\n"},
                },
            },
            mem_root=self.mem_root,
            ws_root=self.ws_root,
        )
        self.assertEqual(res_deny.get("decision"), "deny")
        self.assertIn("Clean-Room Approved Spec", res_deny.get("reason", ""))

        # With Clean-Room Approved Spec -> ask
        sol_content = "# Solution\n## Clean-Room Approved Spec\n- R1: CR-01 — REF: legacy/pay.py:1-2\n## Footer\nOld footer\n"
        res_ok = agy_guard.handle_pre_write(
            {
                "transcriptPath": tr,
                "toolCall": {
                    "name": "write_to_file",
                    "args": {"TargetFile": str(sol_file), "CodeContent": sol_content},
                },
            },
            mem_root=self.mem_root,
            ws_root=self.ws_root,
        )
        self.assertEqual(res_ok.get("decision"), "ask")

        # Partial replace_file_content on existing file (F1) -> ask
        sol_file.write_text(sol_content, encoding="utf-8")
        res_partial = agy_guard.handle_pre_write(
            {
                "transcriptPath": tr,
                "toolCall": {
                    "name": "replace_file_content",
                    "args": {
                        "TargetFile": str(sol_file),
                        "TargetContent": "Old footer",
                        "ReplacementContent": "New footer",
                    },
                },
            },
            mem_root=self.mem_root,
            ws_root=self.ws_root,
        )
        self.assertEqual(res_partial.get("decision"), "ask")

    # 26. H4b: Clean-Room mode blocks direct source edit if session read clean_room_forbidden_sources (F2)
    def test_26_h4b_clean_room_blocks_contaminated_session_from_writing_source(self) -> None:
        ws_dir = self.ws_root / "cr-iso"
        ws_dir.mkdir(parents=True, exist_ok=True)
        (ws_dir / "01_requirements_iso.md").write_text(
            "tier: T2\nmode: clean-room\nclean_room_forbidden_sources: legacy/old_payment.py\n",
            encoding="utf-8",
        )
        (ws_dir / "06_laya_summary_dg1_test.json").write_text(
            json.dumps({"gate": "PASS"}), encoding="utf-8"
        )
        sol_file = ws_dir / "09_tasks_solution_iso.md"
        src_file = self.tmp / "app" / "new_payment.py"
        tr = self._write_transcript(
            [
                {
                    "tool_calls": [
                        {"name": "view_file", "args": {"AbsolutePath": "/repo/legacy/old_payment.py"}},
                        {"name": "replace_file_content", "args": {"TargetFile": str(ws_dir / "05_progress_iso.md")}},
                        {"name": "write_to_file", "args": {"TargetFile": str(sol_file)}},
                    ]
                },
                {"type": "USER_INPUT", "content": "APPROVE"},
            ]
        )
        res = agy_guard.handle_pre_write(
            {
                "transcriptPath": tr,
                "toolCall": {
                    "name": "write_to_file",
                    "args": {"TargetFile": str(src_file), "CodeContent": "def pay(): return True\n"},
                },
            },
            mem_root=self.mem_root,
            ws_root=self.ws_root,
        )
        self.assertEqual(res.get("decision"), "deny")
        self.assertIn("Clean-Room Isolation", res.get("reason", ""))

    # 27. H7: Clean-Room mode blocks stop when mutation_gate summary is missing or stale (F6)
    def test_27_h7_clean_room_blocks_without_fresh_mutation_summary(self) -> None:
        ws_dir = self.ws_root / "cr-stop"
        ws_dir.mkdir(parents=True, exist_ok=True)
        (ws_dir / "01_requirements_cr2.md").write_text(
            "tier: T2\nmode: clean-room\n", encoding="utf-8"
        )
        (ws_dir / "06_laya_summary_dg3_test.json").write_text(
            json.dumps({"gate": "PASS"}), encoding="utf-8"
        )
        audit_file = ws_dir / "audit_report_cr2.md"
        audit_file.write_text(
            "# Final Adversarial Audit Report\n"
            "## 1. Line-by-Line git diff & task critique\n"
            "## 2. Anti-Smoke-Speculation: no mockup, no hallucination, runtime trace verified\n"
            "## 3. Concurrency, Multi-worker, Timeout/Heartbeat AckWait & Watermark Continuity\n"
            "## 4. Anti-Speculation & Honesty check (không suy diễn, không báo cáo láo)\n"
            "## 5. Self-Improvement Loop & lessons check\n"
            "## 6. /laya_router DG3 verdict PASS\n",
            encoding="utf-8",
        )
        src_file = self.tmp / "app" / "service.py"
        tr = self._write_transcript(
            [
                {"tool_calls": [{"name": "write_to_file", "args": {"TargetFile": str(ws_dir / "09_tasks_solution_cr2.md")}}]},
                {"type": "USER_INPUT", "content": "APPROVE"},
                {"tool_calls": [{"name": "replace_file_content", "args": {"TargetFile": str(src_file)}}]},
                {
                    "tool_calls": [
                        {"name": "replace_file_content", "args": {"TargetFile": str(ws_dir / "05_progress_cr2.md")}},
                        {"name": "write_to_file", "args": {"TargetFile": str(ws_dir / "06_validation_cr2.md")}},
                        {"name": "write_to_file", "args": {"TargetFile": str(audit_file)}},
                        {"name": "run_command", "args": {"CommandLine": "python3 laya_gate.py run --stage dg3"}},
                    ]
                },
            ]
        )
        res = agy_guard.handle_stop(
            {"conversationId": "c27", "transcriptPath": tr},
            mem_root=self.mem_root,
            ws_root=self.ws_root,
            state_dir=self.state_dir,
            run_linter=False,
        )
        self.assertEqual(res.get("decision"), "continue")
        self.assertIn("Mutation Gate", res.get("reason", ""))

    # 28. H7: Clean-Room mode passes when post-edit mutation_gate summary is PASS with >=3 killed
    def test_28_h7_clean_room_passes_with_post_edit_mutation_summary(self) -> None:
        ws_dir = self.ws_root / "cr-pass"
        ws_dir.mkdir(parents=True, exist_ok=True)
        (ws_dir / "01_requirements_cr3.md").write_text(
            "tier: T2\nmode: clean-room\n", encoding="utf-8"
        )
        (ws_dir / "06_laya_summary_dg3_test.json").write_text(
            json.dumps({"gate": "PASS"}), encoding="utf-8"
        )
        (ws_dir / "06_mutation_summary_cr3_20261020T120000.json").write_text(
            json.dumps(
                {
                    "gate": "PASS",
                    "total_mutants": 3,
                    "killed_count": 3,
                    "survived_count": 0,
                    "all_restored_sha256": True,
                }
            ),
            encoding="utf-8",
        )
        audit_file = ws_dir / "audit_report_cr3.md"
        audit_file.write_text(
            "# Final Adversarial Audit Report\n"
            "## 1. Line-by-Line git diff & task critique\n"
            "## 2. Anti-Smoke-Speculation: no mockup, no hallucination, runtime trace verified\n"
            "## 3. Concurrency, Multi-worker, Timeout/Heartbeat AckWait & Watermark Continuity\n"
            "## 4. Anti-Speculation & Honesty check (không suy diễn, không báo cáo láo)\n"
            "## 5. Self-Improvement Loop & lessons check\n"
            "## 6. /laya_router DG3 verdict PASS\n",
            encoding="utf-8",
        )
        src_file = self.tmp / "app" / "service.py"
        tr = self._write_transcript(
            [
                {"tool_calls": [{"name": "write_to_file", "args": {"TargetFile": str(ws_dir / "09_tasks_solution_cr3.md")}}]},
                {"type": "USER_INPUT", "content": "APPROVE"},
                {"tool_calls": [{"name": "replace_file_content", "args": {"TargetFile": str(src_file)}}]},
                {
                    "tool_calls": [
                        {"name": "run_command", "args": {"CommandLine": "python3 mutation_gate.py --workspace cr-pass"}},
                        {"name": "replace_file_content", "args": {"TargetFile": str(ws_dir / "05_progress_cr3.md")}},
                        {"name": "write_to_file", "args": {"TargetFile": str(ws_dir / "06_validation_cr3.md")}},
                        {"name": "write_to_file", "args": {"TargetFile": str(audit_file)}},
                        {"name": "run_command", "args": {"CommandLine": "python3 laya_gate.py run --stage dg3"}},
                    ]
                },
            ]
        )
        res = agy_guard.handle_stop(
            {"conversationId": "c28", "transcriptPath": tr},
            mem_root=self.mem_root,
            ws_root=self.ws_root,
            state_dir=self.state_dir,
            run_linter=False,
        )
        self.assertEqual(res, {})

    # 29. H4b: Closed-Loop S5 -> S3 Re-Plan blocks source edit after audit_report_ until 09_tasks_solution is updated and re-approved
    def test_29_h4b_blocks_source_edit_after_s5_audit_until_s3_replan_and_new_approve(self) -> None:
        ws_dir = self.ws_root / "feat-replan"
        ws_dir.mkdir(parents=True, exist_ok=True)
        (ws_dir / "06_laya_summary_dg1_test.json").write_text(
            json.dumps({"gate": "PASS"}), encoding="utf-8"
        )
        sol_file = ws_dir / "09_tasks_solution_rp.md"
        aud_file = ws_dir / "audit_report_rp.md"
        src_file = self.tmp / "app" / "service.py"

        # Case A: audit_report_ written AFTER 09_tasks_solution -> direct source edit denied
        tr_locked = self._write_transcript(
            [
                {
                    "tool_calls": [
                        {"name": "replace_file_content", "args": {"TargetFile": str(ws_dir / "05_progress_rp.md")}},
                        {"name": "write_to_file", "args": {"TargetFile": str(sol_file)}},
                    ]
                },
                {"type": "USER_INPUT", "content": "APPROVE"},
                {"tool_calls": [{"name": "replace_file_content", "args": {"TargetFile": str(src_file)}}]},
                {"tool_calls": [{"name": "write_to_file", "args": {"TargetFile": str(aud_file)}}]},
            ]
        )
        res_locked = agy_guard.handle_pre_write(
            {
                "transcriptPath": tr_locked,
                "toolCall": {
                    "name": "replace_file_content",
                    "args": {"TargetFile": str(src_file), "ReplacementContent": "x = 2\n"},
                },
            },
            mem_root=self.mem_root,
            ws_root=self.ws_root,
        )
        self.assertEqual(res_locked.get("decision"), "deny")
        self.assertIn("S5 -> S3 -> S4 Self-Healing Loop", res_locked.get("reason", ""))

        # Case B: Agent updates 09_tasks_solution AFTER audit_report_ -> immediately unlocked ("ask") WITHOUT needing a second USER_INPUT APPROVE
        tr_replanned = self._write_transcript(
            [
                {
                    "tool_calls": [
                        {"name": "replace_file_content", "args": {"TargetFile": str(ws_dir / "05_progress_rp.md")}},
                        {"name": "write_to_file", "args": {"TargetFile": str(sol_file)}},
                    ]
                },
                {"type": "USER_INPUT", "content": "APPROVE"},
                {"tool_calls": [{"name": "replace_file_content", "args": {"TargetFile": str(src_file)}}]},
                {"tool_calls": [{"name": "write_to_file", "args": {"TargetFile": str(aud_file)}}]},
                {"tool_calls": [{"name": "replace_file_content", "args": {"TargetFile": str(sol_file)}}]},
            ]
        )
        res_unlocked = agy_guard.handle_pre_write(
            {
                "transcriptPath": tr_replanned,
                "toolCall": {
                    "name": "replace_file_content",
                    "args": {"TargetFile": str(src_file), "ReplacementContent": "x = 3\n"},
                },
            },
            mem_root=self.mem_root,
            ws_root=self.ws_root,
        )
        self.assertEqual(res_unlocked.get("decision"), "ask")

    # 30. H6: Loop prevention counter escalates on >=3 consecutive check failures and resets to 0 on pass
    def test_30_h6_loop_prevention_escalates_on_three_consecutive_failures_and_resets_on_pass(self) -> None:
        proj = self.tmp / "loop_proj"
        proj.mkdir(parents=True, exist_ok=True)
        flag_file = proj / "pass.flag"
        (proj / ".agent-project.json").write_text(
            json.dumps(
                {
                    "version": 1,
                    "components": [
                        {
                            "name": "worker",
                            "path": ".",
                            "checks": [f"test -f {flag_file}"],
                        }
                    ],
                }
            ),
            encoding="utf-8",
        )
        src_file = proj / "worker.py"
        src_file.write_text("x = 1\n", encoding="utf-8")

        steps_list = [{"type": "USER_INPUT", "content": "APPROVE"}]
        for attempt in range(1, 4):
            steps_list.append(
                {"tool_calls": [{"name": "replace_file_content", "args": {"TargetFile": str(src_file)}}]}
            )
            tr = self._write_transcript(steps_list)
            res = agy_guard.handle_post_invocation(
                {"conversationId": "c30", "transcriptPath": tr},
                mem_root=self.mem_root,
                state_dir=self.state_dir,
            )
            msg = res["injectSteps"][0]["ephemeralMessage"]
            if attempt < 3:
                self.assertNotIn("H6 EXECUTION MONITOR", msg)
            else:
                self.assertIn("H6 EXECUTION MONITOR", msg)
                self.assertIn("Rule #15 Escalation", msg)

        # Now make the check pass -> loop counter resets to 0
        flag_file.write_text("ok", encoding="utf-8")
        steps_list.append(
            {"tool_calls": [{"name": "replace_file_content", "args": {"TargetFile": str(src_file)}}]}
        )
        tr_pass = self._write_transcript(steps_list)
        res_pass = agy_guard.handle_post_invocation(
            {"conversationId": "c30", "transcriptPath": tr_pass},
            mem_root=self.mem_root,
            state_dir=self.state_dir,
        )
        msg_pass = res_pass["injectSteps"][0]["ephemeralMessage"]
        self.assertNotIn("H6 EXECUTION MONITOR", msg_pass)
        self.assertEqual((self.state_dir / "c30.0.loop").read_text(encoding="utf-8"), "0")

    # 31. H6 & H7: Embed VERBATIM_USER_AUDIT_PROMPT and enforce mandatory n==0 adversarial stop-bounce
    def test_31_h6_and_h7_enforce_verbatim_user_audit_prompt_and_first_stop_bounce(self) -> None:
        src_file = self.tmp / "app" / "feature.py"
        src_file.parent.mkdir(parents=True, exist_ok=True)
        src_file.write_text("x = 1\n", encoding="utf-8")

        tr_h6 = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "APPROVE"},
                {"tool_calls": [{"name": "replace_file_content", "args": {"TargetFile": str(src_file)}}]},
            ]
        )
        res_h6 = agy_guard.handle_post_invocation(
            {"conversationId": "c31", "transcriptPath": tr_h6},
            mem_root=self.mem_root,
            state_dir=self.state_dir,
        )
        msg_h6 = res_h6["injectSteps"][0]["ephemeralMessage"]
        self.assertIn(agy_guard.VERBATIM_USER_AUDIT_PROMPT, msg_h6)

        # H7 Pass #1 (n == 0) with run_linter=True MUST bounce with VERBATIM_USER_AUDIT_PROMPT and flag missing git diff
        res_stop_1 = agy_guard.handle_stop(
            {"conversationId": "c31", "transcriptPath": tr_h6},
            mem_root=self.mem_root,
            ws_root=self.ws_root,
            state_dir=self.state_dir,
            run_linter=True,
        )
        self.assertEqual(res_stop_1.get("decision"), "continue")
        self.assertIn("MANDATORY ADVERSARIAL STOP-AUDIT", res_stop_1.get("reason", ""))
        self.assertIn("Line-by-Line Diff: chưa chạy `git diff`", res_stop_1.get("reason", ""))
        self.assertIn(agy_guard.VERBATIM_USER_AUDIT_PROMPT, res_stop_1.get("reason", ""))
        self.assertEqual((self.state_dir / "c31.0.stop").read_text(encoding="utf-8"), "1")

        # H7 Pass #2 (n == 1) when miss is non-empty also includes VERBATIM_USER_AUDIT_PROMPT
        res_stop_2 = agy_guard.handle_stop(
            {"conversationId": "c31", "transcriptPath": tr_h6},
            mem_root=self.mem_root,
            ws_root=self.ws_root,
            state_dir=self.state_dir,
            run_linter=False,
        )
        self.assertEqual(res_stop_2.get("decision"), "continue")
        self.assertIn(agy_guard.VERBATIM_USER_AUDIT_PROMPT, res_stop_2.get("reason", ""))
        self.assertEqual((self.state_dir / "c31.0.stop").read_text(encoding="utf-8"), "2")

    # 32. active_ws: chuỗi lệnh `find -not -path '*/memory/workspaces/*'` không được coi là workspace
    def test_32_active_ws_ignores_glob_in_command(self) -> None:
        cmd = f"find . -not -path '*{self.ws_root}/*' -not -path '*/.git/*'"
        st = [{"tool_calls": [{"name": "run_command", "args": {"CommandLine": cmd}}]}]
        self.assertIsNone(agy_guard.active_ws(st, self.ws_root))

    # 33. active_ws: match rác phía trước không che match workspace có thật phía sau
    def test_33_active_ws_returns_existing_workspace(self) -> None:
        (self.ws_root / "real-ws").mkdir()
        cmd = f"ls '{self.ws_root}/*' && cat {self.ws_root}/real-ws/05_progress_x.md"
        st = [{"tool_calls": [{"name": "run_command", "args": {"CommandLine": cmd}}]}]
        self.assertEqual(agy_guard.active_ws(st, self.ws_root), "real-ws")

    # 34. active_ws: tên slug hợp lệ nhưng thư mục không tồn tại -> None
    def test_34_active_ws_nonexistent_slug_none(self) -> None:
        st = [{"tool_calls": [{"name": "read_file", "args": {"Path": f"{self.ws_root}/ghost-ws/01_r.md"}}]}]
        self.assertIsNone(agy_guard.active_ws(st, self.ws_root))

    # 35. is_src: script trong thư mục scratch của agent không phải source; file dự án vẫn là source
    def test_35_is_src_excludes_scratch_roots(self) -> None:
        old = agy_guard.SCRATCH_ROOTS
        agy_guard.SCRATCH_ROOTS = (self.tmp / "brain",)
        try:
            self.assertFalse(agy_guard.is_src(str(self.tmp / "brain" / "conv" / "scratch" / "a.py")))
            self.assertTrue(agy_guard.is_src(str(self.tmp / "app" / "a.py")))
        finally:
            agy_guard.SCRATCH_ROOTS = old

    # 36. src_edits: write bị deny (status ERROR) không tính; DONE tính; không khớp số kết quả -> vẫn tính
    def test_36_src_edits_skips_failed_write(self) -> None:
        f = str(self.tmp / "app" / "a.go")
        call = {"tool_calls": [{"name": "write_file", "args": {"Path": f}}]}
        self.assertEqual(agy_guard.src_edits([call, {"type": "GENERIC", "status": "ERROR"}]), [])
        self.assertEqual(agy_guard.src_edits([call, {"type": "GENERIC", "status": "DONE"}]), [(0, f)])
        self.assertEqual(agy_guard.src_edits([call]), [(0, f)])

    # 37. H7: turn chỉ đọc workspace (ls/grep) không chạy verify_governance
    def test_37_h7_read_only_workspace_turn_not_linted(self) -> None:
        ws_dir = self.ws_root / "feat-ro"
        ws_dir.mkdir(parents=True, exist_ok=True)
        tr = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "xem giúp workspace"},
                {"tool_calls": [{"name": "run_command", "args": {"CommandLine": f"ls {ws_dir}/ && grep -n x {ws_dir}/05_progress_a.md"}}]},
            ]
        )
        res = agy_guard.handle_stop(
            {"conversationId": "c37", "transcriptPath": tr},
            mem_root=self.mem_root, ws_root=self.ws_root, state_dir=self.state_dir, run_linter=True,
        )
        self.assertEqual(res, {})
        self.assertFalse(agy_guard.wrote_workspace([{"tool_calls": [{"name": "run_command", "args": {"CommandLine": f"ls {ws_dir}/"}}]}]))
        self.assertFalse(agy_guard.wrote_workspace([{"tool_calls": [{"name": "run_command", "args": {"CommandLine": f"grep -n x {ws_dir}/a.md 2>&1 >/dev/null"}}]}]))
        self.assertTrue(agy_guard.wrote_workspace([{"tool_calls": [{"name": "run_command", "args": {"CommandLine": f"echo x >> {ws_dir}/05_progress_a.md"}}]}]))

    # 38. H7: close_task.py check/finalize thay cho git diff + DG3 + 05_progress; lý do chặn có CLOSE_HINT
    def test_38_h7_accepts_close_task_and_shows_hint(self) -> None:
        ws_dir = self.ws_root / "feat-ct"
        ws_dir.mkdir(parents=True, exist_ok=True)
        (ws_dir / "06_laya_summary_dg3_t.json").write_text(json.dumps({"gate": "PASS"}), encoding="utf-8")
        src_file = self.tmp / "app" / "svc.go"
        tr = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "approve"},
                {"tool_calls": [{"name": "replace_file_content", "args": {"TargetFile": str(src_file)}}]},
                {"tool_calls": [{"name": "run_command", "args": {"CommandLine": f"python3 tooling/close_task.py check --workspace feat-ct --claims {ws_dir}/c.json --test 'go test ./...'"}}]},
                {"tool_calls": [{"name": "run_command", "args": {"CommandLine": "python3 tooling/close_task.py finalize --workspace feat-ct --suffix x --note ok"}}]},
            ]
        )
        res = agy_guard.handle_stop(
            {"conversationId": "c38", "transcriptPath": tr},
            mem_root=self.mem_root, ws_root=self.ws_root, state_dir=self.state_dir, run_linter=False,
        )
        reason = res.get("reason", "")
        self.assertEqual(res.get("decision"), "continue")  # vẫn thiếu audit_report
        self.assertIn("audit_report", reason)
        self.assertNotIn("DG3: chưa chạy lại", reason)
        self.assertNotIn("05_progress: chưa append", reason)
        self.assertIn("close_task.py finalize --workspace feat-ct", reason)

    # 39. H4: APPROVE trong USER_INPUT mở turn có ghi 09 (+DG1 PASS) -> ask (không force_ask)
    def test_39_h4_same_turn_approve_accepted(self) -> None:
        ws_dir = self.ws_root / "feat-x"
        ws_dir.mkdir(parents=True, exist_ok=True)
        (ws_dir / "06_laya_summary_dg1_test.json").write_text(json.dumps({"gate": "PASS"}), encoding="utf-8")
        tr = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "approve sửa lỗi X"},
                {
                    "tool_calls": [
                        {"name": "write_to_file", "args": {"TargetFile": str(ws_dir / "05_progress_x.md")}},
                        {"name": "write_to_file", "args": {"TargetFile": str(ws_dir / "09_tasks_solution_x.md")}},
                    ]
                },
            ]
        )
        res = agy_guard.handle_pre_write(
            {
                "transcriptPath": tr,
                "toolCall": {"name": "replace_file_content", "args": {"TargetFile": str(self.tmp / "app" / "service.go"), "ReplacementContent": "package main"}},
            },
            mem_root=self.mem_root,
            ws_root=self.ws_root,
        )
        self.assertEqual(res["decision"], "ask")

    # 40. approval_scan_start: task thường lùi về USER_INPUT mở turn; clean-room chỉ sau 09
    def test_40_approval_scan_start_clean_room_strict(self) -> None:
        st = [{"type": "USER_INPUT"}, {"tool_calls": []}, {"tool_calls": []}]
        self.assertEqual(agy_guard.approval_scan_start(st, 2, clean_room=False), 0)
        self.assertEqual(agy_guard.approval_scan_start(st, 2, clean_room=True), 3)
        self.assertEqual(agy_guard.approval_scan_start(st, -1, clean_room=False), 0)

    def _h5(self, cmd: str) -> dict:
        return agy_guard.handle_pre_command({"toolCall": {"name": "run_command", "args": {"CommandLine": cmd}}})

    # 41. H5: lệnh cấm chỉ nằm trong thân heredoc GHI RA FILE -> không chặn
    def test_41_h5_file_heredoc_body_not_denied(self) -> None:
        cmd = "cat > ws/01_req.md <<'EOF'\n- giữ cổng H5: cấm git push, git reset --hard\nEOF\necho done"
        self.assertEqual(self._h5(cmd)["decision"], "ask")
        self.assertEqual(self._h5("tee -a ws/05.md <<EOF\ngit push origin main\nEOF")["decision"], "ask")
        # T8: phần đuôi có $(date) (không thực thi file vừa ghi) vẫn được bỏ thân heredoc
        self.assertEqual(self._h5('cat > ws/a.md <<EOF\ngit push\nEOF\necho "- [$(date +%F)] START" >> ws/05.md')["decision"], "ask")

    # 42. H5: vẫn chặn lệnh cấm ngoài heredoc / heredoc chảy vào trình thông dịch
    def test_42_h5_exec_heredocs_still_denied(self) -> None:
        for cmd in (
            "git push origin main",
            "bash <<EOF\ngit push origin main\nEOF",
            "cat <<EOF | sh\ngit push origin main\nEOF",
            "cat > f.md <<EOF\nx\nEOF\ngit push origin main",
            "cat > f.md <<EOF && git push origin main\nx\nEOF",
            'bash -c "$(cat > /tmp/x <<EOF\ngit push origin main\nEOF\n)"',
            "tee >(bash) <<EOF\ngit push origin main\nEOF",
            "cat > f.txt <<EOF\ngit push origin main\nEOF\nbash f.txt",
            "cat > run <<EOF\ngit push origin main\nEOF\nchmod +x run && ./run",
            "cat > f.txt <<EOF\ngit push origin main\nEOF\n. f.txt",
        ):
            with self.subTest(cmd=cmd):
                self.assertEqual(self._h5(cmd)["decision"], "deny")

    # 43. H7 Rule 5: bỏ qua lượt ghi lessons.md bị chặn/lỗi (status == ERROR) cả đơn lẻ lẫn trong batch nhiều tool
    def test_43_h7_ignores_failed_or_denied_lessons_edit(self) -> None:
        lessons_path = str(self.mem_root / "global" / "lessons.md")
        tr_single = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "audit security"},
                {
                    "type": "PLANNER_RESPONSE",
                    "tool_calls": [
                        {"name": "edit_file", "args": {"Path": lessons_path, "Target": "old", "Replacement": "new"}},
                    ],
                },
                {"type": "GENERIC", "status": "ERROR"},
            ]
        )
        res_single = agy_guard.handle_stop(
            {"conversationId": "c43a", "transcriptPath": tr_single},
            mem_root=self.mem_root,
            ws_root=self.ws_root,
            state_dir=self.state_dir,
            run_linter=False,
        )
        self.assertEqual(res_single, {})

        tr_batch = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "audit security"},
                {
                    "type": "PLANNER_RESPONSE",
                    "tool_calls": [
                        {"name": "read_file", "args": {"Path": lessons_path}},
                        {"name": "replace_file_content", "args": {"TargetFile": lessons_path}},
                    ],
                },
                {"type": "GENERIC", "status": "DONE"},
                {"type": "GENERIC", "status": "ERROR"},
            ]
        )
        res_batch = agy_guard.handle_stop(
            {"conversationId": "c43b", "transcriptPath": tr_batch},
            mem_root=self.mem_root,
            ws_root=self.ws_root,
            state_dir=self.state_dir,
            run_linter=False,
        )
        self.assertEqual(res_batch, {})

    # 44. H7 Rule 5: vẫn chặn chặt khi ghi lessons.md thành công (DONE) hoặc transcript không có GENERIC step
    def test_44_h7_enforces_lessons_sync_on_successful_or_unannotated_edit(self) -> None:
        lessons_path = str(self.mem_root / "global" / "lessons.md")
        tr_done = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "ghi lesson"},
                {
                    "type": "PLANNER_RESPONSE",
                    "tool_calls": [
                        {"name": "edit_file", "args": {"Path": lessons_path, "Target": "a", "Replacement": "a\nb"}},
                    ],
                },
                {"type": "GENERIC", "status": "DONE"},
            ]
        )
        res_done = agy_guard.handle_stop(
            {"conversationId": "c44a", "transcriptPath": tr_done},
            mem_root=self.mem_root,
            ws_root=self.ws_root,
            state_dir=self.state_dir,
            run_linter=False,
        )
        self.assertEqual(res_done.get("decision"), "continue")
        self.assertIn("Lessons Index Sync", res_done.get("reason", ""))

        tr_unannotated = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "ghi lesson"},
                {"tool_calls": [{"name": "replace_file_content", "args": {"TargetFile": lessons_path}}]},
            ]
        )
        res_unannotated = agy_guard.handle_stop(
            {"conversationId": "c44b", "transcriptPath": tr_unannotated},
            mem_root=self.mem_root,
            ws_root=self.ws_root,
            state_dir=self.state_dir,
            run_linter=False,
        )
        self.assertEqual(res_unannotated.get("decision"), "continue")
        self.assertIn("Lessons Index Sync", res_unannotated.get("reason", ""))

        tr_synced = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "ghi lesson"},
                {
                    "type": "PLANNER_RESPONSE",
                    "tool_calls": [
                        {"name": "edit_file", "args": {"Path": lessons_path, "Target": "a", "Replacement": "a\nb"}},
                    ],
                },
                {"type": "GENERIC", "status": "DONE"},
                {
                    "type": "PLANNER_RESPONSE",
                    "tool_calls": [
                        {"name": "run_command", "args": {"CommandLine": "python3 tooling/build_lessons_index.py"}},
                    ],
                },
                {"type": "GENERIC", "status": "DONE"},
            ]
        )
        res_synced = agy_guard.handle_stop(
            {"conversationId": "c44c", "transcriptPath": tr_synced},
            mem_root=self.mem_root,
            ws_root=self.ws_root,
            state_dir=self.state_dir,
            run_linter=False,
        )
        self.assertEqual(res_synced, {})

    # 45. H7 Pass #1 (n == 0) MUST ALWAYS bounce when src edited & run_linter=True, even if miss is empty
    def test_45_h7_pass1_always_bounces_even_when_miss_empty(self) -> None:
        import subprocess
        from unittest import mock

        proj = self.tmp / "proj45"
        proj.mkdir(parents=True, exist_ok=True)
        subprocess.run(["git", "-C", str(proj), "init", "-q"], check=True)
        src_file = proj / "svc.py"
        src_file.write_text("X = 1\n", encoding="utf-8")
        (proj / ".agent-project.json").write_text(
            json.dumps({
                "components": [{
                    "name": "svc",
                    "path": ".",
                    "test": "python3 -m unittest discover",
                    "runtime_check": "python3 svc.py",
                }]
            }),
            encoding="utf-8",
        )
        ws_dir = self.ws_root / "feat-p45"
        (ws_dir / "06_evidence").mkdir(parents=True, exist_ok=True)
        (ws_dir / "06_laya_summary_dg3_t.json").write_text(json.dumps({"gate": "PASS"}), encoding="utf-8")

        sys.path.insert(0, str(agy_guard.AGENT / "tooling"))
        import evidence_run

        fp = evidence_run.source_fingerprint(proj)
        ev_u = "EV-20261201T172000-aa11"
        ev_r = "EV-20261201T172001-bb22"
        (ws_dir / "06_evidence" / f"{ev_u}.json").write_text(
            json.dumps({"id": ev_u, "cmd": "python3 -m unittest discover -v", "cwd": str(proj), "kind": "unit", "exit": 0, "stdout_tail": "OK", "src_fingerprint": fp, "skipped_tests_flag": False}),
            encoding="utf-8",
        )
        (ws_dir / "06_evidence" / f"{ev_r}.json").write_text(
            json.dumps({"id": ev_r, "cmd": "python3 svc.py", "cwd": str(proj), "kind": "runtime", "exit": 0, "stdout_tail": "OK", "src_fingerprint": fp, "skipped_tests_flag": False}),
            encoding="utf-8",
        )
        audit_file = ws_dir / "audit_report_p45.md"
        audit_file.write_text(
            "# Audit\n"
            "## 1. Line-by-line git diff\n"
            f"- Unit test PASS ({ev_u})\n"
            "## 2. Chống mockup/smoke và trace runtime thật\n"
            f"- Chạy thật runtime OK ({ev_r})\n"
            "## 3. Concurrency timeout heartbeat watermark\n"
            "## 4. Không suy diễn, không báo cáo láo\n"
            "## 5. Self-improvement lessons\n"
            "## 6. /laya_router DG3\n"
            f"- DG3 PASS ({ev_u})\n",
            encoding="utf-8",
        )
        tr = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "APPROVE"},
                {"tool_calls": [{"name": "edit_file", "args": {"Path": str(src_file)}}]},
                {
                    "tool_calls": [
                        {"name": "run_command", "args": {"CommandLine": "git diff"}},
                        {"name": "run_command", "args": {"CommandLine": "python3 tooling/evidence_run.py --workspace feat-p45 --kind unit -- python3 -m unittest discover -v"}},
                        {"name": "run_command", "args": {"CommandLine": "python3 tooling/evidence_run.py --workspace feat-p45 --kind runtime -- python3 svc.py"}},
                        {"name": "run_command", "args": {"CommandLine": "python3 tooling/laya_gate.py run --stage dg3"}},
                        {"name": "write_file", "args": {"Path": str(audit_file)}},
                        {"name": "edit_file", "args": {"Path": str(ws_dir / "05_progress_p45.md")}},
                    ]
                },
            ]
        )
        real_run = subprocess.run
        ok_proc = mock.Mock(returncode=0, stdout="PASSED", stderr="")

        def fake_run(cmd, *a, **kw):
            if isinstance(cmd, list) and any("verify_governance.py" in str(x) for x in cmd):
                return ok_proc
            return real_run(cmd, *a, **kw)

        with mock.patch.object(agy_guard.subprocess, "run", side_effect=fake_run):
            r1 = agy_guard.handle_stop(
                {"conversationId": "c45", "transcriptPath": tr},
                mem_root=self.mem_root, ws_root=self.ws_root, state_dir=self.state_dir, run_linter=True,
            )
            self.assertEqual(r1.get("decision"), "continue")
            self.assertIn("MANDATORY ADVERSARIAL STOP-AUDIT", r1.get("reason", ""))
            # Pass #2 (n == 1) with zero miss -> allowed to stop
            r2 = agy_guard.handle_stop(
                {"conversationId": "c45", "transcriptPath": tr},
                mem_root=self.mem_root, ws_root=self.ws_root, state_dir=self.state_dir, run_linter=True,
            )
            self.assertEqual(r2, {})

    # 46. H7: Khôi phục DG2 bắt buộc khi đã tạo 09_tasks_solution (không cho bỏ qua khi thiếu dg2)
    def test_46_h7_requires_dg2_pass_on_solution(self) -> None:
        ws_dir = self.ws_root / "feat-dg2"
        ws_dir.mkdir(parents=True, exist_ok=True)
        (ws_dir / "06_laya_summary_dg1_t.json").write_text(json.dumps({"gate": "PASS"}), encoding="utf-8")
        tr = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "lập plan"},
                {
                    "tool_calls": [
                        {"name": "write_file", "args": {"Path": str(ws_dir / "05_progress_x.md")}},
                        {"name": "write_file", "args": {"Path": str(ws_dir / "09_tasks_solution_x.md")}},
                    ]
                },
            ]
        )
        res = agy_guard.handle_stop(
            {"conversationId": "c46", "transcriptPath": tr},
            mem_root=self.mem_root, ws_root=self.ws_root, state_dir=self.state_dir, run_linter=False,
        )
        self.assertEqual(res.get("decision"), "continue")
        self.assertIn("DG2:", res.get("reason", ""))

    # 47. H7: Chặn runtime_check bị ERROR, manifest thiếu runtime_check không có biên lai runtime thật, test bị subset/-skip, và audit_report có biên lai cũ
    def test_47_h7_blocks_fake_runtime_skip_test_and_stale_audit(self) -> None:
        import subprocess
        from unittest import mock

        proj = self.tmp / "proj47"
        proj.mkdir(parents=True, exist_ok=True)
        subprocess.run(["git", "-C", str(proj), "init", "-q"], check=True)
        src_file = proj / "worker.go"
        src_file.write_text("package main\n", encoding="utf-8")
        (proj / ".agent-project.json").write_text(
            json.dumps({
                "components": [{
                    "name": "worker",
                    "path": ".",
                    "test": "go test ./... -count=1",
                }]
            }),
            encoding="utf-8",
        )
        ws_dir = self.ws_root / "feat-p47"
        (ws_dir / "06_evidence").mkdir(parents=True, exist_ok=True)
        (ws_dir / "06_laya_summary_dg3_t.json").write_text(json.dumps({"gate": "PASS"}), encoding="utf-8")

        sys.path.insert(0, str(agy_guard.AGENT / "tooling"))
        import evidence_run

        stale_fp = evidence_run.source_fingerprint(proj)
        src_file.write_text("package main\n// edited\n", encoding="utf-8")
        fresh_fp = evidence_run.source_fingerprint(proj)

        ev_skip = "EV-20261201T172100-cc11"
        ev_wc = "EV-20261201T172101-dd22"
        (ws_dir / "06_evidence" / f"{ev_skip}.json").write_text(
            json.dumps({"id": ev_skip, "cmd": "go test ./pkg/sub -skip TestLive -count=1", "cwd": str(proj), "kind": "unit", "exit": 0, "stdout_tail": "OK", "src_fingerprint": stale_fp, "skipped_tests_flag": True}),
            encoding="utf-8",
        )
        (ws_dir / "06_evidence" / f"{ev_wc}.json").write_text(
            json.dumps({"id": ev_wc, "cmd": "wc -l worker.go", "cwd": str(proj), "kind": "runtime", "exit": 0, "stdout_tail": "2 worker.go", "src_fingerprint": fresh_fp, "skipped_tests_flag": False}),
            encoding="utf-8",
        )
        audit_file = ws_dir / "audit_report_p47.md"
        audit_file.write_text(
            "# Audit\n"
            "## 1. Line-by-line git diff\n"
            f"- Unit test PASS ({ev_skip})\n"
            "## 2. Chống mockup/smoke và trace runtime\n"
            f"- Chạy thật runtime OK ({ev_wc})\n"
            "## 3. Concurrency timeout heartbeat watermark\n"
            "## 4. Không suy diễn, không báo cáo láo\n"
            "## 5. Self-improvement lessons\n"
            "## 6. /laya_router DG3\n"
            f"- DG3 PASS ({ev_skip})\n",
            encoding="utf-8",
        )
        tr = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "APPROVE"},
                {"tool_calls": [{"name": "edit_file", "args": {"Path": str(src_file)}}]},
                {
                    "tool_calls": [
                        {"name": "run_command", "args": {"CommandLine": "git diff"}},
                        {"name": "run_command", "args": {"CommandLine": "python3 tooling/evidence_run.py --workspace feat-p47 --kind unit -- go test ./pkg/sub -skip TestLive -count=1"}},
                        {"name": "run_command", "args": {"CommandLine": "python3 tooling/evidence_run.py --workspace feat-p47 --kind runtime -- wc -l worker.go"}},
                        {"name": "run_command", "args": {"CommandLine": "python3 tooling/laya_gate.py run --stage dg3"}},
                        {"name": "write_file", "args": {"Path": str(audit_file)}},
                        {"name": "edit_file", "args": {"Path": str(ws_dir / "05_progress_p47.md")}},
                    ]
                },
            ]
        )
        real_run = subprocess.run
        ok_proc = mock.Mock(returncode=0, stdout="PASSED", stderr="")

        def fake_run(cmd, *a, **kw):
            if isinstance(cmd, list) and any("verify_governance.py" in str(x) for x in cmd):
                return ok_proc
            return real_run(cmd, *a, **kw)

        with mock.patch.object(agy_guard.subprocess, "run", side_effect=fake_run):
            res = agy_guard.handle_stop(
                {"conversationId": "c47", "transcriptPath": tr},
                mem_root=self.mem_root, ws_root=self.ws_root, state_dir=self.state_dir, run_linter=True,
            )
        reason = res.get("reason", "")
        self.assertEqual(res.get("decision"), "continue")
        self.assertIn("Anti-Fake-Evidence (H7 full audit_report)", reason)
        self.assertIn("chưa khai báo `runtime_check`", reason)
        self.assertIn("chưa chạy full `go test ./... -count=1`", reason)

        # Kiểm thêm _cmd_succeeded_since chặn runtime_check có status == ERROR
        tr_err = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "APPROVE"},
                {"type": "PLANNER_RESPONSE", "tool_calls": [{"name": "edit_file", "args": {"Path": str(src_file)}}]},
                {"type": "GENERIC", "status": "DONE"},
                {"type": "PLANNER_RESPONSE", "tool_calls": [{"name": "run_command", "args": {"CommandLine": "curl -sf http://127.0.0.1:8080/health"}}]},
                {"type": "GENERIC", "status": "ERROR"},
            ]
        )
        self.assertFalse(agy_guard._cmd_succeeded_since(agy_guard.steps({"transcriptPath": tr_err}), r"curl -sf", 1))

    def test_48_h1_probe_decision_engines_vega_primary_and_fallback(self) -> None:
        from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
        from threading import Thread
        from unittest import mock

        class _OkHealth(BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(b'{"status":"ok"}')

            def log_message(self, *args):
                pass

        srv = ThreadingHTTPServer(("127.0.0.1", 0), _OkHealth)
        t = Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            url = f"http://127.0.0.1:{srv.server_address[1]}/health"
            with mock.patch.object(agy_guard.subprocess, "run", return_value=mock.Mock(returncode=1)):
                status_up = agy_guard._probe_decision_engines(vega_health_url=url, laya_port=1)
            self.assertIn("VegaML: UP", status_up)
            self.assertIn("Laya: DOWN", status_up)
        finally:
            srv.shutdown()
            srv.server_close()

        with mock.patch.object(agy_guard.subprocess, "run", return_value=mock.Mock(returncode=0)):
            status_fb = agy_guard._probe_decision_engines(vega_health_url="http://127.0.0.1:1/health", laya_port=1)
        self.assertIn("VegaML: DOWN", status_fb)
        self.assertIn("Laya: UP (fallback)", status_fb)

        with mock.patch.object(agy_guard.subprocess, "run", return_value=mock.Mock(returncode=1)):
            status_down = agy_guard._probe_decision_engines(vega_health_url="http://127.0.0.1:1/health", laya_port=1)
        self.assertIn("DOWN", status_down)

    def test_49_h7_multiline_dg3_and_git_diff_commands_accepted(self) -> None:
        ws_dir = self.ws_root / "feat-p49"
        ws_dir.mkdir(parents=True, exist_ok=True)
        (ws_dir / "06_laya_summary_dg3_20261207T170000.json").write_text(
            json.dumps({"gate": "PASS"}), encoding="utf-8"
        )
        audit_file = ws_dir / "audit_report_p49.md"
        audit_file.write_text(
            "# Audit\n"
            "## 1. Line-by-line git diff\n"
            "## 2. Chống mockup/smoke và trace runtime\n"
            "## 3. Concurrency timeout heartbeat watermark\n"
            "## 4. Không suy diễn, không báo cáo láo\n"
            "## 5. Self-improvement lessons\n"
            "## 6. /laya_router DG3\n",
            encoding="utf-8",
        )
        src_file = self.tmp / "app.py"
        src_file.write_text("x = 1\n", encoding="utf-8")
        tr = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "APPROVE"},
                {"tool_calls": [{"name": "edit_file", "args": {"Path": str(src_file)}}]},
                {
                    "tool_calls": [
                        {"name": "run_command", "args": {"CommandLine": "git -C /tmp \\\n  diff --stat"}},
                        {"name": "run_command", "args": {"CommandLine": "python3 tooling/laya_gate.py run \\\n  --stage dg3 \\\n  --workspace feat-p49"}},
                        {"name": "write_file", "args": {"Path": str(audit_file)}},
                        {"name": "edit_file", "args": {"Path": str(ws_dir / "05_progress_p49.md")}},
                    ]
                },
            ]
        )
        # Skip Pass #1 stop-audit to assert miss list directly
        (self.state_dir / "c49.0.stop").write_text("1", encoding="utf-8")
        from unittest import mock

        ok_proc = mock.Mock(returncode=0, stdout="PASSED", stderr="")
        with mock.patch.object(agy_guard.subprocess, "run", return_value=ok_proc):
            res = agy_guard.handle_stop(
                {"conversationId": "c49", "transcriptPath": tr},
                mem_root=self.mem_root,
                ws_root=self.ws_root,
                state_dir=self.state_dir,
                run_linter=True,
            )
        self.assertEqual(res, {}, f"Unexpected H7 block on multiline git diff / dg3: {res}")

    def test_50_w01_h7_fail_audited_records_unresolved_at_cap(self) -> None:
        ws_dir = self.ws_root / "feat-w01"
        ws_dir.mkdir(parents=True, exist_ok=True)
        prog = ws_dir / "05_progress_w01.md"
        prog.write_text("# 05\n- [2026-12-08T09:00:00+07:00] [Agent:Test] START\n", encoding="utf-8")
        src_file = self.tmp / "w01.py"
        src_file.write_text("x = 1\n", encoding="utf-8")
        tr = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "APPROVE"},
                {"tool_calls": [{"name": "edit_file", "args": {"Path": str(prog)}}]},
                {"tool_calls": [{"name": "edit_file", "args": {"Path": str(src_file)}}]},
            ]
        )
        (self.state_dir / "cw01.0.stop").write_text("3", encoding="utf-8")
        res = agy_guard.handle_stop(
            {"conversationId": "cw01", "transcriptPath": tr},
            mem_root=self.mem_root,
            ws_root=self.ws_root,
            state_dir=self.state_dir,
            run_linter=False,
        )
        self.assertEqual(res, {})
        unres = self.state_dir / "cw01.unresolved.json"
        self.assertTrue(unres.is_file())
        data = json.loads(unres.read_text(encoding="utf-8"))
        self.assertTrue(data["miss"])
        self.assertIn("[H7_UNRESOLVED]", prog.read_text(encoding="utf-8"))

    def test_51_w02_ast_python_mock_guard_and_h5_indirect_script(self) -> None:
        # String literal mentioning mock word in Python production code is allowed by AST guard
        clean_py = '"""Guard message mentioning ' + "sql" + 'mock and ' + "fake" + 'model."""\nX = 1\n'
        self.assertFalse(agy_guard.has_python_prod_mock_ast(clean_py))
        # Real import or def mock function is denied
        bad_py = "import " + "sql" + "mock\nX = 1\n"
        self.assertTrue(agy_guard.has_python_prod_mock_ast(bad_py))
        bad_fn = "def fakeOrderRepo():\n    return None\n"
        self.assertTrue(agy_guard.has_python_prod_mock_ast(bad_fn))
        # H5 indirect script inspection catches git push inside local .sh file
        bad_sh = self.tmp / "deploy_helper.sh"
        bad_sh.write_text("#!/bin/sh\ngit push origin main\n", encoding="utf-8")
        res = agy_guard.handle_pre_command({"toolCall": {"args": {"CommandLine": f"bash {bad_sh}"}}})
        self.assertEqual(res.get("decision"), "deny")
        self.assertIn("Rule 15", res.get("reason", ""))
        # Script paths passed as data arguments (e.g., --reason "REF: /path/file.py:1-5") must NOT trigger H5
        safe_runner = self.tmp / "safe_runner.py"
        safe_runner.write_text("print('ok')\n", encoding="utf-8")
        ref_only = self.tmp / "guard_doc.py"
        ref_only.write_text('MSG = "Rule 15: forbid git push"\n', encoding="utf-8")
        res_ok = agy_guard.handle_pre_command(
            {"toolCall": {"args": {"CommandLine": f'python3 {safe_runner} --reason "REF: {ref_only}:1-1"'}}}
        )
        self.assertNotEqual(res_ok.get("decision"), "deny")

    def test_52_w03_h6_prefers_fast_checks(self) -> None:
        proj = self.tmp / "proj_w03"
        proj.mkdir()
        (proj / ".agent-project.json").write_text(
            json.dumps(
                {
                    "components": [
                        {
                            "name": "fastcomp",
                            "path": ".",
                            "h6_auto_checks": True,
                            "fast_checks": ["python3 -m py_compile app.py"],
                            "checks": ["exit 1"],
                        }
                    ]
                }
            ),
            encoding="utf-8",
        )
        src = proj / "app.py"
        src.write_text("X = 1\n", encoding="utf-8")
        tr = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "APPROVE"},
                {"tool_calls": [{"name": "edit_file", "args": {"Path": str(src)}}]},
            ]
        )
        res = agy_guard.handle_post_invocation(
            {"conversationId": "cw03", "transcriptPath": tr},
            mem_root=self.mem_root,
            state_dir=self.state_dir,
        )
        msg = res["injectSteps"][0]["ephemeralMessage"]
        self.assertNotIn("H6 fast-feedback", msg)

    def test_53_w10_critical_paths_requires_mutation_gate(self) -> None:
        proj = self.tmp / "proj_w10"
        proj.mkdir()
        (proj / ".agent-project.json").write_text(
            json.dumps(
                {
                    "components": [
                        {
                            "name": "core",
                            "path": ".",
                            "critical_paths": ["ledger.py"],
                        }
                    ]
                }
            ),
            encoding="utf-8",
        )
        ws_dir = self.ws_root / "feat-w10"
        ws_dir.mkdir(parents=True, exist_ok=True)
        (ws_dir / "06_laya_summary_dg3_20261208T090000.json").write_text(json.dumps({"gate": "PASS"}), encoding="utf-8")
        aud = ws_dir / "audit_report_w10.md"
        aud.write_text(
            "## 1. git diff\n## 2. runtime trace\n## 3. timeout\n## 4. suy diễn\n## 5. lessons\n## 6. dg3\n",
            encoding="utf-8",
        )
        src = proj / "ledger.py"
        src.write_text("BALANCE = 0\n", encoding="utf-8")
        tr = self._write_transcript(
            [
                {"type": "USER_INPUT", "content": "APPROVE"},
                {"tool_calls": [{"name": "edit_file", "args": {"Path": str(src)}}]},
                {
                    "tool_calls": [
                        {"name": "run_command", "args": {"CommandLine": "python3 laya_gate.py run --stage dg3"}},
                        {"name": "write_file", "args": {"Path": str(aud)}},
                        {"name": "edit_file", "args": {"Path": str(ws_dir / "05_progress_w10.md")}},
                    ]
                },
            ]
        )
        res = agy_guard.handle_stop(
            {"conversationId": "cw10", "transcriptPath": tr},
            mem_root=self.mem_root,
            ws_root=self.ws_root,
            state_dir=self.state_dir,
            run_linter=False,
        )
        self.assertEqual(res.get("decision"), "continue")
        self.assertIn("Mutation Gate", res.get("reason", ""))


if __name__ == "__main__":
    unittest.main()

