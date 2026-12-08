#!/usr/bin/env python3
"""Unit tests for remediation tooling (W07, W11, W12, W13, W15, W16, W17)."""
from __future__ import annotations

import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

AGENT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(AGENT_ROOT))
sys.path.insert(0, str(AGENT_ROOT / "tooling"))

import archive_legacy_workspaces as arch_ws  # noqa: E402
import build_lessons_index as bli  # noqa: E402
import cleanup_repo_hygiene as hygiene  # noqa: E402
import harvest_resolved_decisions as harvest  # noqa: E402
import setup_agent_paths as setup_paths  # noqa: E402
from hooks.agy.guard_lib.tripwires import _infer_tripwire_exts  # noqa: E402
from tooling.orchestrator.harness2_engine import DomainHarnessLibrary  # noqa: E402


class TestRemediationTools(unittest.TestCase):
    def test_w11_w12_parse_tripwire_forbid_and_ext_and_clean_infer(self) -> None:
        raw = (
            "### [2026-12-08] Cấm Eval Động (Forbid Eval Dynamically)\n"
            "- **Global Pattern:** Pattern [A]\n"
            "- **Bối cảnh (Trigger):** Context [B]\n"
            "- **Root Cause:** Cause [X]\n"
            "- **Fix/Correct Flow:** Fix [Y]\n"
            "- **Tags:** #security #python\n"
            "- **ID:** LS-TEST-FORBID\n"
            "- **Trigger:** eval\\(\n"
            "- **Check:** No eval\n"
            "- **Forbid:** eval\\(\n"
            "- **Ext:** .py, go\n"
        )
        entries = bli.parse_lessons(raw)
        tws = bli.build_tripwires(entries)
        self.assertEqual(len(tws), 1)
        self.assertEqual(tws[0]["forbid"], "eval\\(")
        self.assertEqual(tws[0]["ext"], [".py", ".go"])
        # Library names must no longer infer extensions in _infer_tripwire_exts
        self.assertEqual(_infer_tripwire_exts("Form.useWatch"), [])
        self.assertEqual(_infer_tripwire_exts("goroutine"), [])
        self.assertEqual(_infer_tripwire_exts(r"\.py"), [".py"])

    def test_w07_harvest_resolved_decisions_reads_verified_ref(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            src = root / "sample.py"
            src.write_text("X = 42\nY = 99\n", encoding="utf-8")
            ws = root / "ws1"
            ws.mkdir()
            (ws / "04_decisions_ws1.md").write_text(
                f"- [2026-12-08T09:27:01+07:00] [Agent:laya_gate] DG1 S1,S2 FLAG resolved (DG1+DG2): Verified X REF: {src}:1-2\n"
                f"- [2026-12-08] RESOLVE [dg3] C1: Verified X equals 42 REF: {src}:1-2\n",
                encoding="utf-8",
            )
            items = harvest.harvest_workspace(ws, [root])
            self.assertEqual(len(items), 3)
            self.assertEqual([it["task_id"] for it in items], ["resolved:ws1:dg1:S1", "resolved:ws1:dg1:S2", "resolved:ws1:dg3:C1"])
            self.assertEqual(items[0]["labels"]["verdict"], "CORRECT")
            self.assertIn("X = 42", items[0]["state"]["evidence"])

    def test_w13_archive_legacy_workspaces_dry_run_and_apply(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            ws_root = root / "workspaces"
            arch_root = root / "workspaces_archive"
            old_ws = ws_root / "legacy_incomplete"
            old_ws.mkdir(parents=True)
            (old_ws / "note.md").write_text("old", encoding="utf-8")
            old_ts = 1000000.0
            os.utime(old_ws / "note.md", (old_ts, old_ts))
            os.utime(old_ws, (old_ts, old_ts))
            good_ws = ws_root / "modern_t1"
            good_ws.mkdir(parents=True)
            for fn in ("01_requirements_a.md", "05_progress_a.md", "08_tasks_a.md"):
                (good_ws / fn).write_text("ok", encoding="utf-8")
            cands = arch_ws.find_legacy_candidates(ws_root, older_than_days=90)
            self.assertEqual([c["name"] for c in cands], ["legacy_incomplete"])
            res = arch_ws.archive_candidates(cands, arch_root, apply=True)
            self.assertEqual(res["moved"], 1)
            self.assertTrue((arch_root / "legacy_incomplete").is_dir())
            self.assertTrue(good_ws.is_dir())

    def test_w15_register_domain(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            proj = root / "demo_proj"
            proj.mkdir()
            (proj / ".agent-project.json").write_text(
                json.dumps({"name": "demo-fintech", "components": [{"name": "api"}, {"name": "worker"}]}),
                encoding="utf-8",
            )
            lib = DomainHarnessLibrary(root / "lib")
            out = lib.register_project_domain(proj)
            self.assertEqual(out["domain"], "demo-fintech")
            self.assertTrue(Path(out["index_path"]).is_file())

    def test_w16_w17_cleanup_hygiene_and_setup_agent_paths(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            (root / "a.py.bak_20261111").write_text("old", encoding="utf-8")
            (root / ".DS_Store").write_bytes(b"ds")
            (root / ".agents" / "lessons_index").mkdir(parents=True)
            (root / ".agents" / "lessons_index" / "INDEX.md").write_text("old", encoding="utf-8")
            (root / "memory" / "global").mkdir(parents=True)
            (root / "memory" / "global" / "lessons_bk.md").write_text("backup content\n" * 10, encoding="utf-8")
            res = hygiene.run_cleanup(root, apply=True, backup_dir=root / "bk", untrack_workspaces=False)
            self.assertEqual(res["actions"]["removed_baks"], 1)
            self.assertEqual(res["actions"]["removed_ds_store"], 1)
            self.assertTrue(res["actions"]["removed_legacy_lessons_index"])
            self.assertTrue(res["actions"]["compressed_lessons_bk"]["sha256_verified"])
            self.assertTrue((root / "memory" / "global" / "archive" / "lessons_bk.md.gz").is_file())
            self.assertFalse((root / "memory" / "global" / "lessons_bk.md").exists())
            # W17 portable renderer
            cfg_res = setup_paths.apply_configs(root, apply=True)
            self.assertEqual(cfg_res["hook_events"], 6)
            hooks_txt = (root / ".agents" / "hooks.json").read_text(encoding="utf-8")
            self.assertIn(str((root / "hooks" / "agy" / "agy_guard.py").resolve()), hooks_txt)


if __name__ == "__main__":
    unittest.main()
