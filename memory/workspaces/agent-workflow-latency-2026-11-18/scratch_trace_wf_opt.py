#!/usr/bin/env python3
"""Runtime trace wf_opt: so sánh hook bản .bak_20261118T1400 với bản mới trên transcript THẬT của phiên a7aefdd2."""
import importlib.machinery, importlib.util, json, os, sys, tempfile
from pathlib import Path

AG = "/Users/trainguyen/Documents/work/agent/hooks/agy"
TR = os.path.expanduser("~/.gemini/antigravity/brain/a7aefdd2-1de1-450b-8c94-c7e51f3c978d/.system_generated/logs/transcript.jsonl")


def load(path, name):
    loader = importlib.machinery.SourceFileLoader(name, path)
    mod = importlib.util.module_from_spec(importlib.util.spec_from_loader(name, loader))
    loader.exec_module(mod)
    return mod


new = load(f"{AG}/agy_guard.py", "g_new")
old = load(f"{AG}/agy_guard.py.bak_20261118T1400", "g_old")
st = new.steps({"transcriptPath": TR})

# (1) src_edits: script scratch bị deny trong turn 2 (session_breakdown.py)
for tag, g in (("old", old), ("new", new)):
    names = sorted({Path(f).name for _, f in g.src_edits(st)})
    print(f"[1] {tag} src_edits files = {names}")

# (2) H7 trên turn 1 (chỉ đọc, có lệnh find -not -path '*/memory/workspaces/*'): cắt transcript tới hết turn 1
users = [i for i, s in enumerate(st) if s.get("type") == "USER_INPUT"]
cut = st[: users[1]]
with tempfile.TemporaryDirectory() as d:
    p = Path(d) / "t1.jsonl"
    p.write_text("\n".join(json.dumps(s) for s in cut) + "\n", encoding="utf-8")
    for tag, g in (("old", old), ("new", new)):
        res = g.handle_stop({"conversationId": f"trace-{tag}", "transcriptPath": str(p)}, state_dir=Path(d) / tag)
        print(f"[2] {tag} H7 turn-1 (read-only) decision = {res.get('decision', 'allow')} | {res.get('reason', '')[:90]!r}")

# (3) H4 approval mốc quét: turn hiện tại ('approve' trước khi ghi 09_tasks_solution_wf_opt)
sol = [i for i, nm, x in new.calls(st) if nm in new.WRITE_TOOLS and "09_tasks_solution" in new.tgt(x)]
first = sol[0] if sol else -1
print(f"[3] old start={first + 1} approved={old.user_approved(st, first + 1)} | new start={new.approval_scan_start(st, first, False)} approved={new.user_approved(st, new.approval_scan_start(st, first, False))}")

# (4) is_src cho file scratch trong brain
f = os.path.expanduser("~/.gemini/antigravity/brain/a7aefdd2-1de1-450b-8c94-c7e51f3c978d/scratch/session_breakdown.py")
print(f"[4] is_src(scratch) old={old.is_src(f)} new={new.is_src(f)} | is_src(agy_guard.py) new={new.is_src(AG + '/agy_guard.py')}")

ok = (
    "session_breakdown.py" not in {Path(x).name for _, x in new.src_edits(st)}
    and new.is_src(f) is False
    and new.is_src(AG + "/agy_guard.py") is True
)
sys.exit(0 if ok else 1)
