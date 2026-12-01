---
tier: T2
mode: propose-only
workspace: fix-recon-heal-shadow-missing-2026-11-26
suffix: recon_heal_shadow
created_at: 2026-11-26T16:28:00+07:00
---

# 01. Requirements — Điều tra & Đề xuất Fix Bug Recon Heal báo đã chạy nhưng không ghi vào Shadow DB + Debezium Connector FAILED khi tắt MongoDB

## 1. Bối cảnh & Yêu cầu của User
User phản ánh 2 vấn đề thực tế khi vận hành hệ thống CDC (`data-hub`):
1. **Bug chính (Critical — Recon Heal không có dữ liệu ở Shadow):**
   - Sau khi tắt MongoDB rồi bật lại, User chạy **Recon** → kết quả Recon hiển thị rõ **số dòng lệch** và **số dòng thiếu**.
   - Khi User bấm **Heal** → hệ thống chỉ báo **"đã chạy"** (dispatched/success), **nhưng kiểm tra Shadow DB thì không có dữ liệu được ghi vào** (`ko có database ở shadow`).
2. **Nỗi đau vận hành (Operational Pain Point — Debezium FAILED khi MongoDB tắt):**
   - Tắt MongoDB làm **toàn bộ Debezium connector chuyển sang trạng thái `FAILED`**, buộc phải restart thủ công từng connector mới chạy lại được.

## 2. Mục tiêu (Scope — Propose-Only)
- **S2 (Forensic Investigation):** Truy vết end-to-end với bằng chứng `file:line` và runtime/DB evidence (`EV-...`) trên cả 3 repo (`cdc-cms-web`, `cdc-cms-service`, `centralized-data-service`):
  1. Toàn bộ luồng từ UI bấm Heal (`ReconPipelineGrid` / `ExecuteHealModal`) → CMS API (`TriggerHeal` / `TriggerExecuteHeal`) → NATS command (`cdc.cmd.recon-heal` / `cdc.cmd.execute-heal`) → Worker (`HandleReconHeal` / `HandleExecuteHeal` → `FetchAndWriteByIDsWithAccepted` → `processHealDocs` → `EventHandler.HandleRaw` → `BatchBuffer.FlushTableWithContext` → `resolveDB` → Shadow DB).
  2. Toàn bộ luồng cấu hình & giám sát Debezium MongoDB connector (`sync_handler` / connector provisioner / health monitor) khi MongoDB mất kết nối rồi sống lại.
- **S2.5 (DG0):** Phản biện ngược mọi giả định trước khi đề xuất giải pháp.
- **S3 (Solution + Code Demo):** Đề xuất **1 phương án tối ưu duy nhất** ánh xạ 1-1 cho từng nguyên nhân gốc (`F1..Fn`), kèm Code Demo hiển thị trên chat, qua cổng `DG1 + DG2` và `DG3`.
- **Chế độ Propose-Only:** **TUYỆT ĐỐI KHÔNG sửa source code** cho tới khi User gửi `APPROVE` tường minh.

## 3. Ràng buộc Kỹ thuật (Technical Constraints trích từ Global Lessons)
- **Từ `04_pipeline_cdc_and_kafka.summary.md` (`L096`, `L097`, `L116`, `L118`):**
  - Mọi đường ghi Shadow phải đi đúng target Shadow DB (`connectionManager.GetShadowDB`), cấm fallback ngầm về Control-Plane DB hoặc nuốt lỗi silent drop (`return 0, nil`).
  - Đối chiếu đồng nhất `schema.table`, `source_conn`, `binding_scope`, định dạng PK/ID (`ObjectID` / `string` / `int` / `UUID`), và OCC guard (`_source_ts`) giữa Recon, Heal, EventHandler và BatchBuffer.
  - Phải đối chiếu cả đường async `202 Accepted` (CMS UI báo "đã chạy" vs kết quả thực thi thực tế của worker trong `cdc_jobs` / `cdc_reconciliation_report` / `cdc_activity_log`).
- **Rule #20 (Secret/PII Hygiene):** Cấm ghi thô mật khẩu, URI có credentials, hoặc token vào bất kỳ file nào trong `agent/memory/`.
- **Architecture DNA:** Đơn trách nhiệm (file `< 600` LOC), cấm thêm mock closure (`*Fn`) vào struct production, tuân thủ `forbidden_ifelse_files` nếu đụng tới.

## 4. Tiêu chí Hoàn thành (Acceptance Criteria — Giai đoạn Propose-Only)
- [ ] Xác định chính xác nguyên nhân gốc (`VERIFIED` kèm `file:line` và runtime evidence `EV-...`) giải thích trọn vẹn tại sao Heal báo đã chạy nhưng Shadow DB không có dữ liệu.
- [ ] Xác định chính xác nguyên nhân gốc tại sao Debezium MongoDB connector rơi vào `FAILED` vĩnh viễn khi Mongo tắt và phải restart tay.
- [ ] `09_tasks_solution_recon_heal_shadow.md` có 1 giải pháp tối ưu + Code Demo ánh xạ 1-1 từng phát hiện.
- [ ] Pass đủ `DG0`, `DG1+DG2`, `DG3` qua `laya_gate.py` và `verify_governance.py = PASSED`.
