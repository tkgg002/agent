---
tier: T1
mode: audit-propose-only
repo: /Users/trainguyen/Documents/work/merchant-portal-gateway
mr: https://gitlab.goopay.vn/goopay-services/merchant-portal-gateway/-/merge_requests/66
suffix: mr66
created_at: 2026-11-30T16:19:00+07:00
---

# 01 Requirements — Diff Review `merchant-portal-gateway` MR !66

## 1. Mục tiêu
- Thực hiện Propose-Only Diff Review theo quy trình `diff-review` (`R0a -> R0 -> R3.0 -> R1..R4 -> R5 -> R6`) cho Merge Request `!66` của repo `/Users/trainguyen/Documents/work/merchant-portal-gateway` (`https://gitlab.goopay.vn/goopay-services/merchant-portal-gateway/-/merge_requests/66`).
- Xuất báo cáo chuẩn theo `tooling/diff_review/report_template.md` tại `review_report_mr66.md`, qua Decision Gate `laya_gate.py` (Mode B `review` + Mode A `dg3`).

## 2. Ràng buộc Kỹ thuật (từ `GEMINI.md` & `lessons/INDEX.md`)
- **Propose-Only (Rule #1A, G2, L055):** Tuyệt đối không sửa source code, không checkout/sửa working tree của repo, không chạy `git push` / `git reset --hard`.
- **Template-First R3.0 (diff-review 5A, L008):** So khuôn từ `base` trước khi chạy R1/R2/R4; bắt buộc có Design Verdict (`ON-PATTERN` / `OFF-PATTERN` / `NO-TEMPLATE`).
- **Evidence & REF (L016, L018, L068):** Mọi finding phải có `REF: <abs_path>:<start>-<end>` + trích code thật; mọi lệnh kiểm chứng thực thi qua `evidence_run.py` lấy mã `EV-...`. Không suy diễn từ unit test mock hay description `UNAVAILABLE`.
- **No Secret/Token Leak (Rule #20):** Không ghi/in GitLab token, password, PII vào memory/report.
- **Head Freshness & Target Confirmation (diff-review 5B/5C):** Fetch SHA ở R0a và kiểm tra lại trước R6. Nếu `source=git-only` và `base_assumed=true` phải kiểm tra `base_candidates[]` đúng quy tắc 5C (hỏi xác nhận User, không đoán nhánh đích).
- **Memory Protection (Rule #17, G1, L007):** Không `Overwrite=true` file memory đã tồn tại; `05_progress_mr66.md` append-only.
