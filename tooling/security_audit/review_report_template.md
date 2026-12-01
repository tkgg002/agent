# Fintech Security Remediation & Verification Report — `<suffix>`

- **Repo:** `<repo>` | **Commit (`head_sha`):** `<head_sha>` | **Ngày:** `<YYYY-MM-DD>` | **Agent:** `<model>`
- **Chế độ:** Propose-Only (Bám sát 100% danh sách `FINDING-ID` đầu vào; chờ User `APPROVE` trước khi bàn giao `muscle-execute` áp dụng bản vá)
- **Nguồn đầu vào:** `findings_<suffix>.json` | **Handoff Remediation JSON:** `remediation_<suffix>.json`

---

## 1. Bảng Tổng hợp Triage & Kế hoạch Khắc phục (1-to-1 `FINDING-ID`)
| `FINDING-ID` | Severity gốc | Kết luận (`Confirmed` / `False Positive`) | Tầng khắc phục (`fix_layer`) | Tương thích ngược | Rủi ro Deadlock / Latency | Trạng thái |
| :--- | :---: | :---: | :--- | :---: | :--- | :---: |
| `FSEC-001` | `Critical` | `Confirmed` | `db_constraint_and_transaction_lock` | `true` | Thấp / contention nhẹ trên hot wallet | Chờ `APPROVE` |

> Nếu `remediations: []` (khớp `findings: []`), ghi rõ: *"Không có `FINDING-ID` cần khắc phục — 100% parity với báo cáo tấn công."*

---

## 2. Chi tiết Thẩm định & Thiết kế Bản vá theo từng `FINDING-ID`

### `FSEC-001` — `<Tiêu đề>` → **`Confirmed` | `False Positive`**
- **Kết luận xác thực (`triage`):** `Confirmed` | `False Positive` (nếu mục gốc là `HYPOTHESIS` đã chứng minh an toàn → ghi `False Positive` kèm dẫn chứng chốt chặn)
- **Bằng chứng xác thực chéo (`triage_evidence`):**
  - `REF: <path>:<line|start-end>` — `<kiểm tra gateway / middleware / auth guard / DB constraint>`

#### Nếu `Confirmed`:
- **Tầng khắc phục gốc rễ (`fix_layer`):** `<db_constraint | transaction_lock | middleware | service_domain | logger_central | secret_store | async_consumer>`
- **Phương án xử lý triệt để (`root_cause_fix`):** `<mô tả cơ chế chặn tận gốc>`
- **Giảm thiểu tạm thời (`interim_mitigation`):** `<giải pháp tạm thời nếu cần hoặc 'none'>`
- **Bản vá đề xuất tối giản (`minimal_patch` — `diff` hoặc `pseudocode`):**
  - **Files chạm tới:** `<target_files>`
  ```text
  <minimal diff hoặc pseudocode>
  ```
- **Đánh giá Tác động phụ (`blast_radius` — Bắt buộc đủ 5 trường):**
  - **`backward_compatible`:** `true | false`
  - **`client_behavior_change`:** `<none hoặc cảnh báo chi tiết thay đổi hành vi/mã lỗi client>`
  - **`deadlock_risk`:** `<nguy cơ deadlock & quy ước thứ tự khóa>`
  - **`latency_impact`:** `<tác động độ trễ truy vấn / contention>`
  - **`background_jobs_impact`:** `<tác động tới worker / consumer / cron / recon>`
- **Verification Gate (`verification_gate` — Kịch bản test chứng minh lỗ hổng đã bị chặn):**
  1. `[integration | unit]` **`<TestName>`**: `<assertion cụ thể chứng minh kịch bản tấn công ở FSEC-001 bị chặn>`

#### Nếu `False Positive`:
- **Lý do bác bỏ:** Chốt chặn bảo vệ đã tồn tại tại `<REF: path:line>` (gateway/middleware/DB constraint); không sửa code để giữ Minimal Impact.

---

## 3. Kiểm định Handoff & Decision Gate (R4 & R5)
- **Handoff Parity Check (`handoff_check.py validate-review`):** `EV-...` (`pass: true/false`, 100% parity `FINDING-ID`, `head_sha` khớp `HEAD`)
- **Decision Gate (`laya_gate.py run --stage dg12`):** `06_laya_summary_dg1_<ts>.json` & `06_laya_summary_dg2_<ts>.json` (`gate=<PASS|...>`)

## 4. Chờ Lệnh `APPROVE`
Trình bày rõ các cảnh báo nếu có bất kỳ bản vá nào đặt `backward_compatible: false`. **DỪNG CHỜ USER `APPROVE`** trước khi bàn giao `muscle-execute` áp dụng sửa đổi vào repo (và chạy lại đầy đủ các test trong **Verification Gate** ở chặng S4/S5).
