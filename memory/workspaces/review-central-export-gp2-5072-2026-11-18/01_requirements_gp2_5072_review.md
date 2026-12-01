tier: T2
mode: propose-only-audit

# 01. Requirements — Diff Review `feature/GP2-5072-partner-disbursement-export -> develop` (`centralized-export-service`)

## 1. Mục tiêu (User Request)
- Thực hiện Code Review độc lập, toàn diện (Propose-Only) cho nhánh `origin/feature/GP2-5072-partner-disbursement-export` (`0a71749`) hợp nhất vào `origin/develop` (`1857993`) tại repository `/Users/trainguyen/Documents/work/centralized-export-service`.
- Áp dụng đầy đủ 4 lăng kính của `/diff-review`: **Security (`B-SEC` / `F-SEC`)**, **Logic & Runtime (`B-LOG` / `F-LOG`)**, **Design & Architecture (`B-DES` / `F-DES`)**, **Contract (`B-CON` / `F-CON`)** theo 3 tầng luật (L1 Base + L2 Pack `fintech`).

## 2. Phạm vi & Tham chiếu Git
- **Repository:** `/Users/trainguyen/Documents/work/centralized-export-service`
- **Base ref:** `origin/develop` (`1857993`)
- **Head ref:** `origin/feature/GP2-5072-partner-disbursement-export` (`0a71749`)
- **Lưu ý lịch sử nhánh:** User gõ `feature/GP2-5072-partner-disbursement-export` (trên local chưa checkout branch local, tồn tại ở `remotes/origin/feature/GP2-5072-partner-disbursement-export`), `develop` local khớp `origin/develop` (`1857993`). Diff so sánh `origin/develop..origin/feature/GP2-5072-partner-disbursement-export` (hoặc `origin/develop...origin/feature/GP2-5072-partner-disbursement-export` — kiểm tra merge-base tại R0).

## 3. Ràng buộc Thực thi (Technical Constraints từ GEMINI.md & Lessons)
- **TC-01 (G2 Propose-Only & Clean Working Tree):** Tuyệt đối KHÔNG sửa bất kỳ file source code nào của dự án, KHÔNG `git checkout` làm thay đổi working tree của repo, KHÔNG `git push`. Mọi đọc file ở nhánh head dùng `git show 0a71749:<path>` hoặc worktree/file trích xuất vào workspace/scratch nếu cần kiểm chiếu dòng (`REF:`).
- **TC-02 (No Unbacked Findings):** Mọi finding bắt buộc gắn `REF: <abs_path>:<start>-<end>` kèm trích dẫn code thật ở head `0a71749`. Phân biệt rạch ròi `VERIFIED` và `HYPOTHESIS`.
- **TC-03 (Cross-Repo Contract Verification — `B-CON-18`):** Kiểm tra đối xứng hai đầu hợp đồng với các repo liên quan có sẵn trên máy (`core-trans-proxy-history-service-v2`, `admin-portal-gateway`, `merchant-portal-gateway`, `admin-portal-web`, `merchant-portal`, `disbursement-service`) để xác minh tên action Moleculer, DTO request/response, enum status, tên cột DB/API, và format tiền tệ.
- **TC-04 (Concurrency, Cursor/Pagination & Streaming Memory — `L020`, `L023`, `B-LOG-10..13`):** Kiểm tra kỹ cơ chế phân trang/chunking khi export dữ liệu lớn từ `history-v2`, xử lý lỗi partial chunk, memory footprint, timeout và trạng thái job export.
- **TC-05 (Secret/PII Hygiene — `L077`, Rule #20):** Che mặt nạ mọi credential/PII nếu bắt gặp; kiểm tra số tài khoản / tên thụ hưởng / PII trong log và file export.
- **TC-06 (Decision Gate `G3`):** Bắt buộc qua `laya_gate.py` (`dg0`, `dg3` Mode A calibrated claims + Mode B `review`) và chạy `evidence_run.py` thu biên lai `EV-...` cho kiểm thử/typecheck.
