tier: T2
mode: propose-only-audit

# 01. Requirements — Re-Review `feature/GP2-5072-partner-disbursement-export -> develop` (v3: `af1544b`)

## 1. Mục tiêu (User Request)
- Thực hiện Code Review toàn diện lượt 3 (Propose-Only) cho nhánh `origin/feature/GP2-5072-partner-disbursement-export` (`af1544b`, sau 2 commit mới `fcbfdc9` và `af1544b`) hợp nhất vào `origin/develop` (`1857993`) tại `/Users/trainguyen/Documents/work/centralized-export-service`.
- Kiểm tra toàn bộ 4 lăng kính của `/diff-review`: **Design Pattern (`B-DES`)**, **Contract (`B-CON`)**, **Logic & Runtime (`B-LOG` / `F-LOG`)**, **Security (`B-SEC` / `F-SEC`)**; đối chiếu triệt để xem 8 findings của v2 (`F-01..F-08`) đã được xử lý sạch hay có regression / edge-case mới nào phát sinh khi chuyển sang `TransHisPgModel` / `TransHisModel` + `GetPaymentBillExportAuxiliaryHandler`.

## 2. Phạm vi Git
- **Repository:** `/Users/trainguyen/Documents/work/centralized-export-service`
- **Base ref:** `origin/develop` (`1857993`)
- **Previous Head (v2):** `3ed03e0`
- **Current Head (v3):** `origin/feature/GP2-5072-partner-disbursement-export` (`af1544b`)

## 3. Ràng buộc Thực thi (Technical Constraints từ `GEMINI.md` & Lessons)
- **TC-01 (G2 Propose-Only & Clean Working Tree):** Cấm sửa source code dự án, cấm `git checkout`, cấm `git push`. Lưu bản chụp `af1544b` vào `scratch/head_af1544b/` để neo `REF:` chính xác.
- **TC-02 (Caller & Backward-Compatibility Integrity — `B-LOG-02`, `B-CON-01`, `L078`):** Vì v3 sửa vào các file dùng chung (`GetPaymentBillExportAuxiliaryQuery`, `GetPaymentBillExportAuxiliaryHandler`, `trans-his-pg.query.ts`), bắt buộc kiểm tra tất cả callers hiện hữu (đặc biệt `PartnerCollectionTransExport`, `TransHisExport`, `InternalTransferExport`, `PayoutRequestExport`) xem có bị phá vỡ hành vi cũ không!
- **TC-03 (Dual-Source Mongo vs Postgres Parity — `B-LOG-04`, `B-CON-12`):** Kiểm tra khi chuyển sang `transHisModelNames()` / `GetAllTransHisExportQuery`, điều gì xảy ra nếu `TRANS_HIS_EXPORT_SOURCE=mongo` vs `postgres`!
- **TC-04 (Secret/PII Hygiene — `L077`, Rule #20):** Bảo vệ tuyệt đối Secret/PII; kiểm tra masking và Formula Injection (`safeText`).
- **TC-05 (Fast Execution + Real Runtime Evidence `G3/G4`):** Chạy test/probe thực tế qua `evidence_run.py` (`EV-...`), chạy `laya_gate.py` (`--url http://127.0.0.1:8200/v1/predict` cho `dg0`, `dg1`, `dg3` Mode A + Mode B `review`) và `verify_governance.py`.
