# Requirements — Audit Vòng 2: Đối Chiếu Cập Nhật `Tai-lieu-tich-hop-thanh-toan-CPQR-goopay (2).docx` (13:26) & `doc-cpqr.ini` (11:59)

tier: T2
mode: audit-propose-only
- **Target Review File (11:59):** `/Users/trainguyen/Documents/review/doc-cpqr.ini`
- **Source Spec (11:45 — bản vòng 1 đã sửa):** `/Users/trainguyen/Downloads/Tai-lieu-tich-hop-thanh-toan-CPQR-goopay (1).docx` -> snapshot [`source_doc_cpqr_1145.md`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1145.md)
- **Source Spec (13:26 — bản cập nhật mới nhất):** `/Users/trainguyen/Downloads/Tai-lieu-tich-hop-thanh-toan-CPQR-goopay (2).docx` -> snapshot [`source_doc_cpqr_1326.md`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1326.md)

## Yêu cầu
1. Kiểm chứng toàn bộ thay đổi giữa bản `11:45` (`(1).docx`) và bản cập nhật mới nhất `13:26` (`(2).docx`), đối chiếu 1-1 với các mục trong `doc-cpqr.ini` (11:59).
2. Xác định rõ: mục nào đã sửa đạt, mục nào phát sinh lỗi mới (regression) hoặc đổi ngược hành vi kỹ thuật cần check BE, và mục nào từ vòng 1 vẫn còn tồn đọng chưa vá.
3. Kiểm định bằng chứng qua `evidence_run.py` (`EV-`), `DG1` & `DG3` (`laya_gate.py`), xuất `09_tasks_solution_cpqr_r2.md` và `audit_report_cpqr_r2.md` (Propose-Only, không sửa file gốc).

## Technical Constraints
- **G1/G2 (Propose-Only & No Overwrite):** Không sửa file `.docx` hay `doc-cpqr.ini`; dùng suffix mới `cpqr_r2` trong cùng workspace.
- **L004/L016/L073/L074:** Mọi khẳng định bám sát `file:line` và biên lai `EV-`; claims DG1/DG3 đơn ý kèm control 1-fact.
- **Rule #20:** Email tác giả đã được mask (`<masked-email>`) trong tất cả snapshot `source_doc_cpqr_*.md`.
