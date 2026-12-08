#!/usr/bin/env bash
# governance_metrics.sh — Tự đo KPI tuân thủ governance từ dữ liệu thật của repo (Antigravity Edition).
# Usage: bash tooling/governance_metrics.sh [--dry-run]
# In scorecard ra stdout + APPEND 1 snapshot có ngày vào trend-log append-only (memory/global/governance_metrics.md) trừ khi --dry-run.

DRY_RUN=0
if [ "${1:-}" = "--dry-run" ]; then
  DRY_RUN=1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
AGENT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
GLOBAL="$AGENT_DIR/memory/global"
WS="$AGENT_DIR/memory/workspaces"
CATALOG="$GLOBAL/lessons.md"
INDEX_MD="$GLOBAL/lessons/INDEX.md"
TRIPWIRES_JSON="$GLOBAL/lessons/tripwires.json"
GEMINI="$AGENT_DIR/GEMINI.md"
OPERATOR_MAP="$AGENT_DIR/OPERATOR_MAP.md"
HOOKS_JSON="$AGENT_DIR/.agents/hooks.json"
SKILLS_DIR="$AGENT_DIR/skills"
TREND="$GLOBAL/governance_metrics.md"
NOW="$(date '+%Y-%m-%d %H:%M')"
TODAY="$(date '+%Y-%m-%d')"

c() { grep -c "$@" 2>/dev/null || true; }

# ---------- A. Knowledge base (catalog = lessons.md + 3-tier INDEX.md/topics/*.summary.md + tripwires.json) ----------
PATTERNS=$( [ -f "$CATALOG" ] && c '^### \[' "$CATALOG" || echo 0 )
H3_TOTAL=$( [ -f "$CATALOG" ] && c '^### ' "$CATALOG" || echo 0 )
INDEX_COUNT=$( python3 - "$INDEX_MD" <<'PY' 2>/dev/null || echo 0
import pathlib, re, sys
idx = pathlib.Path(sys.argv[1])
if not idx.is_file():
    print(0); sys.exit(0)
txt = idx.read_text(encoding="utf-8")
cnt = sum(1 for ln in txt.splitlines() if re.match(r"^-\s+L\d{3}\b", ln))
if cnt == 0:
    td = idx.parent / "topics"
    if td.is_dir():
        cnt = sum(
            1
            for sf in sorted(td.glob("*.summary.md"))
            for ln in sf.read_text(encoding="utf-8").splitlines()
            if re.match(r"^\|\s*`L\d{3}`\s*\|", ln)
        )
print(cnt)
PY
)
INDEX_BYTES=$( [ -f "$INDEX_MD" ] && wc -c < "$INDEX_MD" | tr -d ' ' || echo 0 )
TRIPWIRES_COUNT=$( [ -f "$TRIPWIRES_JSON" ] && python3 -c "import json; d=json.load(open('$TRIPWIRES_JSON')); print(len(d.get('tripwires', d) if isinstance(d, dict) else d))" 2>/dev/null || echo 0 )
LOCAL_LEAKS=$( [ -f "$CATALOG" ] && c -i '/Users/[a-z0-9_]*/Documents/work/' "$CATALOG" || echo 0 )
TAGS_DISTINCT=$( [ -f "$CATALOG" ] && grep -oE '#[a-z0-9][a-z0-9-]*' "$CATALOG" 2>/dev/null | sort -u | wc -l | tr -d ' ' || echo 0 )
CAT_FMT=0; [ "$H3_TOTAL" -gt 0 ] && CAT_FMT=$(( PATTERNS*100/H3_TOTAL ))

# ---------- B. Recidivism (lớp lỗi tái diễn theo tag, từ catalog) ----------
TOP_TAGS=$( [ -f "$CATALOG" ] && grep -oE '#[a-z0-9][a-z0-9-]*' "$CATALOG" 2>/dev/null | sort | uniq -c | sort -rn | head -8 | awk '{printf "%s(%s) ", $2,$1}' || echo "n/a" )

# ---------- C. Process compliance (workspaces: all vs active 90d) ----------
read -r WS_TOTAL WS_PROGRESS WS_MIN_T1 WS_ACTIVE_90D WS_ACTIVE_T1 <<EOF
$(python3 - "$WS" <<'PY' 2>/dev/null || echo "0 0 0 0 0"
import pathlib, sys, time
ws_root = pathlib.Path(sys.argv[1])
if not ws_root.is_dir():
    print("0 0 0 0 0"); sys.exit(0)
cutoff = time.time() - 90 * 86400
tot = prg = t1 = act = act_t1 = 0
for d in ws_root.iterdir():
    if not d.is_dir() or d.name.startswith("."):
        continue
    tot += 1
    has_prg = any(d.glob("05_progress*.md"))
    has_t1 = has_prg and any(d.glob("01_requirements*.md")) and any(d.glob("08_tasks*.md"))
    if has_prg:
        prg += 1
    if has_t1:
        t1 += 1
    mt = d.stat().st_mtime
    for f in d.iterdir():
        try:
            mt = max(mt, f.stat().st_mtime)
        except OSError:
            pass
    if mt >= cutoff:
        act += 1
        if has_t1:
            act_t1 += 1
print(f"{tot} {prg} {t1} {act} {act_t1}")
PY
)
EOF
PROGRESS_PCT=0; [ "$WS_TOTAL" -gt 0 ] && PROGRESS_PCT=$(( WS_PROGRESS*100/WS_TOTAL ))
ACTIVE_T1_PCT=0; [ "$WS_ACTIVE_90D" -gt 0 ] && ACTIVE_T1_PCT=$(( WS_ACTIVE_T1*100/WS_ACTIVE_90D ))

# ---------- D. Antigravity Governance Infra ----------
RULES_G=$( [ -f "$GEMINI" ] && c -E '^### [0-9]+\.' "$GEMINI" || echo 0 )
GEMINI_BYTES=$( [ -f "$GEMINI" ] && wc -c < "$GEMINI" | tr -d ' ' || echo 0 )
OPERATOR_MAP_BYTES=$( [ -f "$OPERATOR_MAP" ] && wc -c < "$OPERATOR_MAP" | tr -d ' ' || echo 0 )
ALWAYS_ON_BYTES=$(( GEMINI_BYTES + OPERATOR_MAP_BYTES + 2 ))
SKILLS_COUNT=$( find -L "$SKILLS_DIR" -maxdepth 2 -name "SKILL.md" 2>/dev/null | wc -l | tr -d ' ' )
HOOK_EVENTS=$( [ -f "$HOOKS_JSON" ] && python3 - "$HOOKS_JSON" <<'PY' 2>/dev/null || echo 0
import json, sys
d = json.load(open(sys.argv[1], encoding="utf-8"))
h = d.get("hooks") if isinstance(d, dict) else None
print(len(h) if isinstance(h, dict) else (len(d) if isinstance(d, dict) else 0))
PY
)

# ---------- health flags ----------
flag() { [ "$1" = "1" ] && printf "✓" || printf "⚠"; }
F_GEMINI=$( [ "$RULES_G" -eq 23 ] && [ "$ALWAYS_ON_BYTES" -le 24000 ] && echo 1 || echo 0 )
F_HOOKS=$( [ "$HOOK_EVENTS" -ge 4 ] && echo 1 || echo 0 )
F_INDEX=$( [ "$INDEX_COUNT" -eq "$PATTERNS" ] && [ "$INDEX_BYTES" -lt 15000 ] && echo 1 || echo 0 )
F_FMT=$( [ "$CAT_FMT" -ge 95 ] && [ "$LOCAL_LEAKS" -eq 0 ] && echo 1 || echo 0 )

cat <<EOF
════════════════════════════════════════════════
 GOVERNANCE METRICS (ANTIGRAVITY) — $NOW
════════════════════════════════════════════════
A. KNOWLEDGE BASE
   • Global Patterns (lessons.md) : $PATTERNS (Local Path Leaks: $LOCAL_LEAKS)
   • 3-Tier Index (INDEX+summary) : $INDEX_COUNT entries (${INDEX_BYTES}B < 15000B)  $(flag $F_INDEX)
   • Automated Tripwires (H4t)    : $TRIPWIRES_COUNT active rules
   • Distinct tags                : $TAGS_DISTINCT
   • Catalog Global-compliance    : ${CAT_FMT}%  $(flag $F_FMT)  (### [date] / tổng ### & 0 local leak)

B. RECIDIVISM — lớp lỗi tái diễn nhiều nhất (tag • số lần)
   $TOP_TAGS

C. PROCESS COMPLIANCE
   • Workspaces (All)             : $WS_TOTAL  (05_progress: $WS_PROGRESS / ${PROGRESS_PCT}%, T1+: $WS_MIN_T1)
   • Active Workspaces (90d)      : $WS_ACTIVE_90D  (T1+: $WS_ACTIVE_T1 / ${ACTIVE_T1_PCT}%)

D. ANTIGRAVITY INFRA
   • GEMINI.md + OPERATOR_MAP.md  : $RULES_G rules (${ALWAYS_ON_BYTES}B <= 24000B; GEMINI=${GEMINI_BYTES}B)  $(flag $F_GEMINI)
   • Registered Skills (SKILL.md) : $SKILLS_COUNT
   • Active Hook Events           : $HOOK_EVENTS (.agents/hooks.json)  $(flag $F_HOOKS)

HEALTH: gemini $(flag $F_GEMINI)  hooks $(flag $F_HOOKS)  index $(flag $F_INDEX)  catalog-fmt $(flag $F_FMT)
════════════════════════════════════════════════
EOF

# ---------- append trend snapshot (append-only) ----------
if [ "$DRY_RUN" -eq 1 ]; then
  echo "→ (--dry-run: skipped appending to $TREND)"
elif [ -w "$GLOBAL" ] || [ -w "$TREND" ]; then
  if [ ! -f "$TREND" ]; then
    printf '# governance_metrics.md — Trend Log (APPEND-ONLY)\n\n> Sinh bởi `agent/tooling/governance_metrics.sh`. Mỗi lần chạy APPEND 1 snapshot.\n' >> "$TREND" 2>/dev/null || true
  fi
  {
    printf '\n## [%s] snapshot (Antigravity)\n' "$TODAY"
    printf -- '- patterns=%s index_entries=%s index_bytes=%s tripwires=%s local_leaks=%s tags=%s catalog_fmt=%s%%\n' "$PATTERNS" "$INDEX_COUNT" "$INDEX_BYTES" "$TRIPWIRES_COUNT" "$LOCAL_LEAKS" "$TAGS_DISTINCT" "$CAT_FMT"
    printf -- '- workspaces=%s progress_compliance=%s%% t1_plus=%s\n' "$WS_TOTAL" "$PROGRESS_PCT" "$WS_MIN_T1"
    printf -- '- rules_gemini=%s gemini_bytes=%s always_on_bytes=%s skills=%s hook_events=%s\n' "$RULES_G" "$GEMINI_BYTES" "$ALWAYS_ON_BYTES" "$SKILLS_COUNT" "$HOOK_EVENTS"
    printf -- '- recidivism_top: %s\n' "$TOP_TAGS"
  } >> "$TREND" 2>/dev/null && echo "→ Snapshot appended to $TREND" || echo "→ (Sandbox read-only mode: skipped appending to $TREND)"
fi