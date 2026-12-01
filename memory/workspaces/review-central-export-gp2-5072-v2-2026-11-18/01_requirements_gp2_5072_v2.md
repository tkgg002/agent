tier: T2
mode: propose-only-audit

# 01. Requirements — Re-Review `feature/GP2-5072-partner-disbursement-export -> develop` (v2, Focus: Design Pattern)

## 1. Mục tiêu (User Request)
1. Giải thích bằng chứng vật lý vì sao lần chạy trước / lượt chờ vừa rồi bị chậm (`transcript.jsonl` + `05_progress_gp2_5072_review.md`).
2. Thực hiện Code Review lại (Propose-Only) cho nhánh `origin/feature/GP2-5072-partner-disbursement-export` (`3ed03e0`, gồm 2 commit mới `579e611` và `3ed03e0` sau `0a71749`) hợp nhất vào `origin/develop` (`1857993`) tại `/Users/trainguyen/Documents/work/centralized-export-service`.
3. **Ưu tiên số 1: Design Pattern & Architecture (`B-DES-*` / `F-DES-*`)** — đối chiếu trực tiếp với các handler/strategy canonical đang chạy trên `origin/develop` (đặc biệt `PartnerCollectionTransExport` mới merge ở `11589aa` / `1857993` và các handler export chuẩn trong repo), kiểm tra Open-Closed, Registry/Strategy/Factory, Single Responsibility, DI/wiring, duplicate code, interface abstraction, DB migration backward-compatibility; đồng thời quét nhanh 3 lăng kính còn lại (`Contract`, `Logic`, `Security`) để xác nhận các fix ở `579e611` + `3ed03e0` không tạo regression.

## 2. Phạm vi Git
- **Repository:** `/Users/trainguyen/Documents/work/centralized-export-service`
- **Base ref:** `origin/develop` (`1857993`)
- **Previous Head (v1):** `0a71749`
- **Current Head (v2):** `origin/feature/GP2-5072-partner-disbursement-export` (`3ed03e0`)

## 3. Ràng buộc Thực thi (Technical Constraints từ `GEMINI.md` & Lessons)
- **TC-01 (G2 Propose-Only & Clean Working Tree):** Cấm sửa source code dự án, cấm `git checkout` bẩn working tree, cấm `git push`. Dùng `git show 3ed03e0:<path>` hoặc snapshot read-only trong workspace `scratch/` để neo `REF: <abs_path>:<start>-<end>` chính xác cho `laya_gate.py`.
- **TC-02 (Design Pattern Canonical Parity — `B-DES-01..17`, `L078`):** Phải đối chiếu cấu trúc class/handler/service/constant/wiring của `PartnerDisbursement` với ít nhất 2 luồng export canonical trên `origin/develop` (gồm `PartnerCollectionTransExport` vừa merge tại `11589aa` và các handler chuẩn khác) để phân biệt pattern chuẩn của repo vs tự sáng tác/rò rỉ tầng.
- **TC-03 (Concurrency, Chunking & Resource Cleanup — `L020`, `L023`):** Kiểm tra lifecycle stream/file/chunk pagination khi export dữ liệu lớn.
- **TC-04 (Secret/PII Hygiene — `L077`, Rule #20):** Không lưu thô secret/PII vào workspace memory; kiểm tra masking log/export.
- **TC-05 (Fast Single-Pass Execution & Decision Gate `G3`):** Diff nhỏ (≤10 file) chạy trực tiếp 1 vòng tuần tự không spawn sub-agent thừa (tránh độ trễ 33 phút như v1); qua đầy đủ `laya_gate.py` (`dg0`, `dg1`, `dg3` Mode A + Mode B `review`), `evidence_run.py` (`EV-...`), và `verify_governance.py`.
