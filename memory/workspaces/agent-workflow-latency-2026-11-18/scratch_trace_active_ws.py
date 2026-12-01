#!/usr/bin/env python3
"""Runtime trace: active_ws trên transcript thật của phiên a7aefdd2 (bản mới vs bản .bak)."""
import importlib.machinery, importlib.util, json, os, sys

AG = "/Users/trainguyen/Documents/work/agent/hooks/agy"
TR = os.path.expanduser("~/.gemini/antigravity/brain/a7aefdd2-1de1-450b-8c94-c7e51f3c978d/.system_generated/logs/transcript.jsonl")


def load(path, name):
    loader = importlib.machinery.SourceFileLoader(name, path)
    spec = importlib.util.spec_from_loader(name, loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


new = load(f"{AG}/agy_guard.py", "g_new")
old = load(f"{AG}/agy_guard.py.bak_20261118T1200", "g_old")
st = new.steps({"transcriptPath": TR})
bad = [{"tool_calls": [{"name": "run_command", "args": {"CommandLine": "find . -type f -not -path '*/memory/workspaces/*' -not -path '*/.git/*'"}}]}]
print("old(find-cmd) =", repr(old.active_ws(bad)))
print("new(find-cmd) =", repr(new.active_ws(bad)))
print("new(transcript a7aefdd2) =", repr(new.active_ws(st)))
sys.exit(0 if new.active_ws(bad) is None and old.active_ws(bad) is not None else 1)
