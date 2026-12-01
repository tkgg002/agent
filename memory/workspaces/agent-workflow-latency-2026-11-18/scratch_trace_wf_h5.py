#!/usr/bin/env python3
"""Runtime trace wf_h5: phát lại các run_command THẬT bị H5 deny trong phiên a7aefdd2 qua hook CLI (cũ vs mới)
+ mutant: gỡ dòng SH1 thì test T7 phải FAIL."""
import json, os, re, shutil, subprocess, sys, tempfile
from pathlib import Path

AG = Path("/Users/trainguyen/Documents/work/agent/hooks/agy")
TR = Path(os.path.expanduser("~/.gemini/antigravity/brain/a7aefdd2-1de1-450b-8c94-c7e51f3c978d/.system_generated/logs/transcript_full.jsonl"))

st = [json.loads(l) for l in TR.open(encoding="utf-8") if l.strip()]
denied = []
for i, s in enumerate(st):
    for pos, tc in enumerate(s.get("tool_calls") or []):
        if tc.get("name") != "run_command":
            continue
        nxt = st[i + 1 + pos] if i + 1 + pos < len(st) else {}
        if nxt.get("status") == "ERROR" and "Rule 15" in str(nxt.get("error") or nxt.get("content") or ""):
            denied.append(str(tc["args"].get("CommandLine")))


def hook(script: Path, cmd: str) -> str:
    payload = json.dumps({"toolCall": {"name": "run_command", "args": {"CommandLine": cmd}}})
    r = subprocess.run([sys.executable, str(script), "pre-command"], input=payload, capture_output=True, text=True, env={**os.environ, "AGY_STATE_DIR": tempfile.mkdtemp()})
    return json.loads(r.stdout).get("decision")


print(f"denied-by-Rule15 commands found in real transcript: {len(denied)}")
ok = True
for c in denied:
    first = re.sub(r"\s+", " ", c)[:70]
    old_d, new_d = hook(AG / "agy_guard.py.bak_20261118T1425", c), hook(AG / "agy_guard.py", c)
    print(f"  old={old_d:5s} new={new_d:5s} | {first}")
    has_exec = bool(re.search(r"\bpython3?\b", c))
    ok &= old_d == "deny" and (new_d == "deny" if has_exec else new_d != "deny")

# mutant: gỡ dòng SH1 -> test_42 phải FAIL
with tempfile.TemporaryDirectory() as d:
    (Path(d) / "tests").mkdir()
    src = (AG / "agy_guard.py").read_text(encoding="utf-8")
    mut = src.replace(
        '    return cmd if EXEC_RUN.search(stripped) else stripped',
        "    return stripped",
    )
    assert mut != src, "mutant không áp dụng được"
    (Path(d) / "agy_guard.py").write_text(mut, encoding="utf-8")
    shutil.copy(AG / "tests" / "test_agy_guard.py", Path(d) / "tests")
    r = subprocess.run([sys.executable, "-m", "unittest", "-k", "test_42", "tests.test_agy_guard"], cwd=d, capture_output=True, text=True)
    killed = r.returncode != 0
    print(f"mutant(remove SH1) test_42 -> {'KILLED' if killed else 'SURVIVED'}")
    ok &= killed
sys.exit(0 if ok else 1)
