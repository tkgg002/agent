#!/usr/bin/env python3
"""Read-only: phân rã thời gian N phiên agent gần nhất từ transcript (bỏ phiên hiện tại)."""
import glob, json, os, re, sys
from collections import defaultdict
from datetime import datetime

B = os.path.expanduser("~/.gemini/antigravity/brain")
SKIP = sys.argv[2] if len(sys.argv) > 2 else ""
N = int(sys.argv[1]) if len(sys.argv) > 1 else 10
GOV = r"(memory/|laya_gate|evidence_run|verify_governance|build_lessons_index|mutation_gate|claims_|SKILL\.md|GEMINI\.md|lessons/|context_budget|\.bak|05_progress|audit_report|06_laya)"
RX = re.compile(r"Created At: (\S+?)(?:\\n|\s)+Completed At: (\S+?)(?:\\n|\s|\")")


def ts(s):
    return datetime.fromisoformat(s.strip().replace("Z", "+00:00"))


paths = [p for p in sorted(glob.glob(f"{B}/*/.system_generated/logs/transcript_full.jsonl"), key=os.path.getmtime, reverse=True)
         if SKIP not in p or not SKIP][:N]
wall = steps = gov_t = task_t = gov_n = task_n = exec_t = 0.0
blocks = 0; inj = defaultdict(list); slow_write = [0, 0.0]
for p in paths:
    st = [json.loads(l) for l in open(p, encoding="utf-8") if l.strip()]
    turn_start = None
    for i, s in enumerate(st):
        c = str(s.get("content") or "")
        if s.get("type") == "USER_INPUT":
            turn_start = ts(s["created_at"])
        if "Stop hook blocked" in c:
            blocks += 1
        for k, rx in (("H1_BOOT", r"S0 Boot|BOOT CHECKLIST|Boot Protocol"), ("H6_FINAL_AUDIT", "MANDATORY FINAL ADVERSARIAL AUDIT"), ("H7_STOP", r"Done-gate \(H7\)")):
            if s.get("type") != "PLANNER_RESPONSE" and re.search(rx, c):
                inj[k].append(len(c))
        m = RX.search(c)
        if m:
            try:
                d = (ts(m.group(2)) - ts(m.group(1))).total_seconds()
                exec_t += d
                if d >= 5 and (("Made " in c[:300] and "replacement" in c[:300]) or "Created file" in c[:300]):
                    slow_write[0] += 1; slow_write[1] += d
            except ValueError:
                pass
        if s.get("type") == "PLANNER_RESPONSE":
            nxt = next((j for j in range(i + 1, len(st)) if st[j].get("type") in ("PLANNER_RESPONSE", "USER_INPUT")), None)
            if nxt is None:
                end = st[-1]
            elif st[nxt].get("type") == "USER_INPUT":
                end = st[nxt - 1]  # không tính thời gian User nghỉ giữa 2 turn
            else:
                end = st[nxt]
            d = (ts(end["created_at"]) - ts(s["created_at"])).total_seconds()
            steps += 1; wall += d
            blob = json.dumps(s.get("tool_calls") or [], ensure_ascii=False)
            if re.search(GOV, blob):
                gov_t += d; gov_n += 1
            else:
                task_t += d; task_n += 1
print(f"sessions={len(paths)} model_steps={int(steps)} step_wall={wall/60:.1f}m avg={wall/max(steps,1):.1f}s/step")
print(f"exec_time(Created->Completed)={exec_t/60:.1f}m ({100*exec_t/max(wall,1):.0f}%)")
print(f"governance_steps={int(gov_n)} {gov_t/60:.1f}m ({100*gov_t/max(wall,1):.0f}%) | task_steps={int(task_n)} {task_t/60:.1f}m ({100*task_t/max(wall,1):.0f}%)")
print(f"stop_hook_blocks={blocks} | slow_edit_write(>=5s)={slow_write[0]} {slow_write[1]/60:.1f}m")
for k, v in inj.items():
    print(f"inject {k}: {len(v)}x avg {sum(v)/len(v)/1000:.1f}KB")
