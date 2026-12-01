#!/usr/bin/env python3
"""Gộp các bước đóng phiên S5/S6 (Rule #9, #22) thành 2 lệnh để giảm số step LLM.

Usage:
  close_task.py check    --workspace WS --claims CLAIMS_DG3.json --test "<lệnh test>" [--kind unit] [--cwd DIR] [--diff-cwd DIR]
      evidence_run(test) -> evidence_run(git diff --stat) -> laya_gate run --stage dg3
  close_task.py finalize --workspace WS --suffix SFX --note "<tóm tắt>" [--agent NAME]
      verify_governance -> append DONE vào 05_progress_<suffix>.md (chỉ khi PASSED)

Chỉ điều phối tool sẵn có (evidence_run.py, laya_gate.py, verify_governance.py); không tự đánh giá kết quả.
"""
from __future__ import annotations

import argparse
import re
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from typing import List, Optional, Tuple

TOOLING = Path(__file__).resolve().parent
WS_ROOT = TOOLING.parent / "memory" / "workspaces"
EV_RE = re.compile(r"EVIDENCE (EV-[\w-]+) exit=(\d+)")


def run(cmd: List[str]) -> Tuple[int, str]:
    r = subprocess.run(cmd, capture_output=True, text=True)
    out = r.stdout + r.stderr
    print(out.rstrip()[-1500:])
    return r.returncode, out


def evidence(ws: str, kind: str, command: str, cwd: Optional[str] = None) -> Tuple[Optional[str], int]:
    cmd = [sys.executable, str(TOOLING / "evidence_run.py"), "--workspace", ws, "--kind", kind]
    if cwd:
        cmd += ["--cwd", cwd]
    rc, out = run(cmd + ["--", command])
    m = EV_RE.search(out)
    return (m.group(1), int(m.group(2))) if m else (None, rc or 1)


def cmd_check(a: argparse.Namespace) -> int:
    rows: List[Tuple[str, Optional[str], int]] = [
        ("test", *evidence(a.workspace, a.kind, a.test, a.cwd)),
        ("git diff --stat", *evidence(a.workspace, "unit", "git diff --stat", a.diff_cwd)),
    ]
    rc, _ = run(
        [sys.executable, str(TOOLING / "laya_gate.py"), "run", "--stage", "dg3", "--workspace", a.workspace, "--claims", a.claims]
    )
    rows.append(("dg3", None, rc))
    print("\n== close_task check ==")
    for name, ev, code in rows:
        print(f"- {name}: exit={code}" + (f" {ev}" if ev else ""))
    return 0 if all(code == 0 for _, _, code in rows) else 1


def cmd_finalize(a: argparse.Namespace) -> int:
    rc, _ = run([sys.executable, str(TOOLING / "verify_governance.py"), "--workspace", a.workspace, "--suffix", a.suffix])
    if rc != 0:
        print("== close_task finalize: verify_governance FAILED — không append DONE ==")
        return rc
    prog = WS_ROOT / a.workspace / f"05_progress_{a.suffix}.md"
    if not prog.is_file():
        print(f"== close_task finalize: không thấy {prog.name} ==")
        return 2
    ts = datetime.now().astimezone().isoformat(timespec="seconds")
    with prog.open("a", encoding="utf-8") as fh:  # append-only (Rule #17)
        fh.write(f"- [{ts}] [Agent:{a.agent}] DONE {a.suffix}: {a.note}\n")
    print(f"== close_task finalize: đã append DONE vào {prog.name} ==")
    return 0


def main(argv: Optional[List[str]] = None) -> int:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = p.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("check")
    c.add_argument("--workspace", required=True)
    c.add_argument("--claims", required=True)
    c.add_argument("--test", required=True)
    c.add_argument("--kind", default="unit", choices=["unit", "integration", "runtime"])
    c.add_argument("--cwd")
    c.add_argument("--diff-cwd")
    f = sub.add_parser("finalize")
    f.add_argument("--workspace", required=True)
    f.add_argument("--suffix", required=True)
    f.add_argument("--note", required=True)
    f.add_argument("--agent", default="Agent")
    a = p.parse_args(argv)
    return cmd_check(a) if a.cmd == "check" else cmd_finalize(a)


if __name__ == "__main__":
    sys.exit(main())
