# Requirements — Audit Vòng 3 (`cpqr_r3`): Kiểm Tra Bản Cập Nhật Nhẹ Ngày 01-12-2026

tier: T2
mode: audit-propose-only
- **Bản trước (30-11 13:26):** [`source_doc_cpqr_1326.md`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_1326.md)
- **Bản cập nhật mới nhất (01-12 09:01 — User dán trực tiếp):** [`source_doc_cpqr_20261201.md`](file:///Users/trainguyen/Documents/work/agent/memory/workspaces/review-doc-cpqr-2026-11-30/source_doc_cpqr_20261201.md)

## Yêu cầu
1. Diff nguyên văn từng dòng giữa bản `30-11 13:26` và bản mới `01-12 09:01` để xác định chính xác 100% các thay đổi vừa được cập nhật.
2. Kiểm tra tính chính xác & mâu thuẫn mới phát sinh của từng thay đổi mới (đặc biệt: quy tắc mới `AMOUNT_BELOW_MINIMUM` mặc định `2.000đ` đối chiếu với đơn hàng `0đ` và hạn mức ở Mục 2.3!).
3. Tổng hợp ngắn gọn, rõ ràng: cái nào đã vá sạch, cái nào phát sinh mâu thuẫn mới, cái nào còn tồn đọng thực sự đáng sửa trước khi gửi đối tác. Chạy `evidence_run.py`, `DG1`, `DG3`, `verify_governance.py --suffix cpqr_r3`.
