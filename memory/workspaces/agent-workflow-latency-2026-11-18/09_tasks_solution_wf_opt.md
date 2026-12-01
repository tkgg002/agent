# 09. Solution — suffix `wf_opt` (tối ưu tốc độ core workflow, User APPROVE 1–6)

tier: T2

## Đính chính số đo cũ (S2.5 — DG0 phản biện chính mình)
- H1 BOOT thực tế tiêm **744B** (đo `handle_pre_invocation` trên 2 transcript thật), tối đa ~1.9KB khi khớp 5 tripwire. Con số 8.4KB trong `audit_report_wf_latency.md` là sai: regex đo đã đếm cả output tool chứa văn bản GEMINI.md.
- FINAL_AUDIT_MSG thực tế **3.1KB** (không phải 12.3KB, cùng lý do).
- H6 **đã** chỉ tiêm bản đầy đủ 1 lần/turn (`agy_guard.py:1505-1509`, file `<conv>.<u_idx>.audit_inj`). Lỗi thật là tiêm cả khi write bị deny (transcript a7aefdd2 step 44 `status=ERROR` → step 46 FINAL_AUDIT).

## F1 — Script scratch ngoài repo bị coi là source (điểm 1)
- REF: `agy_guard.py:278-282` `is_src` chỉ xét đuôi file.
- **Điều chỉnh so với đề xuất gốc (an toàn hơn):** "chỉ repo có `.agent-project.json`" sẽ bỏ gate cho mọi repo chưa có manifest (và làm hỏng test_06..09 dùng file ngoài manifest). Thay bằng: loại trừ thư mục app-data của agent (scratch/artifact), cấu hình qua env `AGY_SCRATCH_ROOTS`, mặc định `~/.gemini/antigravity/brain`.
```python
SCRATCH_ROOTS = tuple(
    Path(p).expanduser()
    for p in os.environ.get("AGY_SCRATCH_ROOTS", str(Path.home() / ".gemini" / "antigravity" / "brain")).split(os.pathsep)
    if p
)


def is_scratch_path(path_str: str) -> bool:
    try:
        p = Path(path_str).expanduser().resolve()
    except OSError:
        return False
    return any(p == r or r in p.parents for r in (x.resolve() for x in SCRATCH_ROOTS))


def is_src(path_str: str, mem_root: Optional[Path] = None) -> bool:
    clean = str(_unquote(path_str or ""))
    if not clean or is_mem_path(clean, mem_root) or is_scratch_path(clean):
        return False
    return Path(clean).suffix in SRC_EXT
```

## F2 — Write bị deny vẫn tính là "đã sửa source" (điểm 2)
- REF: `agy_guard.py:309-314` `src_edits` không xét kết quả; transcript ghi kết quả từng tool call thành step `GENERIC` ngay sau `PLANNER_RESPONSE`, theo thứ tự, `status=ERROR` khi bị deny.
- Bảo thủ: chỉ loại khi số kết quả khớp số tool call (ánh xạ chắc chắn); không khớp → vẫn tính là đã sửa (giữ gate).
```python
def _tool_results(st: List[Dict[str, Any]], i: int) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for s in st[i + 1 :]:
        if s.get("type") in ("PLANNER_RESPONSE", "USER_INPUT"):
            break
        if s.get("type") == "GENERIC":
            out.append(s)
    return out


def src_edits(st: List[Dict[str, Any]], mem_root: Optional[Path] = None) -> List[Tuple[int, str]]:
    edits: List[Tuple[int, str]] = []
    for i, s in enumerate(st):
        tcs = s.get("tool_calls") or []
        if not tcs:
            continue
        res = _tool_results(st, i)
        for pos, tc in enumerate(tcs):
            f = tgt({k: _unquote(v) for k, v in (tc.get("args") or {}).items()})
            if tc.get("name") not in WRITE_TOOLS or not is_src(f, mem_root):
                continue
            if len(res) == len(tcs) and res[pos].get("status") == "ERROR":
                continue
            edits.append((i, f))
    return edits
```
H6 (`handle_post_invocation`) và H7 (`handle_stop`) đều dùng `src_edits` → tự hưởng lợi, không sửa thêm.

## F3 — H1 BOOT (điểm 3): KHÔNG sửa
Đo thật 744B ≤ 1.5KB. Dòng tripwire (≤1.2KB) là ràng buộc bài học có chủ đích → giữ. Không có thay đổi code.

## F4 — H7 chặn turn chỉ-đọc + thiếu checklist lệnh (điểm 4)
- REF: `agy_guard.py:1614` linter chạy khi `touched(st, r"workspaces/", u_idx)` — khớp cả lệnh **chỉ đọc** (`ls/find/grep memory/workspaces`) → nguồn của sự cố F0.
- Giữ nguyên rule No Shadow Files (`:1564-1569`, Hiến pháp Rule #4/#9).
- Fix: chỉ chạy linter khi turn có **ghi** vào workspace; thêm checklist lệnh `close_task.py` vào lý do chặn; H7 công nhận `close_task.py check|finalize` thay cho từng bước rời.
```python
WS_WRITE_CMD = re.compile(r"(>>?|\btee\b|\bsed\s+-i|\bmkdir\b|\bcp\b|\bmv\b|laya_gate\.py|evidence_run\.py|close_task\.py)")


def wrote_workspace(st: List[Dict[str, Any]], after: int = -1) -> bool:
    for i, nm, a in calls(st):
        if i <= after:
            continue
        if nm in WRITE_TOOLS and "/workspaces/" in tgt(a).replace("\\", "/"):
            return True
        cmd = str(a.get("CommandLine") or "") if nm == "run_command" else ""
        if "workspaces/" in cmd and WS_WRITE_CMD.search(cmd):
            return True
    return False
```
Trong `handle_stop`:
```python
        if run_linter and not touched(st, r"(\bgit\b.*\b(diff|show)\b|close_task\.py\s+check)", last):
        if not touched(st, r"(05_progress|close_task\.py\s+finalize)", last):
        if laya_gate_status(ws, "dg3", ws_root) != "PASS" or not touched(
            st, r"(laya_gate\.py.*(dg3|review)|06_laya_.*dg3|close_task\.py\s+check)", last
        ):
    ...
    if run_linter and ws and (src or wrote_workspace(st, u_idx)):
    ...
CLOSE_HINT = (
    "\n\n👉 Gộp bước đóng phiên (1 lệnh/giai đoạn):\n"
    "  1) python3 tooling/close_task.py check --workspace {ws} --claims <claims_dg3.json> --test \"<lệnh test>\"\n"
    "  2) cập nhật audit_report_<suffix>.md (trích EV- từ bước 1)\n"
    "  3) python3 tooling/close_task.py finalize --workspace {ws} --suffix <suffix> --note \"<tóm tắt>\""
)
# gắn vào reason khi src (cả Pass #1 lẫn các lần sau)
```

## F5 — `tooling/close_task.py` (điểm 5)
File mới, đơn trách nhiệm, chỉ gọi tool sẵn có (`evidence_run.py`, `laya_gate.py`, `verify_governance.py`).
```python
"""check   : evidence_run(test) -> evidence_run(git diff --stat) -> laya_gate dg3
   finalize: verify_governance -> append DONE vào 05_progress_<suffix>.md (chỉ khi PASSED)"""
EV_RE = re.compile(r"EVIDENCE (EV-[\w-]+) exit=(\d+)")

def evidence(ws, kind, command, cwd=None) -> Tuple[Optional[str], int]:
    cmd = [sys.executable, str(TOOLING / "evidence_run.py"), "--workspace", ws, "--kind", kind]
    if cwd:
        cmd += ["--cwd", cwd]
    rc, out = run(cmd + ["--", command])
    m = EV_RE.search(out)
    return (m.group(1), int(m.group(2))) if m else (None, rc or 1)

def cmd_check(a) -> int:
    rows = [("test", *evidence(a.workspace, a.kind, a.test, a.cwd)),
            ("git diff --stat", *evidence(a.workspace, "unit", "git diff --stat", a.diff_cwd))]
    rc, _ = run([sys.executable, str(TOOLING / "laya_gate.py"), "run", "--stage", "dg3",
                 "--workspace", a.workspace, "--claims", a.claims])
    rows.append(("dg3", None, rc))
    ...  # in bảng tóm tắt; exit 0 chỉ khi mọi bước = 0

def cmd_finalize(a) -> int:
    rc, _ = run([sys.executable, str(TOOLING / "verify_governance.py"), "--workspace", a.workspace, "--suffix", a.suffix])
    if rc != 0:
        return rc          # không append DONE khi governance FAILED
    prog = WS_ROOT / a.workspace / f"05_progress_{a.suffix}.md"
    ts = datetime.now().astimezone().isoformat(timespec="seconds")
    with prog.open("a", encoding="utf-8") as fh:   # append-only (Rule #17)
        fh.write(f"- [{ts}] [Agent:{a.agent}] DONE {a.suffix}: {a.note}\n")
    return 0
```
Test: `tests/test_close_task.py` — thay `close_task.run` bằng stub trong test (không đụng production): check trả !=0 khi 1 bước fail và parse đúng EV-; finalize chỉ append DONE khi verify rc=0.

## F6 — H4 không tính APPROVE gửi trước file 09 trong cùng turn (điểm 6)
- REF: `agy_guard.py:1400` `user_approved(st, first_sol_idx + 1, ...)` chỉ quét USER_INPUT **sau** lần ghi 09 đầu tiên.
- Fix: với task thường, mốc quét bắt đầu từ USER_INPUT đã mở turn chứa lần ghi 09 đầu tiên. Clean-room giữ nguyên (bắt buộc `BẮT ĐẦU` sau spec). Cổng DG1 PASS (`:1350-1354`) và DG0 vẫn chặn trước đó → không thể sửa code khi chưa có giải pháp PASS.
```python
def approval_scan_start(st: List[Dict[str, Any]], first_sol_idx: int, clean_room: bool) -> int:
    if first_sol_idx < 0:
        return 0
    if clean_room:
        return first_sol_idx + 1
    for i in range(first_sol_idx, -1, -1):
        if st[i].get("type") == "USER_INPUT":
            return i
    return 0

        ok = user_approved(st, approval_scan_start(st, first_sol_idx, is_cr), clean_room=is_cr)
```

## Impact & Test
- Caller `is_src`: `:313` (src_edits), `:1293` (H4) — chỉ thêm nhánh False cho scratch. Caller `src_edits`: H6 `:1464`, H7 `:1537`.
- Test mới trong `hooks/agy/tests/test_agy_guard.py`: scratch `.py` không bị coi là source; write `status=ERROR` bị loại khỏi `src_edits`; H7 không chạy linter cho turn chỉ đọc workspace; H7 công nhận `close_task.py check`; H4 chấp nhận APPROVE cùng turn với 09 (task thường) nhưng vẫn `force_ask` cho clean-room.
- Toàn bộ suite cũ phải xanh.

## S5 Self-Heal (bổ sung sau line-by-line diff)
- SH1: `wrote_workspace` bỏ redirect không ghi file trước khi so regex — `2>&1`, `>/dev/null`, `2>/dev/null` không còn bị tính là ghi workspace:
```python
        cmd = re.sub(r"\d?>&\d|\d?>\s*/dev/null", "", cmd)
```
- SH2: `CLOSE_HINT.format(ws=ws or "<ws>")` — không in `None` khi chưa xác định workspace.
- Test bổ sung trong test_37: lệnh `grep ... 2>&1` trên workspace → `wrote_workspace` = False.
