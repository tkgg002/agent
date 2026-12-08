#!/usr/bin/env python3
"""Tests for tooling/governance_metrics.sh (--dry-run, 3-tier index, flat hooks.json, always-on cap)."""
from __future__ import annotations

import re
import subprocess
import unittest
from pathlib import Path

AGENT_ROOT = Path(__file__).resolve().parents[2]
SCRIPT = AGENT_ROOT / "tooling" / "governance_metrics.sh"
TREND = AGENT_ROOT / "memory" / "global" / "governance_metrics.md"


class TestGovernanceMetricsScript(unittest.TestCase):
    def test_dry_run_reports_accurate_health_without_mutating_trend(self) -> None:
        before = TREND.read_bytes() if TREND.is_file() else None
        proc = subprocess.run(
            ["bash", str(SCRIPT), "--dry-run"],
            cwd=str(AGENT_ROOT),
            capture_output=True,
            text=True,
            timeout=30,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        out = proc.stdout
        self.assertIn("HEALTH: gemini ✓  hooks ✓  index ✓  catalog-fmt ✓", out)
        self.assertIn("--dry-run: skipped appending", out)
        m_hooks = re.search(r"Active Hook Events\s*:\s*(\d+)", out)
        self.assertIsNotNone(m_hooks)
        self.assertGreaterEqual(int(m_hooks.group(1)), 6)
        m_skills = re.search(r"Registered Skills \(SKILL\.md\)\s*:\s*(\d+)", out)
        self.assertIsNotNone(m_skills)
        self.assertGreaterEqual(int(m_skills.group(1)), 15)
        after = TREND.read_bytes() if TREND.is_file() else None
        self.assertEqual(before, after, "--dry-run must not mutate governance_metrics.md")


if __name__ == "__main__":
    unittest.main()
