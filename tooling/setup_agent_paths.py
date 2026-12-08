#!/usr/bin/env python3
"""setup_agent_paths.py — W17: Sinh .agents/hooks.json và .agents/skills.json tương thích mọi máy
từ AGENT_ROOT hiện tại mà không dùng biến shell chưa được expand trong JSON tĩnh của Antigravity.

Usage:
  python3 tooling/setup_agent_paths.py [--agent-root <dir>] [--apply]
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

AGENT_ROOT = Path(__file__).resolve().parents[1]


def render_agent_configs(agent_root: Path) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    root = agent_root.resolve()
    guard = str((root / "hooks" / "agy" / "agy_guard.py").resolve())
    skills = str((root / "skills").resolve())
    hooks_cfg: Dict[str, Any] = {
        "agy-boot": {
            "PreInvocation": [{"command": f"python3 {guard} pre-invocation", "timeout": 10}]
        },
        "agy-pre-write": {
            "PreToolUse": [
                {
                    "matcher": "write_to_file|replace_file_content|multi_replace_file_content|write_file|edit_file|multi_edit",
                    "hooks": [{"command": f"python3 {guard} pre-write", "timeout": 10}],
                }
            ]
        },
        "agy-pre-command": {
            "PreToolUse": [
                {
                    "matcher": "run_command",
                    "hooks": [{"command": f"python3 {guard} pre-command", "timeout": 5}],
                }
            ]
        },
        "agy-pre-subagent": {
            "PreToolUse": [
                {
                    "matcher": "invoke_subagent|send_message",
                    "hooks": [{"command": f"python3 {guard} pre-subagent", "timeout": 5}],
                }
            ]
        },
        "agy-fast-feedback": {
            "PostInvocation": [{"command": f"python3 {guard} post-invocation", "timeout": 90}]
        },
        "agy-done-gate": {
            "Stop": [{"command": f"python3 {guard} stop", "timeout": 60}]
        },
    }
    skills_cfg: Dict[str, Any] = {"entries": [{"path": skills}]}
    return hooks_cfg, skills_cfg


def apply_configs(agent_root: Path, apply: bool = False) -> Dict[str, Any]:
    root = agent_root.resolve()
    hooks_cfg, skills_cfg = render_agent_configs(root)
    hooks_path = root / ".agents" / "hooks.json"
    skills_path = root / ".agents" / "skills.json"
    if apply:
        hooks_path.parent.mkdir(parents=True, exist_ok=True)
        hooks_path.write_text(json.dumps(hooks_cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        skills_path.write_text(json.dumps(skills_cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return {
        "mode": "apply" if apply else "dry-run",
        "agent_root": str(root),
        "hooks_path": str(hooks_path),
        "skills_path": str(skills_path),
        "hook_events": len(hooks_cfg),
    }


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="Render portable .agents/hooks.json and .agents/skills.json")
    ap.add_argument("--agent-root", default=str(AGENT_ROOT))
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args(argv)
    print(json.dumps(apply_configs(Path(a.agent_root), apply=a.apply), ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
