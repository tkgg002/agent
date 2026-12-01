# 09. Solution — `agent-workflow-latency-2026-11-18` (suffix `wf_latency`)

tier: T2

## F0 — Bug `active_ws()` bắt nhầm tên workspace (User APPROVE)
- **Root cause (VERIFIED):** `hooks/agy/agy_guard.py:407-415` dùng regex `/memory/workspaces/([^/\"\\]+)/` trên JSON args mọi tool call; chuỗi lệnh `find ... -not -path '*/memory/workspaces/*' -not -path '*/.git/*'` khớp và trả về `*' -not -path '*` (ký tự `'`, `*`, khoảng trắng không bị loại; không kiểm thư mục tồn tại).
- **Hậu quả (VERIFIED, phiên a7aefdd2):** H7 `agy_guard.py:1609-1626` gọi `verify_governance.py --workspace "*' -not -path '*"` → FAILED → chặn Stop 3 lần liên tiếp trong 1 turn T0 chỉ đọc.
- **Fix:** chỉ chấp nhận tên dạng slug `[A-Za-z0-9][A-Za-z0-9._-]*` VÀ thư mục phải tồn tại (primary hoặc FALLBACK_WS_ROOT); duyệt mọi match trong cùng tool call (`finditer`) để match hợp lệ phía sau không bị match rác phía trước che mất.

### Code Demo (F0)
```python
WS_NAME_RE = r"/([A-Za-z0-9][A-Za-z0-9._-]*)/"


def active_ws(st: List[Dict[str, Any]], ws_root: Optional[Path] = None) -> Optional[str]:
    base = ws_root or WS_ROOT
    roots = [str(base), "/memory/workspaces"]
    for _, _, a in reversed(list(calls(st))):
        dumped = json.dumps(a, ensure_ascii=False)
        for r in roots:
            for m in re.finditer(re.escape(r) + WS_NAME_RE, dumped):
                name = m.group(1)
                if (base / name).is_dir() or (FALLBACK_WS_ROOT / name).is_dir():
                    return name
    return None
```
- **Test mới** (`hooks/agy/tests/test_agy_guard.py`): (a) lệnh `find -not -path '*/memory/workspaces/*'` → `None`; (b) đường dẫn workspace có thật → trả đúng tên; (c) tên slug hợp lệ nhưng thư mục không tồn tại → `None`.
- **Impact:** mọi caller `active_ws` (`agy_guard.py:1328, 1429, 1531`) chỉ nhận thêm `None` khi workspace không tồn tại — đã là nhánh hợp lệ sẵn (`if not ws: ...`).

## F1..F5 — Phân rã độ trễ phiên core `/agent` (S2, Propose-Only — chưa sửa)
Nguồn số đo: 10 phiên gần nhất (`~/.gemini/antigravity/brain/*/transcript*.jsonl`), 795 phút wall, 1399 model steps.

| # | Phát hiện (VERIFIED, số đo) | Nguồn |
| :--- | :--- | :--- |
| F1 | Trung bình **34s/step**, phiên 70–233 steps. Thực thi lệnh thật chỉ ~197/795 phút (25%); còn lại ~75% là thời gian LLM sinh mỗi step (read_file-step 15–20s dù đọc file ~0ms). ⇒ **Số step là đòn bẩy chính**, không phải tốc độ tool. | script phân rã |
| F2 | **52% thời gian (417 phút, 668 steps)** dành cho bước governance: ghi docs `memory/`, `laya_gate`, `evidence_run`, `verify_governance`, đọc SKILL/lessons, `.bak`. Task thật chỉ 48%. | script phân rã |
| F3 | **H7 Stop-hook chặn 49 lần/10 phiên**; 414 steps (~196 phút, 25%) phát sinh sau lần chặn đầu tiên trong turn (bù audit_report, DG3, 05_progress, verify). Có lần chặn nhầm (F0). | `agy_guard.py:1531-1660` |
| F4 | Hook tiêm text lớn vào context: H1 BOOT 61 lần × 8.4KB, H6 FINAL_AUDIT 32 lần × 12.3KB (tiêm cả khi write bị deny), H7 51 × 2.5KB ⇒ ~1MB phình context ⇒ mỗi step sau đó đọc thêm token. | `agy_guard.py:127-170`; `src_edits` `:309-314` không kiểm status tool call ⇒ write bị deny vẫn tính là "đã sửa source" |
| F5 | H4 coi mọi `.py` (kể cả script scratch ngoài repo, trong brain/scratch) là source → đòi DG1 PASS → ép thêm vòng 09+claims+laya. Đã tái hiện trực tiếp phiên này. | `agy_guard.py` SRC_EXT + H4 |
| F6 | Bản thân hook chạy nhanh (pre-invocation 0.31s, pre-command 0.06s, stop 0.12s); H6 `go build ./...` 10.7s, `tsc` 4.4s mỗi lần có sửa source. **Không phải** nguyên nhân chính. | benchmark |

### Đề xuất tối ưu (1 phương án, chờ APPROVE riêng)
1. **H4/H6 chỉ áp dụng cho file nằm trong một repo có `.agent-project.json`** (dùng `component_for(f)` sẵn có): file ngoài repo dự án (scratch, /tmp, brain) không coi là source → bỏ F5.
2. **H6 FINAL_AUDIT chỉ tiêm 1 lần/turn và chỉ khi write thành công** (hiện tiêm 12KB cả khi bị deny) → giảm F4.
3. **H1 BOOT: tiêm bản rút gọn ≤1.5KB** (con trỏ + trạng thái Laya) thay vì 8.4KB mỗi user turn; GEMINI.md đã nằm sẵn trong system prompt → giảm F4.
4. **H7 gom toàn bộ thiếu sót vào 1 lần chặn duy nhất kèm checklist lệnh cụ thể** và không chặn turn chỉ-đọc (không có write source / không tạo workspace) → giảm F3.
5. **Tooling gộp:** 1 lệnh `close_task.py --ws --suffix` chạy tuần tự evidence_run → laya dg3 → verify_governance → append DONE (thay 4–6 steps LLM riêng lẻ, mỗi step ~25–40s) → giảm F2.
