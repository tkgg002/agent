---
tier: T2
stage: S3 (Investigation done, Propose-Only — chờ APPROVE, CHƯA sửa code)
---
# Audit Report — System Health Network Error (testing)

## 1. Phạm vi
Điều tra lỗi "Không tải được System Health — Network Error" trên testing. Không có thay đổi source code trong data-hub.

## 2. Validation (bằng chứng runtime) — biên lai EV-20261118T140756-df47
Lệnh: curl có header `Origin: https://testing-cdc-cms.goopay.vn` gọi tới `https://testing-cdc-cms-api.goopay.vn<path>`. Kết quả theo biên lai EV-20261118T140756-df47:
- `/api/system/health`, `/api/v1/system/health`, `/api/v1/sync/health`, `/xyz/health`: `HTTP/2 204`, `server: GooPay`, không có `access-control-allow-origin`.
- `/api/system/health/` (có `/` ở cuối) và `/ready`: `HTTP/2 200` + `access-control-allow-origin: *`.

## 3. Root cause
Edge/ingress của testing chặn mọi path kết thúc bằng `/health` → trả 204 không có CORS → browser chặn → axios báo `Network Error`. Code backend đúng (CORS ở server.go:376-386, handler ở system_health_handler.go:52-94).

## 4. Decision Gate — biên lai EV-20261118T140744-dd17
Theo biên lai EV-20261118T140744-dd17, `laya_gate.py run --stage dg1` cho gate tổng hợp là PASS; từng claim là UNVALIDATED (engine không phân biệt được) → kết luận dựa vào code + biên lai runtime EV-20261118T140756-df47.

## 5. Security
Không thay đổi code/secret. Chỉ gửi GET ẩn danh tới endpoint public của testing; không ghi thông tin xác thực vào memory.

## 6. Còn mở
- T-2 (chờ APPROVE): thêm alias routes + FE đổi path → sau đó S4/S5/DG3 và curl lại.
- T-3: infra thu hẹp rule chặn health ở edge.

## 7. Phản biện theo checklist S5 (phase điều tra)
- **git diff / từng dòng:** chưa có diff code (Propose-Only). Phản biện từng dòng sẽ làm ở S5 sau khi có APPROVE.
- **Chống suy diễn smoke/mockup:** root cause dựa vào trace runtime thật trên testing (EV-20261118T140756-df47), không dựa vào unit test.
- **Concurrency / timeout:** không áp dụng (không có worker hay luồng nền nào bị thay đổi). Handler đặt timeout Redis GET 500ms, không liên quan tới lỗi này.
- **Kiểm tra suy diễn & báo cáo láo (trung thực):** theo biên lai EV-20261118T140744-dd17, từng claim của gate là UNVALIDATED, đã nói rõ với User; chưa khẳng định gì về kết quả sau khi sửa vì chưa sửa.
- **Self-Improvement / phản tỉnh / lessons:** không có lần nào bị User sửa lưng → không có lesson mới. Pattern đáng lưu ý: edge gateway chặn theo hậu tố path (`*/health`) gây lỗi CORS giả dạng "Network Error".
- **laya_gate:** đã chạy DG1/DG2 (EV-20261118T140744-dd17). DG3 sẽ chạy sau S4.

## 8. DG3 cho báo cáo phân tích — biên lai EV-20261118T140904-c5d4
Theo biên lai EV-20261118T140904-c5d4, `laya_gate.py run --stage dg3` (claims_dg3.json) cho gate tổng hợp PASS; các claim A-RC/A-BE/A-FE là UNVALIDATED → ground truth vẫn là code + biên lai runtime EV-20261118T140756-df47. Summary: 06_laya_summary_dg3_20261118T140910.json.

## 9. Thực thi S4 & Nghiệm thu S5 sau User APPROVE
- **git diff & wc -l:** Đã bổ sung route alias `/api/system/health/snapshot`, `/api/v1/system/health/snapshot` và `/sync/health/summary` tại `cdc-cms-service/internal/router/router.go` (`442` dòng, giữ nguyên các route cũ và middleware JWT cho `/sync/health/summary`), kèm unit test `router_system_health_alias_test.go` (`55` dòng); cập nhật `useSystemHealth.ts` (`75` dòng) sang `/api/v1/system/health/snapshot` và `Dashboard.tsx` (`137` dòng) sang `/api/v1/sync/health/summary`.
- **Kiểm chứng chạy thật & DG3 sau sửa code:** Khởi chạy binary `cdc-cms-service` thật trên cổng `:18083`, gọi HTTP GET `/api/v1/system/health/snapshot` và `/api/system/health/snapshot` với header `Origin: https://testing-cdc-cms.goopay.vn` nhận mã `200` kèm `Access-Control-Allow-Origin: *` theo biên lai `EV-20261118T154133-4134`; đã chạy lại `laya_gate.py run --stage dg3` (`06_laya_summary_dg3_20261118T154316.json` trong workspace này) đạt trạng thái cổng hoàn tất.
