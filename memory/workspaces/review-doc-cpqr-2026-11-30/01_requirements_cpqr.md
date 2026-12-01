# Requirements — Audit tính chính xác của `doc-cpqr.ini` đối chiếu Tài liệu CPQR v1.0

tier: T2
mode: audit-propose-only
- **Target Review File:** `/Users/trainguyen/Documents/review/doc-cpqr.ini`
- **Source Spec:** Tài liệu kỹ thuật tích hợp thanh toán CPQR v1.0 (25-11-2026), bản snapshot đối chiếu lưu tại `source_doc_cpqr_v1.0.md` trong workspace này.

## Yêu cầu
1. Kiểm tra (audit) độc lập toàn bộ các nhận định trong `/Users/trainguyen/Documents/review/doc-cpqr.ini` (Nhóm A: A1–A7, Nhóm B: 1–4, Nhóm C: 4 mục) đối chiếu nguyên văn với Tài liệu kỹ thuật CPQR v1.0.
2. Phân loại từng nhận định: **CHÍNH XÁC (VERIFIED)** / **CHÍNH XÁC MỘT PHẦN (PARTIAL — chỉ rõ điểm lệch/cường điệu/chưa có bằng chứng)** / **SAI (INCORRECT)**.
3. Phát hiện các điểm **BỎ SÓT (MISSED)** quan trọng ngay trong Tài liệu CPQR v1.0 mà `doc-cpqr.ini` chưa nêu ra (nhất là về chữ ký, code mẫu, validation, state machine, đối soát).
4. Kiểm định bằng chứng qua Decision Gate `DG3` (`laya_gate.py`), lưu báo cáo vật lý tại `audit_report_cpqr.md`, tuyệt đối không tự ý chỉnh sửa file gốc (Propose-Only).

## Technical Constraints (từ Lessons INDEX & T1)
- **G1/G2 (Propose-Only & No Overwrite):** Tuyệt đối không sửa `/Users/trainguyen/Documents/review/doc-cpqr.ini` hay bất kỳ source code nào.
- **L016/L046/L073:** Mọi nhận định phải gắn trích dẫn `file:line` vật lý chính xác từ `doc-cpqr.ini` và `source_doc_cpqr_v1.0.md`; phân biệt rạch ròi `VERIFIED` (có trên văn bản) với `UNVERIFIED / ASSUMPTION` (tuyên bố về "code đang chạy" khi không có source code CPQR trên máy).
- **L048/L072:** Mở đầu bằng **Direct Summary** 2–4 câu và bảng tổng hợp Executive Summary rõ ràng.
- **Rule #20:** Mask PII (email) khi lưu tài liệu vào `agent/memory/`.
