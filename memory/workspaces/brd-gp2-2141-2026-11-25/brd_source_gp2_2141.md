## GP2-2141 — Auto Reconciliation
- type: epic | status: In Progress | priority: Medium | parent: -
- labels: - | components: - | updated: 2026-09-28T13:52:18.650+0700
- links: blocks SRE-1478; blocks SRE-1480; blocks SRE-1481

### Description
(trống)

### Acceptance Criteria
(trống)

### Changelog
- [2026-09-28T13:52:18.650+0700] story points: '' -> '157'
- [2026-08-18T10:00:51.800+0700] link: '' -> 'This work item blocks SRE-1481'
- [2026-08-18T10:00:19.795+0700] link: '' -> 'This work item blocks SRE-1480'
- [2026-08-18T09:56:34.458+0700] link: '' -> 'This work item blocks SRE-1478'
- [2026-08-17T14:46:49.725+0700] status: 'To Do' -> 'In Progress'

## GP2-2482 — [BE] Research Data Collection cho đối soát đa kênh
- type: story | status: Done | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-07-03T13:49:56.915+0700
- links: blocks SRE-1183

### Description
Hiện tại: Mỗi đối tác có thể gửi dữ liệu qua kênh khác nhau như SFTP, API hoặc Email, nên cần phân tích trước cách kết nối, lấy file/data, lưu raw data và xử lý lỗi.
Mong muốn:
BE đề xuất phương án kỹ thuật cho Data Collection, gồm:

- Flow xử lý chung: trigger job → load config → collect data → validate intake → lưu raw data → update job status.
- Config cần có theo partner/channel.
- Cách xử lý từng channel: SFTP/API/Email/Manual Upload.
- Các lỗi chính cần handle: không có file, sai format, duplicate, timeout, credential lỗi.
- Log/audit cần lưu để trace job.

### Acceptance Criteria
(trống)

### Comments
- [2026-06-22T11:48:10.739+0700] Hỷ Quốc Mạnh: # AUTO RECONCILIATION - END TO END FLOW  # 1. COLLECT EXTERNAL DATA  ## Business Thu thập dữ liệu từ:  - Bank sFTP - Partner sFTP - Email Attachment - Partner API  ## Technology  ``` n8n  ```  ## Components  ``` Cron Trigger SFTP Node Email Node HTTP Request Node  ```  ## Output  ``` Raw File Raw JSON Raw Attachment  ```  # 2. STORE RAW DATA  ## Business Lưu dữ liệu nguyên bản phục vụ:  - Audit - Reprocess - Debug  ## Technology  ``` Go Core Service + sFTP Storage  ```  ## Components  ``` File Registry Service Checksum Service Storage Service  ```  ## Output  ``` /recon-raw/      /bvb/     /bidv/     /napas/  ```  # 3. REGISTER FILE  ## Business Theo dõi file đã nhận.  ## Technology  ``` Go PostgreSQL  ```  ## Table  ``` recon_collected_files  ```  ## Output  ``` File Metadata  ```  # 4. DETECT TEMPLATE  ## Business Kiểm tra source này đã có template chưa.  ## Technology  ``` Go PostgreSQL  ```  ## Table  ``` recon_mapping_templates  ```  ## Decision  ``` ACTIVE TEMPLATE     ↓ Parse File  NO TEMPLATE     ↓ Generate Template  ```  # 5. GENERATE TEMPLATE  ## Business Hiểu cấu trúc file mới. Ví dụ:  ``` partnerCode price status  ```  ## Technology  ``` Go + Claude API  ```  ## Flow  ``` Header Sample Rows     ↓ Claude     ↓ Mapping Template  ```  ## Output  ``` {   "partnerCode": "partner_code",   "price": "amount",   "status": "transaction_status" }  ```  # 6. APPROVE TEMPLATE  ## Business Review template trước khi chạy production.  ## Technology  ``` Admin API Go  ```  ## Output  ``` ACTIVE TEMPLATE  ```  # 7. PARSE FILE  ## Business Convert raw file sang schema chuẩn.  ## Technology  ``` Go Parser  ```  ## Libraries  ``` encoding/csv excelize encoding/json  ```  ## Output  ``` {   "partner_code": "ABC",   "amount": 10000,   "status": "SUCCESS" }  ```  # 8. IMPORT EXTERNAL DATA  ## Business Lưu dữ liệu ngoài vào staging.  ## Technology  ``` Go PostgreSQL  ```  ## Table  ``` external_transactions  ```  ## Output  ``` Normalized External Transactions  ```  # 9. SNAPSHOT INTERNAL DATA  ## Business Lấy dữ liệu từ hệ thống nội bộ.  ## Technology  ``` Go Internal DB  ```  ## Table  ``` internal_transactions_snapshot  ```  ## Output  ``` Internal Transactions Snapshot  ```  # 10. RECONCILIATION MATCHING  ## Business Đối soát dữ liệu.  ## Technology  ``` Go Reconciliation Engine  ```  ## Matching Strategy  ``` Exact Match  Bank Reference Match  Partner Reference Match  Candidate Match  ```  ## AI  ``` Không dùng AI  ```  # 11. STORE RESULT  ## Business Lưu kết quả đối soát.  ## Technology  ``` Go PostgreSQL  ```  ## Table  ``` reconciliation_results  ```  ## Status  ``` MATCHED  STATUS_MISMATCH  AMOUNT_MISMATCH  INTERNAL_ONLY  EXTERNAL_ONLY  POSSIBLE_MATCH  ```  # 12. EXPLAIN EXCEPTION  ## Business Giải thích các case lệch.  ## Technology  ``` Go + Claude API  ```  ## AI Usage  ``` STATUS_MISMATCH  AMOUNT_MISMATCH  POSSIBLE_MATCH  ```  ## Output  ``` Reason  Suggested Action  Confidence  ```  # 13. OPERATOR REVIEW  ## Business Xử lý các case rủi ro.  ## Technology  ``` Admin Dashboard Go API  ```  ## Actions  ``` Approve  Reject  Ignore  Retry Sync  Export Report  ```  # TECHNOLOGY SUMMARY  ## Collect Layer  ``` n8n  ```  ## Core Backend  ``` Go Gin GORM/sqlc  ```  ## AI  ``` Claude API  ```  ## Database  ``` PostgreSQL  ```  ## Raw Storage  ``` sFTP  ```  ## Reconciliation Engine  ``` Go  ```  ##  Automation Strategy Rule-based Go Code:  ``` Detect Format Change  Validate Template  Parse Data  Normalize Data  Match Transaction  Generate Basic Explanation  ``` Optional LLM:  ``` Suggest Mapping Template cho partner mới  Suggest Explanation dễ đọc hơn  Summarize daily reconciliation report  ```  ## Không dùng AI cho  ``` Transaction Matching  Money Decision  Settlement Decision  Status Update  ```
- [2026-07-01T11:42:39.809+0700] Lê Hải Thanh: Làm rõ hơn:  - Mapping dictionary - Monitoring & alert: cảnh báo khi thiếu file, fail parse, match rate chưa đạt - Reprocess / rerun: Cần chạy lại theo file_id/batch_id mà không tạo trùng (ghi nhận history) - Merchant outbound/inbound flow: GooPay xuất file cho merchant  và merchant gửi file chênh lệch cho GooPay

### Changelog
- [2026-07-03T13:49:56.915+0700] link: '' -> 'This work item blocks SRE-1183'
- [2026-06-23T09:07:53.525+0700] resolution: '' -> 'Done'
- [2026-06-23T09:07:53.525+0700] status: 'In Progress' -> 'Done'
- [2026-06-23T08:43:23.924+0700] issueparentassociation: '' -> 'GP2-2141'
- [2026-06-23T08:43:19.705+0700] issueparentassociation: 'GP2-1310' -> ''
- [2026-06-23T08:31:38.743+0700] sprint: 'GP2 Sprint 41' -> 'GP2 Sprint 41, GP2 Sprint 42'
- [2026-06-22T11:47:50.156+0700] rank: '' -> 'Ranked higher'
- [2026-06-22T11:47:49.544+0700] status: 'To Do' -> 'In Progress'
- [2026-06-11T10:25:26.436+0700] sprint: '' -> 'GP2 Sprint 41'
- [2026-06-08T13:31:08.722+0700] duedate: '' -> '2026-06-20 00:00:00.0'
- [2026-06-08T13:31:04.419+0700] start date: '' -> '10/Jun/26'
- [2026-06-08T13:02:06.924+0700] link: 'This work item clones GP2-2481' -> ''
- [2026-06-08T13:02:02.615+0700] description: 'Hiện tại: User không thay đổi device nhưng hệ thống vẫn phát sinh các trường hợp' -> '*Hiện tại*: Mỗi đối tác có thể gửi dữ liệu qua kênh khác nhau như SFTP, API hoặc'
- [2026-06-08T13:02:02.091+0700] summary: '[BE] [BE] Research Data Collection cho đối soát đa kênh' -> '[BE] Research Data Collection cho đối soát đa kênh'
- [2026-06-08T12:42:44.772+0700] link: '' -> 'This work item clones GP2-2481'
- [2026-06-08T12:42:43.518+0700] issueparentassociation: '' -> 'GP2-1310'

## GP2-2941 — UC01: Thu thập dữ liệu → Raw Data
- type: story | status: Done | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-10-28T14:36:15.796+0700
- links: -

### Description
Mô tả:
- Thực hiện tạo workflow cho luồng thu thập dữ liệu từ Partner trực tiếp n8n
 - Thực hiện gửi thông báo/alert khi quá trình thực hiện lỗi/ thành công qua telegram
 - Đồng bộ cấu trúc Json n8n về CMS Portal

Description
Hệ thống tự động thu thập dữ liệu giao dịch đối soát từ các nguồn dữ liệu của Partner thông qua Email, sFTP, API hoặc upload thủ công. Dữ liệu sau khi thu thập được lưu trữ vào vùng dữ liệu thô (Raw Data) để phục vụ quá trình mapping, chuẩn hóa và đối soát.

### Acceptance Criteria:

- Hệ thống hỗ trợ thu thập dữ liệu từ các nguồn:

- Email
- sFTP
- API
- Upload thủ công
- Cho phép cấu hình thông tin kết nối và lịch chạy cho từng nguồn dữ liệu.
- Kiểm tra tính hợp lệ của file hoặc dữ liệu đầu vào trước khi lưu trữ.
- Không thu thập trùng dữ liệu theo cơ chế kiểm tra (checksum, file name, transaction batch hoặc cấu hình).
- Lưu dữ liệu vào vùng Raw Data kèm thông tin metadata (nguồn dữ liệu, thời gian nhận, Partner, Service, trạng thái xử lý...).
- Ghi log toàn bộ quá trình thu thập, bao gồm số lượng file, số lượng bản ghi, trạng thái thành công hoặc thất bại.
- Dữ liệu sau khi thu thập thành công sẵn sàng cho bước UC02 – Mapping và chuẩn hóa dữ liệu.

PRD: 
https://goopay.atlassian.net/wiki/x/IYAFGg

### Acceptance Criteria
- Hệ thống hỗ trợ thu thập dữ liệu từ các nguồn:

- Email
- sFTP
- API
- Upload thủ công
- Cho phép cấu hình thông tin kết nối và lịch chạy cho từng nguồn dữ liệu.
- Kiểm tra tính hợp lệ của file hoặc dữ liệu đầu vào trước khi lưu trữ.
- Không thu thập trùng dữ liệu theo cơ chế kiểm tra (checksum, file name, transaction batch hoặc cấu hình).
- Lưu dữ liệu vào vùng Raw Data kèm thông tin metadata (nguồn dữ liệu, thời gian nhận, Partner, Service, trạng thái xử lý...).
- Ghi log toàn bộ quá trình thu thập, bao gồm số lượng file, số lượng bản ghi, trạng thái thành công hoặc thất bại.
- Dữ liệu sau khi thu thập thành công sẵn sàng cho bước UC02 – Mapping và chuẩn hóa dữ liệu.

PRD: 
https://goopay.atlassian.net/wiki/x/IYAFGg

### Changelog
- [2026-10-28T14:36:15.796+0700] fix version: 'v.1.17.0' -> ''
- [2026-10-28T14:36:15.796+0700] fix version: '' -> 'v1.18.0'
- [2026-10-27T17:59:29.904+0700] fix version: 'v.1.16.0' -> ''
- [2026-10-27T17:59:29.904+0700] fix version: '' -> 'v.1.17.0'
- [2026-10-14T09:31:46.026+0700] fix version: 'v.1.15.0' -> ''
- [2026-10-14T09:31:46.026+0700] fix version: '' -> 'v.1.16.0'
- [2026-10-14T09:30:57.556+0700] fix version: 'v1.14.0' -> ''
- [2026-10-14T09:30:57.556+0700] fix version: '' -> 'v.1.15.0'
- [2026-09-16T10:07:42.552+0700] fix version: '' -> 'v1.14.0'
- [2026-08-24T15:12:53.347+0700] resolution: '' -> 'Done'
- [2026-08-24T15:12:53.347+0700] status: 'In Progress' -> 'Done'
- [2026-08-03T14:25:04.209+0700] sprint: 'GP2 Sprint 44' -> ''
- [2026-07-31T13:41:16.886+0700] description: 'Mô tả:\n- Thực hiện tạo workflow cho luồng thu thập dữ liệu từ Partner trực tiếp ' -> '-Mô tả:-\n-- Thực hiện tạo workflow cho luồng thu thập dữ liệu từ Partner trực ti'
- [2026-07-31T13:39:19.792+0700] summary: '[BE] - Collect Data dữ liệu đối soát' -> 'UC01: Thu thập dữ liệu → Raw Data'
- [2026-07-31T13:36:33.584+0700] issuetype: 'Task' -> 'Story'
- [2026-07-31T13:32:20.268+0700] duedate: '2026-07-31 00:00:00.0' -> '2026-08-14 00:00:00.0'
- [2026-07-22T14:10:26.305+0700] rank: '' -> 'Ranked higher'
- [2026-07-22T14:10:25.871+0700] status: 'To Do' -> 'In Progress'
- [2026-07-21T15:08:14.921+0700] duedate: '' -> '2026-07-31 00:00:00.0'
- [2026-07-21T09:35:48.824+0700] description: 'Mô tả:\n- Thực hiện tạo workflow cho luồng thu thập dữ liệu từ Partner trực tiếp ' -> 'Mô tả:\n- Thực hiện tạo workflow cho luồng thu thập dữ liệu từ Partner trực tiếp '
- [2026-07-21T08:58:16.511+0700] assignee: 'Lâm Văn Cảnh' -> 'Hỷ Quốc Mạnh'
- [2026-07-20T16:58:40.754+0700] assignee: '' -> 'Lâm Văn Cảnh'
- [2026-07-20T13:28:29.422+0700] description: 'Thực hiện tạo workflow cho luồng thu thập dữ liệu từ Partner:' -> 'Mô tả:\n- Thực hiện tạo workflow cho luồng thu thập dữ liệu từ Partner trực tiếp '
- [2026-07-20T13:24:32.776+0700] description: '' -> 'Thực hiện tạo workflow cho luồng thu thập dữ liệu từ Partner:'
- [2026-07-20T13:23:37.086+0700] issueparentassociation: '' -> 'GP2-2141'

## GP2-3042 — [UC25] Import dữ liệu External vào Reconciliation DB
- type: story | status: In Progress | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-10-27T17:59:44.544+0700
- links: -

### Description
### Description
Hệ thống import dữ liệu đối soát đã được chuẩn hóa từ nguồn External vào bảng External trong Reconciliation Database để phục vụ quá trình Reconciliation.

### Acceptance Criteria

- Hệ thống đọc dữ liệu từ file đã chuẩn hóa.
- Validate:

- Dữ liệu đã tồn tại.
- Đúng format.
- Mapping toàn bộ dữ liệu sang bảng External.
- Không import trùng dữ liệu.
- Ghi Log chi tiết số lượng:

- Tổng record
- Thành công
- Thất bại
- Khi import lỗi phải rollback transaction hoặc đánh dấu record lỗi.
- Sau khi import hoàn thành, dữ liệu sẵn sàng cho bước Matching đối soát.
PRD: https://goopay.atlassian.net/wiki/spaces/PT/pages/446300163/Mapping+Chu+n+h+a+T+o+file+i+so+t#UC03-Tạo-file-dữ-liệu-trung-gian

### Acceptance Criteria
- Hệ thống đọc dữ liệu từ file đã chuẩn hóa.
- Validate:

- Dữ liệu đã tồn tại.
- Đúng format.
- Mapping toàn bộ dữ liệu sang bảng External.
- Không import trùng dữ liệu.
- Ghi Log chi tiết số lượng:

- Tổng record
- Thành công
- Thất bại
- Khi import lỗi phải rollback transaction hoặc đánh dấu record lỗi.
- Sau khi import hoàn thành, dữ liệu sẵn sàng cho bước Matching đối soát.
PRD: https://goopay.atlassian.net/wiki/spaces/PT/pages/446300163/Mapping+Chu+n+h+a+T+o+file+i+so+t#UC03-Tạo-file-dữ-liệu-trung-gian

### Comments
- [2026-07-31T15:58:58.738+0700] Lâm Văn Cảnh: @Hỷ Quốc Mạnh

### Changelog
- [2026-10-27T17:59:44.544+0700] fix version: 'v.1.16.0' -> ''
- [2026-10-14T09:31:57.442+0700] fix version: 'v1.14.0' -> ''
- [2026-10-14T09:31:57.442+0700] fix version: '' -> 'v.1.16.0'
- [2026-09-16T10:07:30.054+0700] fix version: '' -> 'v1.14.0'
- [2026-08-18T09:19:39.032+0700] sprint: 'GP2 Sprint 45, GP2 Sprint 46' -> ''
- [2026-08-18T08:49:03.325+0700] sprint: 'GP2 Sprint 45' -> 'GP2 Sprint 45, GP2 Sprint 46'
- [2026-08-17T14:46:46.629+0700] status: 'To Do' -> 'In Progress'
- [2026-08-14T16:29:21.408+0700] story points: '6' -> '9'
- [2026-08-14T16:29:19.216+0700] story points: '' -> '6'
- [2026-08-03T17:28:49.472+0700] description: 'h3. Description\n\nHệ thống import dữ liệu đối soát đã được chuẩn hóa từ nguồn *Ex' -> 'h3. Description\n\nHệ thống import dữ liệu đối soát đã được chuẩn hóa từ nguồn *Ex'
- [2026-08-03T17:25:35.817+0700] assignee: 'Hỷ Quốc Mạnh' -> 'Lâm Văn Cảnh'
- [2026-08-03T08:42:35.890+0700] assignee: 'Lâm Văn Cảnh' -> 'Hỷ Quốc Mạnh'
- [2026-07-31T14:59:42.751+0700] assignee: '' -> 'Lâm Văn Cảnh'
- [2026-07-31T10:38:55.515+0700] description: 'Thiết kế và triển khai các bảng dữ liệu nhằm phục vụ đối soát (Reconciliation) d' -> 'h3. Description\n\nHệ thống import dữ liệu đối soát đã được chuẩn hóa từ nguồn *Ex'
- [2026-07-31T10:27:06.998+0700] summary: '[UC25] ' -> '[UC25] Import dữ liệu External vào Reconciliation DB'
- [2026-07-31T10:27:00.304+0700] summary: '[DB] - Collect DB Reconciliation' -> '[UC25] '
- [2026-07-30T17:17:48.456+0700] issuetype: 'Task' -> 'Story'
- [2026-07-30T13:20:51.273+0700] issueparentassociation: '' -> 'GP2-2141'

## GP2-3081 — Đồng bộ dữ liệu Internal vào Reconciliation DB
- type: task | status: Done | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-08-14T16:45:26.787+0700
- links: -

### Description
### Description
Hệ thống đồng bộ dữ liệu giao dịch từ hệ thống nội bộ (Goopay Data Center) vào bảng Internal trong Reconciliation Database theo kỳ đối soát để làm nguồn dữ liệu đối chiếu.

### Acceptance Criteria

- Hệ thống lấy dữ liệu theo:

- Reconciliation Period
- Partner
- Service
- Đồng bộ đầy đủ các giao dịch
- Mapping dữ liệu vào bảng Internal.
- Không tạo dữ liệu trùng nếu Job chạy lại.
- Có thể đồng bộ Incremental hoặc Full theo cấu hình.
- Ghi Log:

- Tổng record
- Thành công
- Thất bại
- Nếu lỗi kết nối hoặc lỗi dữ liệu, hệ thống ghi Error Log và cho phép Retry.
- Sau khi đồng bộ hoàn tất, dữ liệu sẵn sàng cho bước Matching.
PRD: https://goopay.atlassian.net/wiki/spaces/PT/pages/455016551/Matching+Reconciliation

### Acceptance Criteria
- Hệ thống lấy dữ liệu theo:

- Reconciliation Period
- Partner
- Service
- Đồng bộ đầy đủ các giao dịch
- Mapping dữ liệu vào bảng Internal.
- Không tạo dữ liệu trùng nếu Job chạy lại.
- Có thể đồng bộ Incremental hoặc Full theo cấu hình.
- Ghi Log:

- Tổng record
- Thành công
- Thất bại
- Nếu lỗi kết nối hoặc lỗi dữ liệu, hệ thống ghi Error Log và cho phép Retry.
- Sau khi đồng bộ hoàn tất, dữ liệu sẵn sàng cho bước Matching.
PRD: https://goopay.atlassian.net/wiki/spaces/PT/pages/455016551/Matching+Reconciliation

### Comments
- [2026-07-31T15:52:04.496+0700] Lâm Văn Cảnh: @Hỷ Quốc Mạnh

### Changelog
- [2026-08-14T16:45:26.787+0700] resolution: 'Done' -> "Won't Do"
- [2026-08-14T16:45:21.746+0700] resolution: '' -> 'Done'
- [2026-08-14T16:45:21.746+0700] status: 'To Do' -> 'Done'
- [2026-08-14T16:41:16.239+0700] issuetype: 'Story' -> 'Task'
- [2026-08-14T14:30:50.306+0700] remoteworkitemlink: '' -> 'This work item links to "Wiki Page (System Confluence)"'
- [2026-08-14T14:30:50.139+0700] description: 'h3. Description\n\nHệ thống đồng bộ dữ liệu giao dịch từ hệ thống nội bộ (Goopay D' -> 'h3. Description\n\nHệ thống đồng bộ dữ liệu giao dịch từ hệ thống nội bộ (Goopay D'
- [2026-08-14T08:44:59.268+0700] summary: '[UC26] Đồng bộ dữ liệu Internal vào Reconciliation DB' -> 'Đồng bộ dữ liệu Internal vào Reconciliation DB'
- [2026-08-03T17:27:30.091+0700] assignee: 'Hỷ Quốc Mạnh' -> 'Lâm Văn Cảnh'
- [2026-08-03T17:27:24.574+0700] sprint: 'GP2 Sprint 45' -> ''
- [2026-08-03T13:32:57.072+0700] link: '' -> 'This work item blocks SRE-1360'
- [2026-08-03T08:47:41.303+0700] assignee: 'Lâm Văn Cảnh' -> 'Hỷ Quốc Mạnh'
- [2026-07-31T15:00:22.243+0700] assignee: '' -> 'Lâm Văn Cảnh'
- [2026-07-31T10:40:08.371+0700] description: 'h3. Description\n\nHệ thống import dữ liệu đối soát đã được chuẩn hóa từ nguồn *Ex' -> 'h3. Description\n\nHệ thống đồng bộ dữ liệu giao dịch từ hệ thống nội bộ (Goopay D'
- [2026-07-31T10:38:33.115+0700] description: '' -> 'h3. Description\n\nHệ thống import dữ liệu đối soát đã được chuẩn hóa từ nguồn *Ex'
- [2026-07-31T10:29:35.095+0700] issuetype: 'Task' -> 'Story'
- [2026-07-31T10:27:26.001+0700] issueparentassociation: '' -> 'GP2-2141'

## GP2-3082 — [UC03] Tạo file dữ liệu đối soát chuẩn hoá và lưu dữ liệu vào DB
- type: story | status: Done | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-11-11T14:25:00.301+0700
- links: -

### Description
### Description
Hệ thống tự động tạo file dữ liệu đối soát từ dữ liệu đã được chuẩn hóa theo định dạng và quy tắc đặt tên của từng Partner. File được lưu vào thư mục sFTP hoặc Storage theo cấu hình để phục vụ trao đổi dữ liệu và quá trình đối soát.

### Acceptance Criteria

- Hệ thống tạo file đối soát từ dữ liệu đã được chuẩn hóa.
- Hỗ trợ định dạng file theo cấu hình (CSV, TXT, Excel). Các file khác alert/ noti qua kênh thông báo và trả về lỗi định dạng.
- Đặt tên file theo quy tắc của từng Partner và kỳ đối soát.
- Lưu file vào thư mục sFTP hoặc Storage theo cấu hình.
- Kiểm tra file được tạo thành công trước khi kết thúc Job.
- Ghi nhận trạng thái tạo file:

- Success
- Failed
- Ghi log thông tin:

- Tên file
- Thời gian tạo
- Tổng số bản ghi
- Kích thước file
File được sử dụng làm đầu vào cho các bước Import hoặc gửi đến đối tác.

Template Merchant (Dibee,FutaExpress…): Merchant_Template Reconciliation.xlsx 
Template Bank: https://docs.google.com/spreadsheets/d/1DXg9LyoCPuw1NJCX_nKvkVmZxUYH36UT/edit?usp=sharing&ouid=114855504607065786989&rtpof=true&sd=true 
PRD: https://goopay.atlassian.net/wiki/spaces/PT/pages/446300163/Mapping+Chu+n+h+a+T+o+file+i+so+t#UC03-T%E1%BA%A1o-file-d%E1%BB%AF-li%E1%BB%87u-trung-gian

### Acceptance Criteria
- Hệ thống tạo file đối soát từ dữ liệu đã được chuẩn hóa.
- Hỗ trợ định dạng file theo cấu hình (CSV, TXT, Excel). Các file khác alert/ noti qua kênh thông báo và trả về lỗi định dạng.
- Đặt tên file theo quy tắc của từng Partner và kỳ đối soát.
- Lưu file vào thư mục sFTP hoặc Storage theo cấu hình.
- Kiểm tra file được tạo thành công trước khi kết thúc Job.
- Ghi nhận trạng thái tạo file:

- Success
- Failed
- Ghi log thông tin:

- Tên file
- Thời gian tạo
- Tổng số bản ghi
- Kích thước file
File được sử dụng làm đầu vào cho các bước Import hoặc gửi đến đối tác.

Template Merchant (Dibee,FutaExpress…): Merchant_Template Reconciliation.xlsx 
Template Bank: https://docs.google.com/spreadsheets/d/1DXg9LyoCPuw1NJCX_nKvkVmZxUYH36UT/edit?usp=sharing&ouid=114855504607065786989&rtpof=true&sd=true 
PRD: https://goopay.atlassian.net/wiki/spaces/PT/pages/446300163/Mapping+Chu+n+h+a+T+o+file+i+so+t#UC03-T%E1%BA%A1o-file-d%E1%BB%AF-li%E1%BB%87u-trung-gian

### Comments
- [2026-07-31T15:51:38.584+0700] Lâm Văn Cảnh: @Hỷ Quốc Mạnh

### Changelog
- [2026-11-11T14:25:00.301+0700] resolution: '' -> 'Done'
- [2026-11-11T14:25:00.301+0700] status: 'In Progress' -> 'Done'
- [2026-10-28T14:36:31.778+0700] fix version: 'v.1.17.0' -> ''
- [2026-10-28T14:36:31.778+0700] fix version: '' -> 'v1.18.0'
- [2026-10-27T17:59:40.051+0700] fix version: 'v.1.16.0' -> ''
- [2026-10-27T17:59:40.051+0700] fix version: '' -> 'v.1.17.0'
- [2026-10-14T09:32:07.916+0700] fix version: 'v1.14.0' -> ''
- [2026-10-14T09:32:07.916+0700] fix version: '' -> 'v.1.16.0'
- [2026-09-16T10:07:23.970+0700] fix version: '' -> 'v1.14.0'
- [2026-08-18T09:19:31.866+0700] sprint: 'GP2 Sprint 45, GP2 Sprint 46' -> ''
- [2026-08-18T08:49:02.988+0700] sprint: 'GP2 Sprint 45' -> 'GP2 Sprint 45, GP2 Sprint 46'
- [2026-08-17T14:46:59.444+0700] status: 'To Do' -> 'In Progress'
- [2026-08-14T16:28:52.988+0700] story points: '3' -> '6'
- [2026-08-14T16:28:50.764+0700] story points: '' -> '3'
- [2026-08-04T11:18:10.962+0700] description: 'h3. Description\n\nHệ thống tự động tạo file dữ liệu đối soát từ dữ liệu đã được c' -> 'h3. Description\n\nHệ thống tự động tạo file dữ liệu đối soát từ dữ liệu đã được c'
- [2026-08-03T17:24:06.096+0700] assignee: 'Hỷ Quốc Mạnh' -> 'Lâm Văn Cảnh'
- [2026-08-03T11:17:24.274+0700] description: 'h3. Description\n\nHệ thống tự động tạo file dữ liệu đối soát từ dữ liệu đã được c' -> 'h3. Description\n\nHệ thống tự động tạo file dữ liệu đối soát từ dữ liệu đã được c'
- [2026-08-03T08:47:51.828+0700] assignee: 'Lâm Văn Cảnh' -> 'Hỷ Quốc Mạnh'
- [2026-07-31T15:55:37.978+0700] description: 'h3. Description\n\nHệ thống tự động tạo file dữ liệu đối soát từ dữ liệu đã được c' -> 'h3. Description\n\nHệ thống tự động tạo file dữ liệu đối soát từ dữ liệu đã được c'
- [2026-07-31T14:59:37.343+0700] assignee: '' -> 'Lâm Văn Cảnh'
- [2026-07-31T10:45:53.831+0700] description: '' -> 'h3. Description\n\nHệ thống tự động tạo file dữ liệu đối soát từ dữ liệu đã được c'
- [2026-07-31T10:30:17.168+0700] rank: '' -> 'Ranked higher'
- [2026-07-31T10:30:13.355+0700] summary: '[UC03] Tạo file dữ liệu đối soát chuẩn hoá' -> '[UC03] Tạo file dữ liệu đối soát chuẩn hoá và lưu dữ liệu vào DB'
- [2026-07-31T10:29:00.314+0700] issueparentassociation: '' -> 'GP2-2141'

## GP2-3083 — [UC02] Mapping và chuẩn hóa dữ liệu
- type: story | status: Done | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-11-20T09:13:33.760+0700
- links: -

### Description
### Description
Hệ thống thực hiện mapping và chuẩn hóa dữ liệu đối soát từ nhiều nguồn sang schema chuẩn của hệ thống theo cấu hình Mapping Rule. Dữ liệu được chuẩn hóa về đúng định dạng nhằm đảm bảo tính nhất quán trước khi tạo file đối soát và thực hiện các bước xử lý tiếp theo.

### Acceptance Criteria

- Hệ thống hỗ trợ mapping dữ liệu từ nhiều nguồn theo cấu hình Mapping Rule.
- Chuẩn hóa các trường dữ liệu theo schema chuẩn của hệ thống, bao gồm:

- Date/Time
- Amount
- Currency
- Transaction ID
- Reference ID
- Transaction Status
- …
- Validate các trường dữ liệu bắt buộc trước khi chuẩn hóa.
- Các bản ghi không hợp lệ được ghi nhận lỗi và không ảnh hưởng đến các bản ghi hợp lệ.
- Hệ thống ghi log kết quả chuẩn hóa (tổng số record, thành công, thất bại).
- Dữ liệu sau khi chuẩn hóa được sử dụng cho bước tạo file đối soát.

PRD: https://goopay.atlassian.net/wiki/x/AwCaGg

### Acceptance Criteria
- Hệ thống hỗ trợ mapping dữ liệu từ nhiều nguồn theo cấu hình Mapping Rule.
- Chuẩn hóa các trường dữ liệu theo schema chuẩn của hệ thống, bao gồm:

- Date/Time
- Amount
- Currency
- Transaction ID
- Reference ID
- Transaction Status
- …
- Validate các trường dữ liệu bắt buộc trước khi chuẩn hóa.
- Các bản ghi không hợp lệ được ghi nhận lỗi và không ảnh hưởng đến các bản ghi hợp lệ.
- Hệ thống ghi log kết quả chuẩn hóa (tổng số record, thành công, thất bại).
- Dữ liệu sau khi chuẩn hóa được sử dụng cho bước tạo file đối soát.

PRD: https://goopay.atlassian.net/wiki/x/AwCaGg

### Comments
- [2026-07-31T15:51:18.463+0700] Lâm Văn Cảnh: @Hỷ Quốc Mạnh

### Changelog
- [2026-11-20T09:13:33.760+0700] description: 'h3. Description\n\nHệ thống thực hiện mapping và chuẩn hóa dữ liệu đối soát từ nhi' -> 'h3. Description\n\nHệ thống thực hiện mapping và chuẩn hóa dữ liệu đối soát từ nhi'
- [2026-11-11T14:24:57.473+0700] resolution: '' -> 'Done'
- [2026-11-11T14:24:57.473+0700] status: 'In Progress' -> 'Done'
- [2026-10-28T14:36:41.001+0700] fix version: 'v.1.17.0' -> ''
- [2026-10-28T14:36:41.001+0700] fix version: '' -> 'v1.18.0'
- [2026-10-27T17:59:35.739+0700] fix version: 'v.1.16.0' -> ''
- [2026-10-27T17:59:35.739+0700] fix version: '' -> 'v.1.17.0'
- [2026-10-14T09:32:48.731+0700] fix version: 'v1.14.0' -> ''
- [2026-10-14T09:32:48.731+0700] fix version: '' -> 'v.1.16.0'
- [2026-09-16T10:07:17.723+0700] fix version: '' -> 'v1.14.0'
- [2026-08-18T09:19:31.359+0700] sprint: 'GP2 Sprint 45, GP2 Sprint 46' -> ''
- [2026-08-18T08:49:02.638+0700] sprint: 'GP2 Sprint 45' -> 'GP2 Sprint 45, GP2 Sprint 46'
- [2026-08-17T14:47:02.933+0700] status: 'To Do' -> 'In Progress'
- [2026-08-04T11:49:42.459+0700] story points: '33' -> '32'
- [2026-08-04T11:49:38.885+0700] story points: '' -> '33'
- [2026-08-03T17:16:45.869+0700] assignee: 'Hỷ Quốc Mạnh' -> 'Lâm Văn Cảnh'
- [2026-08-03T08:44:21.575+0700] assignee: 'Lâm Văn Cảnh' -> 'Hỷ Quốc Mạnh'
- [2026-07-31T15:02:11.549+0700] description: 'h3. Description\n\nHệ thống thực hiện mapping và chuẩn hóa dữ liệu đối soát từ nhi' -> 'h3. Description\n\nHệ thống thực hiện mapping và chuẩn hóa dữ liệu đối soát từ nhi'
- [2026-07-31T14:59:33.398+0700] assignee: '' -> 'Lâm Văn Cảnh'
- [2026-07-31T10:43:32.414+0700] description: '' -> 'h3. Description\n\nHệ thống thực hiện mapping và chuẩn hóa dữ liệu đối soát từ nhi'
- [2026-07-31T10:30:15.715+0700] rank: '' -> 'Ranked higher'
- [2026-07-31T10:29:27.272+0700] issueparentassociation: '' -> 'GP2-2141'

## GP2-3436 — Đối soát dữ liệu giao dịch nội bộ với dữ liệu đối tác
- type: story | status: Done | priority: High | parent: GP2-2141
- labels: - | components: - | updated: 2026-10-28T14:37:47.737+0700
- links: -

### Description
Mô tả:
Hệ thống tự động lấy dữ liệu giao dịch nội bộ GooPay (từ DB Data Centralize) theo lịch chạy định kỳ có thể cấu hình được (mặc định: hằng ngày), lưu vào vùng dữ liệu Internal trong Reconciliation DB.
Sau khi có đủ dữ liệu 2 bên, hệ thống thực hiện so khớp tự động giữa dữ liệu External (đối tác) và Internal (nội bộ), dựa trên bộ rule cấu hình được (sai số số tiền cho phép, ánh xạ trạng thái, khoảng thời gian chấp nhận lệch) thay vì viết cứng.
Kết quả matching được phân loại rõ 3 nhóm:

- Đã đối soát khớp — đủ cặp, toàn bộ tiêu chí khớp
- Đã đối soát lệch — đủ cặp nhưng có tiêu chí không khớp, kèm chi tiết lệch ở tiêu chí nào
- Thiếu dữ liệu — chỉ có dữ liệu ở một bên (External hoặc Internal)

Triên khai môi trường n8n Testing:
- Cấu hình môi trường
- Triển khai n8n Workflow cấu hình/workflow n8n đã hoàn thiện phía local lên môi trường Testing.

PRD: https://goopay.atlassian.net/wiki/pages/resumedraft.action?draftId=455016551&draftShareId=1a62d3d0-874b-4f0c-9f34-c1c66bbb8a03

### Acceptance Criteria
(trống)

### Comments
- [2026-08-14T09:47:38.522+0700] Lâm Văn Cảnh: @Hỷ Quốc Mạnh @Nguyễn Hữu Hoàng Long
- [2026-08-28T15:59:40.322+0700] dung.nguyen: Nhờ a @Linh Thai check với @Nguyễn Hữu Hoàng Long 2 task in progress cho kịp release nhé a

### Changelog
- [2026-10-28T14:37:47.737+0700] fix version: 'v.1.17.0' -> ''
- [2026-10-28T14:37:47.737+0700] fix version: '' -> 'v1.18.0'
- [2026-10-27T18:00:10.666+0700] fix version: 'v.1.16.0' -> ''
- [2026-10-27T18:00:10.666+0700] fix version: '' -> 'v.1.17.0'
- [2026-10-27T17:08:17.082+0700] resolution: '' -> 'Done'
- [2026-10-27T17:08:17.082+0700] status: 'UAT' -> 'Done'
- [2026-10-14T09:33:12.799+0700] fix version: 'v1.14.0' -> ''
- [2026-10-14T09:33:12.799+0700] fix version: '' -> 'v.1.16.0'
- [2026-09-29T09:39:29.052+0700] status: 'IN REVIEW' -> 'UAT'
- [2026-09-16T10:07:05.367+0700] fix version: '' -> 'v1.14.0'
- [2026-09-03T09:28:10.916+0700] status: 'In Progress' -> 'IN REVIEW'
- [2026-08-25T16:31:13.151+0700] story points: '27' -> '26'
- [2026-08-25T16:30:54.985+0700] story points: '22' -> '27'
- [2026-08-19T11:43:00.847+0700] story points: '16' -> '22'
- [2026-08-18T09:07:12.720+0700] resolution: 'Done' -> ''
- [2026-08-18T09:07:12.720+0700] status: 'To Do' -> 'In Progress'
- [2026-08-17T16:22:04.814+0700] story points: '14' -> '16'
- [2026-08-17T16:21:50.093+0700] story points: '16' -> '14'
- [2026-08-17T16:21:39.959+0700] story points: '21' -> '16'
- [2026-08-17T15:56:15.124+0700] story points: '17' -> '21'
- [2026-08-17T15:56:11.297+0700] story points: '13' -> '17'
- [2026-08-17T15:50:38.838+0700] story points: '9' -> '13'
- [2026-08-17T15:48:59.318+0700] story points: '6' -> '9'
- [2026-08-17T15:39:56.886+0700] story points: '3' -> '6'
- [2026-08-17T09:23:09.458+0700] story points: '' -> '3'
- [2026-08-14T17:16:02.214+0700] resolution: '' -> 'Done'
- [2026-08-14T17:16:02.214+0700] status: 'In Progress' -> 'To Do'
- [2026-08-14T17:15:48.112+0700] resolution: 'Done' -> ''
- [2026-08-14T17:15:48.112+0700] status: 'To Do' -> 'In Progress'
- [2026-08-14T17:15:38.689+0700] resolution: '' -> 'Done'
- [2026-08-14T17:15:38.689+0700] status: 'In Progress' -> 'To Do'
- [2026-08-14T17:15:28.127+0700] status: 'To Do' -> 'In Progress'
- [2026-08-14T16:56:39.663+0700] link: '' -> 'This work item is blocked by SRE-1360'
- [2026-08-14T15:20:46.700+0700] description: '*Mô tả:*\n\nHệ thống tự động lấy dữ liệu giao dịch nội bộ GooPay (từ DB Data Centr' -> '*Mô tả:*\n\nHệ thống tự động lấy dữ liệu giao dịch nội bộ GooPay (từ DB Data Centr'
- [2026-08-14T00:53:24.601+0700] priority: 'Medium' -> 'High'
- [2026-08-13T18:02:16.450+0700] assignee: 'Lê Hải Thanh' -> 'Lâm Văn Cảnh'
- [2026-08-13T18:02:03.991+0700] sprint: '' -> 'GP2 Sprint 46'
- [2026-08-13T17:57:42.419+0700] description: 'Mô tả:Hệ thống thực hiện so sánh tự động giữa dữ liệu External và dữ liệu Intern' -> '*Mô tả:*\n\nHệ thống tự động lấy dữ liệu giao dịch nội bộ GooPay (từ DB Data Centr'
- [2026-08-13T17:54:40.666+0700] summary: 'Thực hiện matching dữ liệu' -> 'Đối soát dữ liệu giao dịch nội bộ với dữ liệu đối tác'
- [2026-08-13T17:49:51.296+0700] assignee: '' -> 'Lê Hải Thanh'
- [2026-08-13T17:47:19.134+0700] issueparentassociation: '' -> 'GP2-2141'

## GP2-3798 — Cập nhật trạng thái đối soát & Tạo danh sách giao dịch sai lệch
- type: story | status: Done | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-10-29T15:36:18.781+0700
- links: -

### Description
Mô tả:
Hệ thống tự động cập nhật trạng thái đối soát (Đã khớp / Sai lệch) ngay sau khi UC05 so khớp xong, và tự động tổng hợp các giao dịch sai lệch thành một danh sách đủ ngữ cảnh (giá trị 2 bên, mức chênh lệch, thời gian tồn đọng), để tôi xử lý ngoại lệ nhanh mà không cần mở từng giao dịch riêng lẻ.

#### 2. Scope
In Scope:

- UC06: Ghi nhận kết quả so khớp từ UC05 vào Reconciliation DB, chuyển trạng thái từ "Chờ đối soát" sang "Đã khớp" hoặc "Sai lệch".
- UC07: Tổng hợp danh sách giao dịch "Sai lệch", bổ sung dữ liệu ngữ cảnh, xuất ra sFTP và/hoặc hiển thị trên màn "Danh sách đối soát" (CMS Portal → Next Phase).
Out of Scope (theo PRD nêu rõ):

- Thao tác xử lý case sai lệch và cách cập nhật kết quả tra soát (thuộc UC08, UC09 — sẽ có tài liệu riêng).
- Module Settlement (trạng thái SETTLED).

#### 3. Business Rules / Logic

- UC06 chỉ được set 2 trong 6 giá trị enum reconcileStatus: MATCHED (khi UC05 trả "Khớp") hoặc DISCREPANCY (khi UC05 trả "Lệch" hoặc "Thiếu 1 bên"). 4 giá trị còn lại (PENDING, PROCESSED, SETTLED) không do UC06 set.
- Khi DISCREPANCY, phải gán đúng 1 trong 7 mã DIFF_* chuẩn cho field reason — không được tự đặt text mô tả tự do.
- Nếu 1 cặp giao dịch có cả bản ghi External và Internal, cả 2 bản ghi phải được cập nhật cùng giá trị reconcileStatus/reason.
- Field note không được thay đổi ở UC06 — chỉ OPS mới được điền ở UC08/UC09.
- Nếu UC05 trả kết quả không xác định được, hệ thống không cập nhật gì — giữ nguyên "Chờ đối soát" để xử lý lại ở lần chạy sau (tránh ghi sai).
- UC07 chỉ lấy các bản ghi có reconcileStatus = "Sai lệch", JOIN theo goopayTransId.
- diffAmount chỉ có giá trị khi reason = DIFF_AMT, tính bằng externalAmount - internalAmount.

#### 4. Acceptance Criteria
UC06:

- UC05 trả kết quả "Khớp" cho 1 giao dịch, when hệ thống xử lý, then reconcileStatus được set = "Đã khớp" và reason để rỗng.
- UC05 trả kết quả "Lệch" hoặc "Thiếu 1 bên", when hệ thống xử lý, then reconcileStatus được set = "Sai lệch" và reason được gán đúng 1 trong 7 mã DIFF_*.
- 1 cặp giao dịch có cả External và Internal, when cập nhật, then cả 2 bản ghi đều nhận cùng giá trị reconcileStatus và reason.
- Ghi vào Reconciliation DB thất bại (mất kết nối/timeout), when hết số lần retry tự động, then batch đó dừng lại và gửi alert.
- UC05 trả kết quả không xác định được, when hệ thống xử lý, then bản ghi giữ nguyên trạng thái "Chờ đối soát", không ghi đè.
- Cập nhật hoàn tất, hệ thống ghi log số lượng bản ghi theo từng giá trị reconcileStatus.

PRD: https://goopay.atlassian.net/wiki/spaces/PT/pages/463863919/i+so+t+-+C+p+nh+t+tr+ng+th+i+T+o+danh+s+ch+giao+d+ch+ch+nh+l+ch

### Acceptance Criteria
(trống)

### Comments
- [2026-08-28T13:50:35.431+0700] Lâm Văn Cảnh: @Hỷ Quốc Mạnh @Nguyễn Hữu Hoàng Long
- [2026-08-28T15:28:07.422+0700] dung.nguyen: @Trọng Trương Minh break thành story nhỏ hơn nhé a  cc @Hỷ Quốc Mạnh , @Nguyễn Hữu Hoàng Long
- [2026-09-03T08:47:54.952+0700] dung.nguyen: Không bao gồm scope QC

### Changelog
- [2026-10-29T15:36:18.781+0700] resolution: '' -> 'Done'
- [2026-10-29T15:36:18.781+0700] status: 'UAT' -> 'Done'
- [2026-10-28T14:36:48.870+0700] fix version: 'v.1.17.0' -> ''
- [2026-10-28T14:36:48.870+0700] fix version: '' -> 'v1.18.0'
- [2026-10-27T18:00:16.483+0700] fix version: 'v.1.16.0' -> ''
- [2026-10-27T18:00:16.483+0700] fix version: '' -> 'v.1.17.0'
- [2026-10-27T15:46:51.113+0700] status: 'IN REVIEW' -> 'UAT'
- [2026-10-14T09:33:32.168+0700] fix version: 'v1.14.0' -> ''
- [2026-10-14T09:33:32.168+0700] fix version: '' -> 'v.1.16.0'
- [2026-09-16T08:55:08.280+0700] sprint: 'GP2 Sprint 47' -> ''
- [2026-09-16T08:52:23.994+0700] fix version: '' -> 'v1.14.0'
- [2026-09-14T15:25:01.528+0700] status: 'In Progress' -> 'IN REVIEW'
- [2026-09-07T08:31:45.662+0700] status: 'To Do' -> 'In Progress'
- [2026-09-04T14:36:15.361+0700] story points: '8' -> '10'
- [2026-09-04T14:36:10.271+0700] story points: '6' -> '8'
- [2026-09-04T14:36:08.800+0700] story points: '4' -> '6'
- [2026-09-04T14:36:07.608+0700] story points: '' -> '4'
- [2026-09-03T13:02:08.439+0700] description: '\n\n*Mô tả:*\nHệ thống tự động cập nhật trạng thái đối soát (Đã khớp / Sai lệch) ng' -> '\n\n*Mô tả:*\nHệ thống tự động cập nhật trạng thái đối soát (Đã khớp / Sai lệch) ng'
- [2026-08-28T09:06:42.573+0700] assignee: 'Product GooPay' -> 'Lâm Văn Cảnh'
- [2026-08-28T09:06:38.714+0700] assignee: 'Nguyễn Ngọc Quỳnh Hương' -> 'Product GooPay'
- [2026-08-28T08:38:10.811+0700] sprint: '' -> 'GP2 Sprint 47'

## GP2-3799 — [CR] - Tái cấu trúc UC01 Workflow theo Đối tác
- type: story | status: Done | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-10-29T15:36:44.693+0700
- links: -

### Description
Mô tả: Cấu hình luồng UC01 được tách riêng theo từng dịch vụ/đối tác, để khi có lỗi phát sinh ở một đối tác thì có thể xử lý/chạy lại đúng phạm vi đối tác đó mà không ảnh hưởng luồng chung.

#### 2. Scope
In Scope (Nội dung bổ sung grooming):

- Cấu trúc lại config UC01 Workflow: tách config riêng theo dịch vụ hoặc theo đối tác.
- Rà soát lại luồng cutoff của từng đối tác để verify thời gian chạy.
- Tách node trigger riêng cho từng đối tác.
Out Of Scope:

- Xử lí ExceptionCase trigger theo từng đối tác.

#### 3. Business Rules / Logic

- Cơ chế cho phép OPS/Dev sửa cấu hình của một đối tác cụ thể mà không phải thao tác trên toàn bộ khối cấu hình chung của tất cả đối tác.
- Cơ chế cho phép retrigger/chạy lại thủ công đúng phạm vi 1 đối tác bị lỗi, không ảnh hưởng các đối tác đang chạy bình thường.

1. Acceptance Criteria
Cutoff của 1 service đã cấu hình (VD BIDV/CHIHO = 09:30), when quá giờ cutoff mà chưa nhận được file, hệ thống gửi alert → OPS liên hệ đối tác bổ sung dữ liệu đối sót và Thực hiện n8n để trigger.

#### 5. Technical Impact

- UC01-MASTER workflow (n8n) — hiện chạy dưới 1 workflow_id duy nhất cho tất cả đối tác.
- Bảng config hệ thống (System Config) trên CMS Portal — nơi lưu UC01_WORKFLOW_CONFIG.
- Script rebuild (scripts/generate-partner-workflows.mjs) — bước bắt buộc sau khi sửa config để áp dụng thay đổi vào n8n; cần xác nhận ai được phép/có khả năng chạy bước này.

### Acceptance Criteria
(trống)

### Comments
- [2026-08-28T13:49:40.538+0700] Lâm Văn Cảnh: @Hỷ Quốc Mạnh @Nguyễn Hữu Hoàng Long  Cc: @Trọng Trương Minh
- [2026-08-28T15:26:20.126+0700] dung.nguyen: Chỉ BE implement @Hỷ Quốc Mạnh
- [2026-08-28T15:27:08.321+0700] dung.nguyen: Chưa có scope QC

### Changelog
- [2026-10-29T15:36:44.693+0700] resolution: '' -> 'Done'
- [2026-10-29T15:36:44.693+0700] status: 'UAT' -> 'Done'
- [2026-10-28T14:38:06.309+0700] fix version: 'v.1.17.0' -> ''
- [2026-10-28T14:38:06.309+0700] fix version: '' -> 'v1.18.0'
- [2026-10-27T18:00:21.782+0700] fix version: 'v.1.16.0' -> ''
- [2026-10-27T18:00:21.782+0700] fix version: '' -> 'v.1.17.0'
- [2026-10-14T09:33:54.746+0700] fix version: 'v1.14.0' -> ''
- [2026-10-14T09:33:54.746+0700] fix version: '' -> 'v.1.16.0'
- [2026-09-29T09:44:05.560+0700] status: 'READY TO RELEASE' -> 'UAT'
- [2026-09-16T10:06:56.214+0700] fix version: '' -> 'v1.14.0'
- [2026-09-16T08:57:15.145+0700] resolution: 'Done' -> ''
- [2026-09-16T08:57:15.145+0700] status: 'Done' -> 'READY TO RELEASE'
- [2026-09-14T15:25:13.925+0700] resolution: '' -> 'Done'
- [2026-09-14T15:25:13.925+0700] status: 'In Progress' -> 'Done'
- [2026-09-07T09:21:12.687+0700] status: 'To Do' -> 'In Progress'
- [2026-08-29T09:23:04.803+0700] story points: '6' -> '7'
- [2026-08-29T09:17:16.539+0700] story points: '2' -> '6'
- [2026-08-29T09:17:12.498+0700] story points: '' -> '2'
- [2026-08-28T11:46:16.128+0700] description: '\n\nMô tả: Vận hành hệ thống đối soát, tôi muốn có cơ chế xử lý case lỗi (exceptio' -> 'Mô tả: Cấu hình luồng UC01 được tách riêng theo từng dịch vụ/đối tác, để khi có '
- [2026-08-28T11:43:14.325+0700] summary: 'Bổ sung cơ chế xử lý Exception Case theo Trigger & Tái cấu trúc UC01 Workflow th' -> '[CR] - Tái cấu trúc UC01 Workflow theo Đối tác'
- [2026-08-28T09:06:35.691+0700] assignee: 'Nguyễn Ngọc Quỳnh Hương' -> 'Lâm Văn Cảnh'
- [2026-08-28T08:38:17.887+0700] sprint: '' -> 'GP2 Sprint 47'

## GP2-3882 — Export dữ liệu đối soát chênh lệch
- type: story | status: Done | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-10-29T15:37:17.763+0700
- links: -

### Description
UC07:

#### I. Scope

1. In Scope:

- UC07: Tổng hợp danh sách giao dịch "Sai lệch", bổ sung dữ liệu ngữ cảnh, xuất ra sFTP và/hoặc hiển thị trên màn "Danh sách đối soát" (CMS Portal → Next Phase).
Mô tả

- Có bản ghi vừa được UC06 set "Sai lệch", when UC07 trigger, then bản ghi đó xuất hiện trong danh sách giao dịch sai lệch với đầy đủ field theo Mục 2.2.2 của PRD.
- Rreason = DIFF_AMT, when hiển thị danh sách, then diffAmount được tính và hiển thị; các reason khác thì diffAmount để trống.
- Danh sách đã tổng hợp, then dữ liệu được xuất qua sFTP và/hoặc đẩy lên màn "Danh sách đối soát" trên CMS Portal (menu Kế Toán có sẵn thực hiện next phase sau khi flow logic đã được hoàn thiện).

#### 2. UI/UX

- Giai đoạn 1 hoàn thiện flow và logic handle trực tiếp qua n8n quá sFTP không thực hiện UI

#### 3. Technical Impact

- Service (n8n): trigger sau UC05, xử lý mapping status/reason, ghi Reconciliation DB, ghi log.
- Reconciliation DB: bảng External và Internal.
- sFTP: xuất file đối soát.
- CMS Portal: màn "Danh sách đối soát" (menu Kế Toán).

#### 4. Data Impact

- UC06 ghi/update field: reconcileStatus, reason, updateAt (field note không đổi).
- UC07 đọc/tổng hợp field: goopayTransId, partnerType/partnerId, transactionType, transactionCreateAt, externalAmount, internalAmount, diffAmount, reason, reasonLabel, assignee.

#### 5. Dependency / Impact

- Phụ thuộc trực tiếp vào output của UC05 (so khớp).
- UC07 trigger ngay sau UC06 hoàn tất cho bản ghi vừa cập nhật.
- UC08 (mở chi tiết từ danh sách) phụ thuộc vào output của UC07 — nằm ngoài scope story này.

#### 6. Definition of Ready
Yêu cầu nghiệp vụ về mapping trạng thái, mã lỗi DIFF_*, và cấu trúc dữ liệu danh sách sai lệch đã đủ rõ để Dev/QA hiểu và ước lượng. Các điểm mở đều non-blocking.
PRD: https://goopay.atlassian.net/wiki/spaces/PT/pages/463863919/i+so+t+-+C+p+nh+t+tr+ng+th+i+T+o+danh+s+ch+giao+d+ch+ch+nh+l+ch

### Acceptance Criteria
(trống)

### Comments
- [2026-08-28T16:08:08.881+0700] Nguyễn Ngọc Quỳnh Hương: break story từ story https://goopay.atlassian.net/browse/GP2-3798   cc: @Hỷ Quốc Mạnh @dung.nguyen
- [2026-09-03T08:48:56.579+0700] dung.nguyen: Chưa có scope QC

### Changelog
- [2026-10-29T15:37:17.763+0700] resolution: '' -> 'Done'
- [2026-10-29T15:37:17.763+0700] status: 'UAT' -> 'Done'
- [2026-10-28T14:37:03.742+0700] fix version: 'v.1.17.0' -> ''
- [2026-10-28T14:37:03.742+0700] fix version: '' -> 'v1.18.0'
- [2026-10-27T18:00:26.596+0700] fix version: 'v.1.16.0' -> ''
- [2026-10-27T18:00:26.596+0700] fix version: '' -> 'v.1.17.0'
- [2026-10-27T15:46:58.253+0700] status: 'IN REVIEW' -> 'UAT'
- [2026-10-14T09:34:07.097+0700] fix version: 'v1.14.0' -> ''
- [2026-10-14T09:34:07.097+0700] fix version: '' -> 'v.1.16.0'
- [2026-09-16T08:55:09.138+0700] sprint: 'GP2 Sprint 47' -> ''
- [2026-09-16T08:52:25.139+0700] fix version: '' -> 'v1.14.0'
- [2026-09-14T15:32:11.832+0700] resolution: 'Done' -> ''
- [2026-09-14T15:32:11.832+0700] status: 'Done' -> 'IN REVIEW'
- [2026-09-14T15:31:52.213+0700] resolution: '' -> 'Done'
- [2026-09-14T15:31:52.213+0700] status: 'In Progress' -> 'Done'
- [2026-09-10T13:53:41.101+0700] status: 'To Do' -> 'In Progress'
- [2026-09-03T13:01:49.155+0700] description: '' -> '*UC07:*\n\nh4. I. Scope\n\n# *In Scope:*\n\n* UC07: Tổng hợp danh sách giao dịch "Sai '
- [2026-08-29T09:22:21.557+0700] story points: '' -> '2'
- [2026-08-28T16:07:51.644+0700] sprint: '' -> 'GP2 Sprint 47'
- [2026-08-28T16:07:10.065+0700] assignee: '' -> 'Lâm Văn Cảnh'
- [2026-08-28T16:07:05.785+0700] reporter: 'Product GooPay' -> 'Trọng Trương Minh'

## GP2-4135 — Tra soát và Cập nhật kết quả xử lý sai lệch đối soát (UC08, UC09)
- type: story | status: Done | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-11-18T14:30:07.710+0700
- links: blocks PROD-266

### Description
User Story
Hệ thống tự lấy về kết quả đối tác đã so sánh và cho tôi tra soát, cập nhật kết quả xử lý ngay trên hệ thống, để rút ngắn toàn bộ quy trình từ phát hiện đến xử lý xong, thay vì phải tra cứu và cập nhật thủ công qua file Excel như hiện tại.
Scope

- In Scope:
Gọi/đọc dữ liệu đối tác đã so sánh (mới bổ sung): đọc file Dibee gửi lại qua SFTP (thư mục Dibee out), lấy trạng thái so sánh và lý do (nếu có) cho từng giao dịch — làm đầu vào cho UC08
UC08 — Tra soát giao dịch sai lệch, cho 2 nhóm đối tác: Ngân hàng (BIDV) và Merchant (Dibee)
UC09 — Cập nhật kết quả tra soát, cho cùng 2 nhóm trên
- Out of Scope: Bước xuất dữ liệu GooPay lên SFTP (thuộc Story 1); công cụ hỗ trợ liên hệ trực tiếp Dibee khi cần làm rõ nguyên nhân
Business Rules / Logic
Gọi dữ liệu đối tác đã so sánh

- Với nhóm Merchant qua kênh SFTP: hệ thống đọc file kết quả Dibee gửi lại (Dibee out), ghi nhận trạng thái giao dịch Merchant và lý do (nếu Fail) cho từng giao dịch vào Reconciliation
- Đây là dữ liệu input cho bước GooPay tự xử lí xác nhận và ghi nhận trạng thái đối soát.
UC08 — Tra soát

- Nhóm Ngân hàng: OPS chủ động gọi lại kiểm tra trạng thái giao dịch qua kết nối hệ thống, không phải chờ chu kỳ kiểm tra định kỳ tiếp theo — retry 3 lần, cách nhau 5 giây (dùng lại chuẩn UC01_WORKFLOW_CONFIG), hết retry thì đánh dấu cần tra thủ công
- Nhóm Merchant: giao dịch đưa vào danh sách sai lệch đã có sẵn kết quả từ bước gọi dữ liệu đối tác ở trên — OPS không cần gọi lại kiểm tra hệ thống như nhóm Ngân hàng, chỉ cần xem lại và xác nhận nguyên nhân
UC09 — Cập nhật kết quả

- Giao dịch chưa xử lý xong trong ngày phát sinh (chưa đạt trạng thái Đã khớp hoặc Đã xử lý) không bắt buộc chốt ngay — áp dụng chung cho cả 2 nhóm, được phép mang sang kỳ đối soát kế tiếp không giới hạn số kỳ, vì hệ thống không có cơ chế nào tự động đóng/hết hạn 1 giao dịch Sai lệch
- Sau khi cập nhật, hệ thống tự động đối soát lại (chạy lại UC05) cho riêng giao dịch đó để xác nhận đã khớp
Acceptance Criteria
Gọi dữ liệu đối tác đã so sánh

- Given Dibee đã đẩy file kết quả lên Dibee out, When hệ thống đọc file đó, Then từng giao dịch được ghi nhận trạng thái giao dịch Merchant và lý do (nếu có) vào Reconciliation
- Given CTT không phản hồi mail trong 8 giờ làm việc, When hết thời hạn, Then hệ thống tự động ghi nhận Đã khớp cho toàn bộ giao dịch trong mail đó
UC08

- Given 1 giao dịch sai lệch thuộc nhóm Ngân hàng, When OPS bấm gọi lại kiểm tra trạng thái, Then hệ thống lấy trạng thái mới nhất từ phía ngân hàng và cập nhật hiển thị
- Given việc gọi lại kiểm tra thất bại liên tiếp hết 3 lần thử, When hệ thống dừng thử lại, Then giao dịch được đánh dấu cần OPS tra cứu thủ công
UC09

- Given OPS đã có kết quả tra soát cho 1 giao dịch, When OPS cập nhật kết quả, Then hệ thống ghi nhận và tự động đối soát lại giao dịch đó
- Given giao dịch chưa xử lý xong trong ngày phát sinh, When hệ thống chuyển sang kỳ đối soát mới, Then giao dịch vẫn giữ nguyên trạng thái Sai lệch và tiếp tục hiển thị cho OPS xử lý, không bị đánh dấu lỗi hay mất khỏi danh sách
- Given đối soát lại sau cập nhật vẫn cho kết quả lệch, When hệ thống phát hiện, Then không tự động lặp lại vô hạn mà cảnh báo để OPS xem xét lại
UI/UX

- Bổ sung cột "Trạng thái giao dịch Merchant" và "Lý do" trên trang Đối soát Merchant lấy trực tiếp từ bước gọi dữ liệu đối tác ở trên — OPS không cần thao tác gì thêm để có dữ liệu này
- Hành động "Gọi lại kiểm tra" (UC08) và "Tạo lệnh xử lý" (UC09) đặt ngay trên danh sách/màn chi tiết giao dịch sai lệch, trong module Đối Soát đã có sẵn trên Portal
Technical Impact
Đọc file SFTP (Dibee out) và tích hợp kênh Mail (Khi mở rộng) cho việc nhận kết quả đối tác. Kết nối tới hệ thống ngân hàng (thí điểm BIDV) để truy vấn trạng thái theo yêu cầu (UC08).
Technical Design: TBD – Dev/Tech to define.
Data Impact

- Ghi trạng thái giao dịch Merchant và lý do vào Reconciliation (bước gọi dữ liệu đối tác)
- Đọc/cập nhật trạng thái giao dịch trong Reconciliation DB (UC08)
- Ghi kết quả xử lý, trigger đối soát lại (UC09) — giao dịch chưa xử lý xong được giữ nguyên qua các kỳ đối soát, không giới hạn
Dependency

- Phụ thuộc Story 1 đã xuất dữ liệu GooPay lên Goopay out (để Dibee có dữ liệu mà so sánh)
- Phụ thuộc UC07 (Danh sách giao dịch sai lệch) đã có dữ liệu đầu vào
- UC09 phụ thuộc UC08 đã có kết quả tra soát

PRD: https://goopay.atlassian.net/wiki/x/LwA_H

### Acceptance Criteria
Gọi dữ liệu đối tác đã so sánh

- Given Dibee đã đẩy file kết quả lên Dibee out, When hệ thống đọc file đó, Then từng giao dịch được ghi nhận trạng thái giao dịch Merchant và lý do (nếu có) vào Reconciliation
- Given CTT không phản hồi mail trong 8 giờ làm việc, When hết thời hạn, Then hệ thống tự động ghi nhận Đã khớp cho toàn bộ giao dịch trong mail đó
UC08

- Given 1 giao dịch sai lệch thuộc nhóm Ngân hàng, When OPS bấm gọi lại kiểm tra trạng thái, Then hệ thống lấy trạng thái mới nhất từ phía ngân hàng và cập nhật hiển thị
- Given việc gọi lại kiểm tra thất bại liên tiếp hết 3 lần thử, When hệ thống dừng thử lại, Then giao dịch được đánh dấu cần OPS tra cứu thủ công
UC09

- Given OPS đã có kết quả tra soát cho 1 giao dịch, When OPS cập nhật kết quả, Then hệ thống ghi nhận và tự động đối soát lại giao dịch đó
- Given giao dịch chưa xử lý xong trong ngày phát sinh, When hệ thống chuyển sang kỳ đối soát mới, Then giao dịch vẫn giữ nguyên trạng thái Sai lệch và tiếp tục hiển thị cho OPS xử lý, không bị đánh dấu lỗi hay mất khỏi danh sách
- Given đối soát lại sau cập nhật vẫn cho kết quả lệch, When hệ thống phát hiện, Then không tự động lặp lại vô hạn mà cảnh báo để OPS xem xét lại
UI/UX

- Bổ sung cột "Trạng thái giao dịch Merchant" và "Lý do" trên trang Đối soát Merchant lấy trực tiếp từ bước gọi dữ liệu đối tác ở trên — OPS không cần thao tác gì thêm để có dữ liệu này
- Hành động "Gọi lại kiểm tra" (UC08) và "Tạo lệnh xử lý" (UC09) đặt ngay trên danh sách/màn chi tiết giao dịch sai lệch, trong module Đối Soát đã có sẵn trên Portal
Technical Impact
Đọc file SFTP (Dibee out) và tích hợp kênh Mail (Khi mở rộng) cho việc nhận kết quả đối tác. Kết nối tới hệ thống ngân hàng (thí điểm BIDV) để truy vấn trạng thái theo yêu cầu (UC08).
Technical Design: TBD – Dev/Tech to define.
Data Impact

- Ghi trạng thái giao dịch Merchant và lý do vào Reconciliation (bước gọi dữ liệu đối tác)
- Đọc/cập nhật trạng thái giao dịch trong Reconciliation DB (UC08)
- Ghi kết quả xử lý, trigger đối soát lại (UC09) — giao dịch chưa xử lý xong được giữ nguyên qua các kỳ đối soát, không giới hạn
Dependency

- Phụ thuộc Story 1 đã xuất dữ liệu GooPay lên Goopay out (để Dibee có dữ liệu mà so sánh)
- Phụ thuộc UC07 (Danh sách giao dịch sai lệch) đã có dữ liệu đầu vào
- UC09 phụ thuộc UC08 đã có kết quả tra soát

PRD: https://goopay.atlassian.net/wiki/x/LwA_H

### Comments
- [2026-09-24T16:49:33.545+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit f554286c of GooPay Services / admin-portal-web on branch develop: #fix https://goopay.atlassian.net/browse/GP2-4135#icft=GP2-4135https://goopay.atlassian.net/browse/GP2-4216#icft=GP2-4216https://goopay.atlassian.net/browse/GP2-4217#icft=GP2-4217[CMS] revert edit action from reconciliation list tab
- [2026-09-25T10:25:01.377+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit e1409e5e of GooPay Services / admin-portal-web on branch develop: #patch https://goopay.atlassian.net/browse/GP2-4135#icft=GP2-4135https://goopay.atlassian.net/browse/GP2-4216#icft=GP2-4216https://goopay.atlassian.net/browse/GP2-4217#icft=GP2-4217[CMS] align reconciliation statuses, payment channel renderStatus, and remove bank merchantStatus per Confluence v1.1
- [2026-09-25T13:25:07.758+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit af3e490f of GooPay Services / admin-portal-web on branch develop: #fix https://goopay.atlassian.net/browse/GP2-4135#icft=GP2-4135https://goopay.atlassian.net/browse/GP2-4216#icft=GP2-4216https://goopay.atlassian.net/browse/GP2-4217#icft=GP2-4217[CMS] change width columns
- [2026-09-25T13:25:54.527+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit 35ec5ca9 of GooPay Services / admin-portal-web on branch cherry-pick-af3e490f: #fix https://goopay.atlassian.net/browse/GP2-4135#icft=GP2-4135https://goopay.atlassian.net/browse/GP2-4216#icft=GP2-4216https://goopay.atlassian.net/browse/GP2-4217#icft=GP2-4217[CMS] change width columns (cherry picked from commit af3e490fa1197e1aabca053e3a648620f730636c) Co-authored-by: lam.dao <[MASKED-EMAIL]>
- [2026-09-25T13:25:56.898+0700] GooPay Technical Team: Lam Dao mentioned this issue in merge request !654 of GooPay Services / admin-portal-web on branch cherry-pick-af3e490f: #fix https://goopay.atlassian.net/browse/GP2-4135#icft=GP2-4135https://goopay.atlassian.net/browse/GP2-4216#icft=GP2-4216https://goopay.atlassian.net/browse/GP2-4217#icft=GP2-4217[CMS] change width columns
- [2026-09-25T13:26:38.811+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit 8a518151 of GooPay Services / admin-portal-web on branch testing-1.3.19: #fix https://goopay.atlassian.net/browse/GP2-4135#icft=GP2-4135https://goopay.atlassian.net/browse/GP2-4216#icft=GP2-4216https://goopay.atlassian.net/browse/GP2-4217#icft=GP2-4217[CMS] change width columns
- [2026-09-25T13:50:35.510+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit 2c2096a9 of GooPay Services / admin-portal-web on branch develop: #fix https://goopay.atlassian.net/browse/GP2-4135#icft=GP2-4135https://goopay.atlassian.net/browse/GP2-4216#icft=GP2-4216https://goopay.atlassian.net/browse/GP2-4217#icft=GP2-4217[CMS] display merchant code before partner name in resolution order modal
- [2026-09-25T13:51:06.180+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit cf6f2aa8 of GooPay Services / admin-portal-web on branch testing-1.3.19: #fix https://goopay.atlassian.net/browse/GP2-4135#icft=GP2-4135https://goopay.atlassian.net/browse/GP2-4216#icft=GP2-4216https://goopay.atlassian.net/browse/GP2-4217#icft=GP2-4217[CMS] display merchant code before partner name in resolution order modal
- [2026-10-28T14:00:15.494+0700] GooPay Technical Team: Lam Dao mentioned this issue in merge request !719 of GooPay Services / admin-portal-web on branch feat/GP2-4328-linked-wallet: #patch https://goopay.atlassian.net/browse/GP2-4328#icft=GP2-4328[CMS] Port linked GooPay wallet user list and detail to main
- [2026-11-12T14:02:52.876+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit 6adfd86e of GooPay Services / admin-portal-web: #patch https://goopay.atlassian.net/browse/GP2-4135#icft=GP2-4135https://goopay.atlassian.net/browse/GP2-4261#icft=GP2-4261[CMS] Implement Bank Reconciliation screen with discrepancy and reconciliation list tabs, search filters, bank inquiry action, and resolution order modal
- [2026-11-12T14:02:52.897+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit efe684aa of GooPay Services / admin-portal-web: #patch https://goopay.atlassian.net/browse/GP2-4135#icft=GP2-4135https://goopay.atlassian.net/browse/GP2-4215#icft=GP2-4215[CMS] Implement Merchant Reconciliation screen with discrepancy and reconciliation list tabs, search filters, and resolution order modal
- [2026-11-12T14:02:52.935+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit 9d253e16 of GooPay Services / admin-portal-web: #patch https://goopay.atlassian.net/browse/GP2-4135#icft=GP2-4135https://goopay.atlassian.net/browse/GP2-4216#icft=GP2-4216https://goopay.atlassian.net/browse/GP2-4217#icft=GP2-4217[CMS] update resolution payload for merchant/bank and remove edit action from reconciliation list tab Co-Authored-By: Claude Sonnet 5 <[MASKED-EMAIL]>
- [2026-11-12T14:02:53.026+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit 92bc775f of GooPay Services / admin-portal-web on branch feat/GP2-4135-reconciliation: #fix https://goopay.atlassian.net/browse/GP2-4135#icft=GP2-4135https://goopay.atlassian.net/browse/GP2-4216#icft=GP2-4216https://goopay.atlassian.net/browse/GP2-4217#icft=GP2-4217[CMS] display merchant code before partner name in resolution order modal
- [2026-11-12T14:02:53.102+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit 88e8e089 of GooPay Services / admin-portal-web: #fix https://goopay.atlassian.net/browse/GP2-4135#icft=GP2-4135https://goopay.atlassian.net/browse/GP2-4216#icft=GP2-4216https://goopay.atlassian.net/browse/GP2-4217#icft=GP2-4217[CMS] revert edit action from reconciliation list tab
- [2026-11-12T14:02:53.152+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit 7b688d80 of GooPay Services / admin-portal-web: #patch https://goopay.atlassian.net/browse/GP2-4135#icft=GP2-4135https://goopay.atlassian.net/browse/GP2-4216#icft=GP2-4216https://goopay.atlassian.net/browse/GP2-4217#icft=GP2-4217[CMS] align reconciliation statuses, payment channel renderStatus, and remove bank merchantStatus per Confluence v1.1
- [2026-11-12T14:02:53.160+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit 4e3e2f79 of GooPay Services / admin-portal-web: #patch https://goopay.atlassian.net/browse/GP2-4135#icft=GP2-4135https://goopay.atlassian.net/browse/GP2-4216#icft=GP2-4216https://goopay.atlassian.net/browse/GP2-4217#icft=GP2-4217[CMS] Remove bank inquiry action and refresh check-status from reconciliation screens
- [2026-11-12T14:02:53.389+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit f8bbcf47 of GooPay Services / admin-portal-web: #fix https://goopay.atlassian.net/browse/GP2-4135#icft=GP2-4135https://goopay.atlassian.net/browse/GP2-4216#icft=GP2-4216https://goopay.atlassian.net/browse/GP2-4217#icft=GP2-4217[CMS] change width columns
- [2026-11-12T14:03:09.468+0700] GooPay Technical Team: Lam Dao mentioned this issue in merge request !777 of GooPay Services / admin-portal-web on branch feat/GP2-4135-reconciliation: #patch https://goopay.atlassian.net/browse/GP2-4135#icft=GP2-4135[CMS] Merchant & Bank Reconciliation screens
- [2026-11-12T14:05:33.375+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit 2ac6debd of GooPay Services / admin-portal-web on branch main: #patch https://goopay.atlassian.net/browse/GP2-4135#icft=GP2-4135[CMS] Merchant & Bank Reconciliation screens
- [2026-11-18T14:30:07.248+0700] GooPay Technical Team: Lam Dao mentioned this issue in merge request !816 of GooPay Services / admin-portal-web on branch feat/GP2-3721-approval-email-template: #patch https://goopay.atlassian.net/browse/GP2-3721#icft=GP2-3721https://goopay.atlassian.net/browse/GP2-4384#icft=GP2-4384https://goopay.atlassian.net/browse/GP2-4438#icft=GP2-4438[CMS] Approval process email template configuration

### Changelog
- [2026-11-18T14:30:07.710+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - #patch [GP2-3721][GP2-4384][GP2-4438][C'
- [2026-11-12T14:05:33.818+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #patch [GP2-4135][CMS] Merchant & Bank Reconci'
- [2026-11-12T14:03:09.991+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - #patch [GP2-4135][CMS] Merchant & Bank '
- [2026-11-12T14:02:54.205+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] chang'
- [2026-11-12T14:02:53.894+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] displ'
- [2026-11-12T14:02:53.812+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] Rem'
- [2026-11-12T14:02:53.718+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] ali'
- [2026-11-12T14:02:53.627+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] rever'
- [2026-11-12T14:02:53.479+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #patch [GP2-4135][GP2-4215][CMS] Implement Mer'
- [2026-11-12T14:02:53.430+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] upd'
- [2026-11-12T14:02:53.283+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #patch [GP2-4135][GP2-4261][CMS] Implement Ban'
- [2026-10-29T15:38:26.761+0700] resolution: '' -> 'Done'
- [2026-10-29T15:38:26.761+0700] status: 'UAT' -> 'Done'
- [2026-10-28T14:38:32.956+0700] fix version: 'v.1.17.0' -> ''
- [2026-10-28T14:38:32.956+0700] fix version: '' -> 'v1.18.0'
- [2026-10-28T14:00:16.287+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - #patch [GP2-4328][CMS] Port linked GooP'
- [2026-10-27T18:00:31.430+0700] fix version: 'v.1.16.0' -> ''
- [2026-10-27T18:00:31.430+0700] fix version: '' -> 'v.1.17.0'
- [2026-10-22T15:13:20.952+0700] remoteworkitemlink: 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] displ' -> 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] displ'
- [2026-10-22T15:13:20.879+0700] remoteworkitemlink: 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] chang' -> 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] chang'
- [2026-10-22T15:13:20.429+0700] remoteworkitemlink: 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] ali' -> 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] ali'
- [2026-10-22T15:13:20.347+0700] remoteworkitemlink: 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] rever' -> 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] rever'
- [2026-10-22T15:13:20.015+0700] remoteworkitemlink: 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] upd' -> 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] upd'
- [2026-10-22T15:13:19.769+0700] remoteworkitemlink: 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] Rem' -> 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] Rem'
- [2026-10-22T15:13:19.046+0700] remoteworkitemlink: 'This work item links to "Commit - #patch [GP2-4135][GP2-4261][CMS] Implement Ban' -> 'This work item links to "Commit - #patch [GP2-4135][GP2-4261][CMS] Implement Ban'
- [2026-10-22T15:13:18.022+0700] remoteworkitemlink: 'This work item links to "Commit - #patch [GP2-4135][GP2-4215][CMS] Implement Mer' -> 'This work item links to "Commit - #patch [GP2-4135][GP2-4215][CMS] Implement Mer'
- [2026-10-22T14:23:56.822+0700] remoteworkitemlink: 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] displ' -> 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] displ'
- [2026-10-22T14:23:56.776+0700] remoteworkitemlink: 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] chang' -> 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] chang'
- [2026-10-22T14:23:56.689+0700] remoteworkitemlink: 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] rever' -> 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] rever'
- [2026-10-22T14:23:56.577+0700] remoteworkitemlink: 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] ali' -> 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] ali'
- [2026-10-22T14:23:56.523+0700] remoteworkitemlink: 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] upd' -> 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] upd'
- [2026-10-22T14:23:55.458+0700] remoteworkitemlink: 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] Rem' -> 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] Rem'
- [2026-10-22T14:23:55.394+0700] remoteworkitemlink: 'This work item links to "Commit - #patch [GP2-4135][GP2-4261][CMS] Implement Ban' -> 'This work item links to "Commit - #patch [GP2-4135][GP2-4261][CMS] Implement Ban'
- [2026-10-22T14:23:54.227+0700] remoteworkitemlink: 'This work item links to "Commit - #patch [GP2-4135][GP2-4215][CMS] Implement Mer' -> 'This work item links to "Commit - #patch [GP2-4135][GP2-4215][CMS] Implement Mer'
- [2026-10-22T14:04:44.170+0700] remoteworkitemlink: 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] displ' -> 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] displ'
- [2026-10-22T14:04:44.037+0700] remoteworkitemlink: 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] chang' -> 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] chang'
- [2026-10-22T14:04:43.929+0700] remoteworkitemlink: 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] rever' -> 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] rever'
- [2026-10-22T14:04:43.889+0700] remoteworkitemlink: 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] ali' -> 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] ali'
- [2026-10-22T14:04:43.671+0700] remoteworkitemlink: 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] upd' -> 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] upd'
- [2026-10-22T14:04:42.958+0700] remoteworkitemlink: 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] Rem' -> 'This work item links to "Commit - #patch [GP2-4135][GP2-4216][GP2-4217][CMS] Rem'
- [2026-10-22T14:04:42.444+0700] remoteworkitemlink: 'This work item links to "Commit - #patch [GP2-4135][GP2-4261][CMS] Implement Ban' -> 'This work item links to "Commit - #patch [GP2-4135][GP2-4261][CMS] Implement Ban'
- [2026-10-22T14:04:41.772+0700] remoteworkitemlink: 'This work item links to "Commit - #patch [GP2-4135][GP2-4215][CMS] Implement Mer' -> 'This work item links to "Commit - #patch [GP2-4135][GP2-4215][CMS] Implement Mer'
- [2026-10-22T13:51:54.387+0700] remoteworkitemlink: 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] displ' -> 'This work item links to "Commit - #fix [GP2-4135][GP2-4216][GP2-4217][CMS] displ'

## GP2-4136 — Đối soát Merchant — Xuất dữ liệu GooPay
- type: story | status: Done | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-10-29T15:38:55.471+0700
- links: blocks PROD-266

### Description
User Story 
Là hệ thống đối soát, tôi cần xuất dữ liệu giao dịch của GooPay lên thư mục SFTP dùng chung để Dibee tự đối chiếu, để xác lập GooPay là nguồn dữ liệu gốc trước khi đối tác thực hiện so sánh.
Scope

- In Scope:

- Đóng gói dữ liệu giao dịch GooPay của kỳ đối soát, đẩy lên thư mục Goopay out theo lịch đã cấu hình
- Out of Scope: Bước GooPay tự kiểm tra lại lần 2 để ra kết luận cuối cùng (đã mô tả riêng trong PRD Mục 3.1 — "GooPay xác nhận"), và cách hiển thị trên Portal (đã có ở UC07/UC08/UC09)
Business Rules / Logic

- Việc xuất dữ liệu diễn ra theo đúng lịch đối soát đã cấu hình — đây là bước xác lập GooPay là nguồn dữ liệu gốc
Dữ liệu xuất đi chỉ gồm giao dịch của đúng kỳ đối soát đang chạy, không xuất trùng dữ liệu kỳ trước
Giao dịch đang ở trạng thái Processing không được đưa vào file xuất — chỉ xuất giao dịch đã có trạng thái cuối (Success/Fail), đúng nguyên tắc đã áp dụng chung cho toàn bộ báo cáo đối soát
Acceptance Criteria

- Given đến kỳ đối soát theo lịch đã cấu hình, When hệ thống chạy job xuất dữ liệu, Then toàn bộ giao dịch GooPay đã có trạng thái cuối của kỳ đó được đóng gói và đẩy lên đúng thư mục Goopay out
Given giao dịch đang Processing tại thời điểm xuất, When hệ thống đóng gói file, Then giao dịch đó không được đưa vào file, chờ xuất ở kỳ kế tiếp khi đã có trạng thái cuối
Given job xuất dữ liệu thất bại giữa chừng, When hệ thống phát hiện lỗi, Then không đẩy file dở dang lên SFTP, retry theo cơ chế chung
UI/UX
Không phát sinh màn hình — đây là job chạy nền tự động theo lịch đối soát.
Technical Impact
Kết nối/đọc-ghi lên khu vực lưu trữ dùng chung với Dibee (2 thư mục riêng: xuất đi và nhận về).
Technical Design: TBD – Dev/Tech to define (bao gồm tên thư mục, định dạng file, quy ước đặt tên cụ thể).
Data Impact
Ghi bổ sung vào Reconciliation: trạng thái Dibee báo cáo và lý do thất bại cho từng giao dịch — đây là dữ liệu ĐẦU VÀO cho bước GooPay tự xác nhận, không phải kết quả cuối.
Dependency

- Là bước tiền đề cho phần "GooPay kiểm tra lại lần 2" đã mô tả trong PRD Mục 3.1 (Đối soát Merchant qua kênh SFTP)
- Đầu ra của story này là đầu vào cho cột "Kết quả Merchant báo cáo" ở UC07 (Danh sách giao dịch sai lệch)

PRD: https://goopay.atlassian.net/wiki/spaces/PT/pages/473825327/Tra+so+t+v+C+p+nh+t+k+t+qu+x+l+sai+l+ch#1.-Lu%E1%BB%93ng-%C4%91%E1%BB%91i-so%C3%A1t-v%E1%BB%9Bi-Merchant

### Acceptance Criteria
- Given đến kỳ đối soát theo lịch đã cấu hình, When hệ thống chạy job xuất dữ liệu, Then toàn bộ giao dịch GooPay đã có trạng thái cuối của kỳ đó được đóng gói và đẩy lên đúng thư mục Goopay out
Given giao dịch đang Processing tại thời điểm xuất, When hệ thống đóng gói file, Then giao dịch đó không được đưa vào file, chờ xuất ở kỳ kế tiếp khi đã có trạng thái cuối
Given job xuất dữ liệu thất bại giữa chừng, When hệ thống phát hiện lỗi, Then không đẩy file dở dang lên SFTP, retry theo cơ chế chung
UI/UX
Không phát sinh màn hình — đây là job chạy nền tự động theo lịch đối soát.
Technical Impact
Kết nối/đọc-ghi lên khu vực lưu trữ dùng chung với Dibee (2 thư mục riêng: xuất đi và nhận về).
Technical Design: TBD – Dev/Tech to define (bao gồm tên thư mục, định dạng file, quy ước đặt tên cụ thể).
Data Impact
Ghi bổ sung vào Reconciliation: trạng thái Dibee báo cáo và lý do thất bại cho từng giao dịch — đây là dữ liệu ĐẦU VÀO cho bước GooPay tự xác nhận, không phải kết quả cuối.
Dependency

- Là bước tiền đề cho phần "GooPay kiểm tra lại lần 2" đã mô tả trong PRD Mục 3.1 (Đối soát Merchant qua kênh SFTP)
- Đầu ra của story này là đầu vào cho cột "Kết quả Merchant báo cáo" ở UC07 (Danh sách giao dịch sai lệch)

PRD: https://goopay.atlassian.net/wiki/spaces/PT/pages/473825327/Tra+so+t+v+C+p+nh+t+k+t+qu+x+l+sai+l+ch#1.-Lu%E1%BB%93ng-%C4%91%E1%BB%91i-so%C3%A1t-v%E1%BB%9Bi-Merchant

### Comments
- [2026-09-11T13:38:44.572+0700] Lê Hải Thanh: Bổ sung loại giao dịch, trạng thái giao dịch và điều kiện xuất dữ liệu, điểu kiện loại trừ (nếu có)

### Changelog
- [2026-10-29T15:38:55.471+0700] resolution: '' -> 'Done'
- [2026-10-29T15:38:55.471+0700] status: 'UAT' -> 'Done'
- [2026-10-28T14:37:17.768+0700] fix version: 'v.1.17.0' -> ''
- [2026-10-28T14:37:17.768+0700] fix version: '' -> 'v1.18.0'
- [2026-10-27T18:00:36.356+0700] fix version: 'v.1.16.0' -> ''
- [2026-10-27T18:00:36.356+0700] fix version: '' -> 'v.1.17.0'
- [2026-10-14T09:34:43.039+0700] fix version: 'v1.14.0' -> ''
- [2026-10-14T09:34:43.039+0700] fix version: '' -> 'v.1.16.0'
- [2026-09-29T09:40:51.281+0700] status: 'IN REVIEW' -> 'UAT'
- [2026-09-28T10:15:42.683+0700] status: 'In Progress' -> 'IN REVIEW'
- [2026-09-16T10:06:29.669+0700] fix version: '' -> 'v1.14.0'
- [2026-09-16T09:07:12.594+0700] link: '' -> 'This work item blocks PROD-266'
- [2026-09-15T09:17:48.437+0700] story points: '10' -> '13'
- [2026-09-15T09:17:02.371+0700] story points: '12' -> '10'
- [2026-09-15T09:10:54.336+0700] status: 'To Do' -> 'In Progress'
- [2026-09-15T09:07:58.463+0700] story points: '14' -> '12'
- [2026-09-14T16:45:17.215+0700] remoteworkitemlink: '' -> 'This work item links to "Wiki Page (System Confluence)"'
- [2026-09-14T16:45:17.128+0700] description: '*User Story* \n\nLà hệ thống đối soát, tôi cần xuất dữ liệu giao dịch của GooPay l' -> '*User Story* \n\nLà hệ thống đối soát, tôi cần xuất dữ liệu giao dịch của GooPay l'
- [2026-09-14T16:14:21.080+0700] story points: '6' -> '14'
- [2026-09-14T16:12:40.198+0700] story points: '3' -> '6'
- [2026-09-14T15:59:01.953+0700] story points: '' -> '3'
- [2026-09-14T14:42:09.629+0700] summary: 'Đối soát Merchant— Xuất dữ liệu GooPay & Ghi nhận kết quả so sánh' -> 'Đối soát Merchant — Xuất dữ liệu GooPay'
- [2026-09-14T14:32:27.640+0700] description: '*User Story* \n\nLà *hệ thống đối soát GooPay*, tôi muốn xuất dữ liệu giao dịch củ' -> '*User Story* \n\nLà hệ thống đối soát, tôi cần xuất dữ liệu giao dịch của GooPay l'
- [2026-09-12T08:41:41.219+0700] assignee: 'Lê Hải Thanh' -> 'Lâm Văn Cảnh'
- [2026-09-12T08:41:04.455+0700] sprint: '' -> 'GP2 Sprint 48'
- [2026-09-11T13:36:56.992+0700] description: '*User Story*\nLà hệ thống đối soát, tôi cần xuất dữ liệu giao dịch của GooPay lên' -> '*User Story* \n\nLà *hệ thống đối soát GooPay*, tôi muốn xuất dữ liệu giao dịch củ'
- [2026-09-11T13:13:40.497+0700] assignee: '' -> 'Lê Hải Thanh'

## GP2-4219 — Xử lý đối soát dữ liệu Bank
- type: story | status: UAT | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-11-17T09:49:48.492+0700
- links: blocks PROD-266

### Description
User Story
Để hệ thống có thể thực hiện đối soát dữ liệu Ngân hàng, tôi cần truy xuất và xử lý đúng dữ liệu giao dịch từ Database theo bảng mapping do PO đề xuất, đảm bảo dữ liệu đầu vào cho đối soát chính xác và đầy đủ.
Scope

- In Scope: Rà soát bảng mapping PO để xác định đúng bảng/trường/điều kiện truy vấn; xây dựng truy vấn trích xuất-biến đổi-khớp nối dữ liệu; tối ưu hiệu năng và xử lý dữ liệu thiếu/bất thường
Business Rules / Logic

- Dữ liệu truy xuất theo bảng mapping PO đã đề xuất → Đối với Bank chỉ thực hiện đối soát Giao dịch dựa trên “Số tiền trạng thái” như luồng đối soát đã có
PRD mapping bank: https://goopay.atlassian.net/wiki/spaces/PT/pages/446300163/Mapping+Chu+n+h+a+T+o+file+i+so+t#Field-Maping-Bank%3A
Acceptance Criteria

- Given bảng mapping PO đã cung cấp, When Dev truy vấn dữ liệu theo mapping đó, Then kết quả trả về đúng bảng/trường/điều kiện đã định nghĩa
- Given có bản ghi chứa giá trị null hoặc lệch định dạng, When truy vấn chạy qua bản ghi đó, Then hệ thống xử lý theo quy tắc đã định (không dừng toàn bộ batch vì 1 bản ghi lỗi)
- Given dữ liệu mẫu đã chuẩn bị sẵn, When thực hiện kiểm tra chéo (data verification), Then kết quả khớp với kỳ vọng, không lệch số lượng hay giá trị

### Acceptance Criteria
- Given bảng mapping PO đã cung cấp, When Dev truy vấn dữ liệu theo mapping đó, Then kết quả trả về đúng bảng/trường/điều kiện đã định nghĩa
- Given có bản ghi chứa giá trị null hoặc lệch định dạng, When truy vấn chạy qua bản ghi đó, Then hệ thống xử lý theo quy tắc đã định (không dừng toàn bộ batch vì 1 bản ghi lỗi)
- Given dữ liệu mẫu đã chuẩn bị sẵn, When thực hiện kiểm tra chéo (data verification), Then kết quả khớp với kỳ vọng, không lệch số lượng hay giá trị

### Changelog
- [2026-11-17T09:49:48.492+0700] fix version: '' -> 'v1.20.0'
- [2026-11-17T09:49:48.492+0700] fix version: 'v1.19.0' -> ''
- [2026-11-11T11:41:04.755+0700] fix version: '' -> 'v1.19.0'
- [2026-11-11T11:41:04.755+0700] fix version: 'v1.18.0' -> ''
- [2026-10-28T14:38:43.860+0700] fix version: 'v.1.17.0' -> ''
- [2026-10-28T14:38:43.860+0700] fix version: '' -> 'v1.18.0'
- [2026-10-27T18:00:41.091+0700] fix version: 'v.1.16.0' -> ''
- [2026-10-27T18:00:41.091+0700] fix version: '' -> 'v.1.17.0'
- [2026-10-14T09:49:24.496+0700] fix version: 'v1.14.0' -> ''
- [2026-10-14T09:49:24.496+0700] fix version: '' -> 'v.1.16.0'
- [2026-09-29T09:38:27.261+0700] status: 'IN REVIEW' -> 'UAT'
- [2026-09-28T10:15:58.866+0700] status: 'In Progress' -> 'IN REVIEW'
- [2026-09-20T22:17:41.465+0700] status: 'To Do' -> 'In Progress'
- [2026-09-20T22:17:40.595+0700] story points: '' -> '8'
- [2026-09-16T09:42:55.649+0700] fix version: '' -> 'v1.14.0'
- [2026-09-16T09:07:12.203+0700] link: '' -> 'This work item blocks PROD-266'
- [2026-09-15T12:02:23.316+0700] description: 'Mô tả' -> '*User Story*\nĐể hệ thống có thể thực hiện đối soát dữ liệu Ngân hàng, tôi cần tr'
- [2026-09-15T11:53:34.002+0700] sprint: '' -> 'GP2 Sprint 48'
- [2026-09-15T11:51:37.294+0700] assignee: '' -> 'Lâm Văn Cảnh'
- [2026-09-15T09:32:15.178+0700] issueparentassociation: '' -> 'GP2-2141'

## GP2-4445 — [QC] Verify kết quả xử lý đối soát merchant
- type: task | status: Done | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-10-13T09:11:16.443+0700
- links: -

### Description
Testcase, flow: https://docs.google.com/spreadsheets/d/1bpns8a5kaO9876YOA88W83gdiIcFoJbB/edit?usp=drive_link&ouid=116757219874582380065&rtpof=true&sd=true

### Acceptance Criteria
(trống)

### Changelog
- [2026-10-13T09:11:16.443+0700] resolution: '' -> 'Done'
- [2026-10-13T09:11:16.443+0700] status: 'In Progress' -> 'Done'
- [2026-10-05T16:08:24.432+0700] summary: '[QC] Verify kết quả xử lý đối soát' -> '[QC] Verify kết quả xử lý đối soát merchant'
- [2026-09-30T09:04:29.472+0700] description: '' -> 'Testcase, flow: [https://docs.google.com/spreadsheets/d/1bpns8a5kaO9876YOA88W83g'
- [2026-09-30T09:03:40.414+0700] status: 'To Do' -> 'In Progress'
- [2026-09-28T14:39:56.068+0700] story points: '6' -> '9'
- [2026-09-28T14:37:31.670+0700] story points: '3' -> '6'
- [2026-09-28T14:36:35.111+0700] story points: '9' -> '3'
- [2026-09-28T13:52:25.009+0700] sprint: '' -> 'GP2 Sprint 49'
- [2026-09-28T13:52:19.925+0700] sprint: 'PROD Sprint 49' -> ''
- [2026-09-28T13:52:17.262+0700] sprint: '' -> 'PROD Sprint 49'
- [2026-09-28T13:52:14.178+0700] story points: '' -> '9'
- [2026-09-28T13:33:55.171+0700] assignee: '' -> 'Dương Nhật Đăng Khoa'

## GP2-4532 — Auto Reconciliation: cập nhật theo lô, đối soát Merchant qua Mail, đối soát lại sau điều chỉnh bút toán,
- type: story | status: UAT | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-11-20T10:31:25.620+0700
- links: -

### Description
### 1. User Story / Business Objective
Hệ thống có chức năng cập nhật trạng thái đối soát theo lô, ghi nhận đủ kết quả kênh Mail, và Reload giá trị giao dịch gốc sau khi điều chỉnh bút toán, để mọi giao dịch có trạng thái đối soát cuối có căn cứ trước khi quyết toán.
Vấn đề hiện tại:

- OPS chỉ cập nhật được từng giao dịch, dù một lần chạy đối soát (Run) có thể có nhiều giao dịch.
- Kết quả đối soát qua mail chưa được ghi nhận. Phản hồi báo lệch của merchant chỉ nằm trong hộp mail.
- Sau khi điều chỉnh bút toán giao dịch gốc, màn đối soát vẫn hiển thị giá trị cũ. OPS không biết yêu cầu điều chỉnh đã được duyệt chưa và không có cách lấy lại giá trị mới để cập nhật trạng thái.
Story gồm 3 hạng mục: (1) cập nhật trạng thái theo lô, (2) đối soát Merchant qua kênh Mail, (3) Reload giao dịch Sai lệch.

### 2. Scope
In scope

- Cập nhật theo lô: trên màn Đối soát Merchant và Đối soát ngân hàng, dùng lại modal "Cập nhật lệnh xử lý" hiện có.
- Kênh Mail: cấu hình kênh, gửi mail, theo dõi phản hồi, báo Telegram, tự động xác nhận, màn "Kỳ đối soát qua Mail".
- Reload giao dịch Sai lệch: cột "Trạng thái yêu cầu", nút "Reload lại", màn Chi tiết giao dịch sai lệch.

### 3. Business Rules / Logic
Cập nhật theo lô

- OPS lọc danh sách, rồi chọn tất cả theo bộ lọc hoặc chọn từng giao dịch. Run ID chỉ là một bộ lọc, không phải đơn vị cập nhật.
- Chỉ cho "chọn tất cả theo bộ lọc" khi đã có bộ lọc tối thiểu: Run ID, hoặc Đối tác kèm khoảng thời gian (đề xuất, chờ xác nhận). Đổi bộ lọc thì bỏ toàn bộ lựa chọn trước đó.
- Modal hiển thị "Dự kiến cập nhật N giao dịch, bỏ qua M giao dịch kèm lý do".
- Mỗi giao dịch lưu trạng thái trước, trạng thái sau, Ghi chú, người cập nhật và thời điểm. Dùng quyền cập nhật kết quả đối soát hiện có.
Kênh Mail

- Merchant kênh Mail phải có Email nhận (To) và Mẫu file (template Merchant-out). Email CC là Optional.
- Sau khi nạp dữ liệu, hệ thống gửi mail đối soát. Có reply trong chuỗi mail thì báo Telegram cho OPS xác minh và cập nhật thủ công. Hệ thống không đọc nội dung mail.
- Quá thời gian chờ (cấu hình ở Scheduler Job) mà không có reply thì job chuyển các giao dịch còn Chờ đối soát của kỳ sang Đã khớp, người cập nhật là Hệ thống. Kỳ có reply trước hạn thì job không tự xác nhận.
- Merchant reply trễ sau khi đã tự động xác nhận thì báo Telegram.. Đã quyết toán thì chặn update trạng thái và, xử lý ngoài luồng.
- Kỳ mail có các trạng thái:

- Gửi lỗi: chưa tính giờ chờ, OPS gửi lại.
- Chờ phản hồi.
- Đã phản hồi.
- Tự động xác nhận.
- Phản hồi trễ.
- Đã đóng: chỉ đóng được khi không còn giao dịch Chờ đối soát.
Reload giao dịch Sai lệch

- Bổ sung cột "Trạng thái yêu cầu" của yêu cầu điều chỉnh giao dịch gốc, tạo ở Kế Toán, Quản lý yêu cầu phê duyệt, liên kết theo Mã GooPay. Không có yêu cầu thì hiển thị "-". Có nhiều yêu cầu thì lấy yêu cầu gần nhất.
- Nút "Reload lại" nằm trên từng giao dịch và ở màn chi tiết. Nút chỉ dùng được khi yêu cầu điều chỉnh ở trạng thái Đã hiệu lực/ Đã duyệt.
- Khi OPS bấm Reload, hệ thống lấy lại giá trị giao dịch gốc GooPay sau điều chỉnh và hiển thị trên màn đối soát. Hệ thống không tự so khớp lại mà hiển thị Popup để OPS chọn luồng cập nhật auto hoặc update bằng thao tác Manual
- Giao dịch đã quyết toán không được Reload.

### 4. Acceptance Criteria
Cập nhật theo lô

- Given danh sách đã lọc và đã chọn giao dịch / When OPS bấm Cập nhật lệnh xử lý / Then modal hiển thị đúng số giao dịch dự kiến cập nhật và số bị bỏ qua.
- Given chưa có bộ lọc tối thiểu / When OPS chọn tất cả theo bộ lọc / Then chỉ chọn được trang hiện tại và có thông báo yêu cầu lọc thêm.
- Given tập chọn có giao dịch đã quyết toán hoặc của đối tác cần hồ sơ khiếu nại / When OPS bấm Xác nhận & Gửi
- Given không còn giao dịch hợp lệ / When OPS xác nhận / Then bị chặn và dữ liệu không đổi.
- Given một phần giao dịch cập nhật lỗi / When hệ thống xử lý / Then phần thành công được giữ và trả danh sách lỗi để OPS xử lý tiếp.
- Given OPS không có quyền cập nhật kết quả đối soát / When mở màn / Then không thấy checkbox và nút Cập nhật lệnh xử lý.
Kênh Mail

- Given merchant thiếu Email nhận hoặc Mẫu file / When đến lịch gửi / Then kỳ ở Gửi lỗi, giao dịch giữ Chờ đối soát và báo Telegram.
- Given kỳ Chờ phản hồi và có reply trước hạn / When đến hạn chờ / Then kỳ ở Đã phản hồi, job không tự xác nhận và OPS nhận Telegram.
- Given kỳ Chờ phản hồi đã quá hạn và không có reply / When job tự động xác nhận chạy / Then giao dịch Chờ đối soát của kỳ chuyển Đã khớp (người cập nhật: Hệ thống), kỳ ở Tự động xác nhận và có tin Telegram tổng kết.
- Given kỳ đã Tự động xác nhận / When merchant reply trễ / Then kỳ ở Phản hồi trễ và báo Telegram. OPS chuyển được giao dịch chưa quyết toán về Sai lệch. Giao dịch đã quyết toán bị chặn.
- Given kỳ còn giao dịch Chờ đối soát / When OPS bấm Đóng kỳ / Then bị chặn.
- Given kỳ Gửi lỗi / When OPS bấm Gửi lại thành công / Then kỳ sang Chờ phản hồi và giờ chờ tính từ lần gửi thành công.
Reload giao dịch Sai lệch

- Given giao dịch Sai lệch có yêu cầu điều chỉnh Đã hiệu lực / When xem tab Giao dịch sai lệch / Then cột Trạng thái yêu cầu hiển thị Đã hiệu lực và nút Reload lại dùng được.
- Given giao dịch chưa có yêu cầu hoặc yêu cầu chưa Đã hiệu lực / When OPS mở danh sách hoặc chi tiết / Then nút Reload lại bị ẩn hoặc khóa kèm lý do, và hiển thị Trạng thái yêu cầu hiện tại.
- Given yêu cầu Đã hiệu lực / When OPS bấm Reload lại / Then màn đối soát hiển thị giá trị giao dịch gốc GooPay mới sau điều chỉnh, và trạng thái giao dịch không tự đổi.
- Given đã Reload / When OPS mở Cập nhật lệnh xử lý / Then OPS cập nhật được trạng thái giao dịch như bình thường.
- Given giao dịch đã quyết toán / When OPS mở danh sách hoặc chi tiết / Then không Reload được.
- Given OPS đã Reload / When xem chi tiết / Then thấy lịch sử Reload gồm thời điểm, người thực hiện và mã yêu cầu.

### 5. UI/UX
Bám giao diện CMS Portal hiện hữu. Thành phần mới viền nét đứt xanh trong Wireframes.

- Đối soát Merchant (tương tự Đối soát ngân hàng):

- thêm checkbox đầu bảng và ô chọn tất cả (hai phạm vi: trang hiện tại, tất cả theo bộ lọc);
- thêm thanh chọn có nút Cập nhật lệnh xử lý;
- thêm Run ID vào bộ lọc và cột;
- thêm cột Trạng thái yêu cầu ở tab Giao dịch sai lệch, kèm nút Reload lại.
- Modal Cập nhật lệnh xử lý theo lô: giữ bố cục và hai nút Hủy, Xác nhận & Gửi. Khung xanh hiển thị số dự kiến cập nhật và bỏ qua.
- Kết quả cập nhật theo lô: số thành công, danh sách bỏ qua và lý do.
- Cấu hình kênh đối soát Mail: menu đề xuất Đối Soát > Cấu hình đối soát.
- Kỳ đối soát qua Mail: menu mới, hiển thị thời điểm gửi, hạn chờ, phản hồi gần nhất, trạng thái kỳ và các liên kết thao tác theo trạng thái.
- Chi tiết giao dịch sai lệch: thông tin giao dịch, khối Yêu cầu điều chỉnh (chỉ hiển thị: Mã yêu cầu, Loại điều chỉnh, Trạng thái yêu cầu, Ngày tạo), nút Reload lại, lịch sử Reload.
- Telegram: tin Merchant phản hồi, phản hồi trễ, gửi mail lỗi, tự động xác nhận.

### 6. Technical Impact

- Các thành phần bị ảnh hưởng: CMS Portal (Đối soát Merchant, Đối soát ngân hàng, màn mới), workflow n8n đối soát, Scheduler Job (gửi mail, tự động xác nhận), nhóm Telegram OPS.
- Bảng kết quả đối soát cần có trường Kênh và Trạng thái giao dịch Merchant. Workflow hiện nạp hai trường này rỗng, nên cần gán Kênh khi nạp dữ liệu.
- Technical Design: TBD – Dev/Tech to define. Gồm tên enum, mã lỗi, giới hạn số giao dịch tối đa mỗi lần cập nhật theo lô, cách nhận biết reply trong chuỗi mail, và cách lấy lại giá trị giao dịch gốc khi Reload.

### 7. Data Impact

- Giao dịch đối soát: thêm Run ID, Kênh, người cập nhật là Hệ thống khi tự động xác nhận, giá trị giao dịch gốc GooPay được làm mới sau Reload.
- Lịch sử thao tác: mỗi giao dịch lưu trạng thái trước và sau, Ghi chú, người cập nhật, thời điểm. Lịch sử Reload gồm thời điểm, người thực hiện, mã yêu cầu.
- Kỳ đối soát qua Mail (mới): merchant, Run ID, thời điểm gửi, hạn chờ, chuỗi mail, phản hồi gần nhất, trạng thái kỳ.
- Cấu hình kênh Mail theo merchant: kênh, To, CC, mẫu file.
- Trạng thái yêu cầu: chỉ đọc từ Kế Toán, Quản lý yêu cầu phê duyệt, không tạo hay sửa dữ liệu ở đó.

### 8. Dependency / Impact

- Bộ lọc Run ID trên Đối soát ngân hàng chỉ có khi workflow đối tác (BIDV THUHO, VI, CHIHO) gắn Run ID. File normalized_BIDV_THUHO ngày 04/09 hiện chưa có trường này. Không chặn cập nhật theo lô.
- Tech xác nhận cách nhận biết có reply trong cùng chuỗi mail.
- System Task Schedule hiện có phải cho phép cấu hình lịch và thời gian chờ cho job gửi mail và job tự động xác nhận.
- Mail đối soát CTT đang gửi tự động. Cần chốt tái sử dụng cơ chế hiện có hay chuyển sang job mới của Reconcile.
- Kế Toán, Quản lý yêu cầu phê duyệt cung cấp Mã yêu cầu, Loại điều chỉnh, Trạng thái yêu cầu cho cột Trạng thái yêu cầu.
- Giả định:

- Merchant kênh Mail nạp dữ liệu theo cùng cơ chế Run ID với Dibee.
- Thông báo dùng nhóm Telegram OPS hiện có.
- Màn "Đối soát ngân hàng" là màn Partner trước đây (BIDV, VI, CHIHO). Cần xác nhận.
- Modal Cập nhật lệnh xử lý hiện có có Trạng thái kiểm tra gồm Đã khớp và Đã xử lý. Cần xác nhận.

### 9. Configuration / Feature Flag

- Thời gian chờ phản hồi và lịch job (gửi mail, tự động xác nhận) cấu hình ở System Task Schedule, tính liên tục từ lúc gửi thành công, không trừ ngoài giờ hay ngày nghỉ.
- Kênh đối soát (SFTP hoặc Mail) cấu hình theo merchant.

### 10. Permission / Security

- Cập nhật theo lô và Reload dùng quyền cập nhật kết quả đối soát hiện có. Không có quyền thì ẩn checkbox, nút Cập nhật lệnh xử lý và nút Reload lại.
- Mọi thay đổi trạng thái, kể cả tự động, phải lưu người cập nhật và thời điểm để hậu kiểm.
- Giao dịch đã quyết toán không được cập nhật hay Reload.

PRD: TBD

### Acceptance Criteria
(trống)

### Comments
- [2026-10-24T19:48:24.602+0700] GooPay Technical Team: luc vo mentioned this issue in commit 26eebe25 of n8n / n8n-testing on branch feat/GP2-4641: https://goopay.atlassian.net/browse/GP2-4532#icft=GP2-4532https://goopay.atlassian.net/browse/GP2-4641#icft=GP2-4641 feat: add futa export workflow
- [2026-10-24T19:48:41.467+0700] GooPay Technical Team: luc vo mentioned this issue in commit 7756572b of GooPay Services / auto-reconcile-service: https://goopay.atlassian.net/browse/GP2-4532#icft=GP2-4532https://goopay.atlassian.net/browse/GP2-4641#icft=GP2-4641feat: Enhance finalize logic to handle duplicate file...
- [2026-10-24T19:48:41.825+0700] GooPay Technical Team: luc vo mentioned this issue in commit e0b18ad3 of GooPay Services / auto-reconcile-service on branch develop: Merge branch 'feat/GP2-4641' into 'develop' https://goopay.atlassian.net/browse/GP2-4532#icft=GP2-4532https://goopay.atlassian.net/browse/GP2-4641#icft=GP2-4641feat: Enhance finalize logic to handle duplicate file... See merge request goopay-services/auto-reconcile-service!25
- [2026-10-24T19:49:39.479+0700] GooPay Technical Team: luc vo mentioned this issue in merge request !15 of n8n / n8n-testing on branch feat/GP2-4641: https://goopay.atlassian.net/browse/GP2-4532#icft=GP2-4532https://goopay.atlassian.net/browse/GP2-4641#icft=GP2-4641 feat: add futa export workflow
- [2026-10-24T19:52:06.206+0700] GooPay Technical Team: luc vo mentioned this issue in commit 94728e7a of n8n / n8n-testing on branch main: Merge branch 'feat/GP2-4641' into 'main' https://goopay.atlassian.net/browse/GP2-4532#icft=GP2-4532https://goopay.atlassian.net/browse/GP2-4641#icft=GP2-4641 feat: add futa export workflow Closes https://goopay.atlassian.net/browse/GP2-4641#icft=GP2-4641 See merge request n8n/n8n-testing!15
- [2026-10-24T20:28:40.254+0700] GooPay Technical Team: luc vo mentioned this issue in commit 2b60d15e of n8n / n8n-testing on branch feat/GP2-4641: https://goopay.atlassian.net/browse/GP2-4532#icft=GP2-4532https://goopay.atlassian.net/browse/GP2-4641#icft=GP2-4641 feat: add convert with file format
- [2026-10-24T20:29:06.128+0700] GooPay Technical Team: luc vo mentioned this issue in merge request !16 of n8n / n8n-testing on branch feat/GP2-4641: https://goopay.atlassian.net/browse/GP2-4532#icft=GP2-4532https://goopay.atlassian.net/browse/GP2-4641#icft=GP2-4641 feat: add convert with file format
- [2026-10-24T20:30:03.125+0700] GooPay Technical Team: luc vo mentioned this issue in commit 5ada44cf of n8n / n8n-testing on branch main: Merge branch 'feat/GP2-4641' into 'main' https://goopay.atlassian.net/browse/GP2-4532#icft=GP2-4532https://goopay.atlassian.net/browse/GP2-4641#icft=GP2-4641 feat: add convert with file format Closes https://goopay.atlassian.net/browse/GP2-4641#icft=GP2-4641 See merge request n8n/n8n-testing!16
- [2026-10-28T11:07:25.394+0700] GooPay Technical Team: luc vo mentioned this issue in commit bcadcd39 of n8n / n8n-testing on branch fix/export-mail: https://goopay.atlassian.net/browse/GP2-4532#icft=GP2-4532https://goopay.atlassian.net/browse/GP2-4641#icft=GP2-4641 fix: export
- [2026-10-28T11:07:53.150+0700] GooPay Technical Team: luc vo mentioned this issue in merge request !18 of n8n / n8n-testing on branch fix/export-mail: https://goopay.atlassian.net/browse/GP2-4532#icft=GP2-4532https://goopay.atlassian.net/browse/GP2-4641#icft=GP2-4641 fix: export
- [2026-10-28T11:07:58.446+0700] GooPay Technical Team: luc vo mentioned this issue in commit 2e63885a of n8n / n8n-testing on branch main: Merge branch 'fix/export-mail' into 'main' https://goopay.atlassian.net/browse/GP2-4532#icft=GP2-4532https://goopay.atlassian.net/browse/GP2-4641#icft=GP2-4641 fix: export See merge request n8n/n8n-testing!18
- [2026-11-10T14:14:43.510+0700] dung.nguyen: Đợi @Nguyễn Hữu Hoàng Long lấy data để qc test @Dương Nhật Đăng Khoa
- [2026-11-10T17:07:51.700+0700] dung.nguyen: @dung.nguyen tạo task cho sre nha a @Trọng Trương Minh
- [2026-11-11T11:11:45.070+0700] Trọng Trương Minh: Dạ mình còn pending https://goopay.atlassian.net/browse/GP2-4676 nên em update fixversion qua v1.19 nha -> nhờ anh @Dương Nhật Đăng Khoa test giúp em
- [2026-11-12T11:01:39.541+0700] GooPay Technical Team: luc vo mentioned this issue in commit 29f4d8c0 of GooPay Services / admin-portal-gateway on branch release20261211: https://goopay.atlassian.net/browse/GP2-4532#icft=GP2-4532feat(dashboard): add batch update and reload functionalities for bank and merchant transactions
- [2026-11-12T11:01:53.388+0700] GooPay Technical Team: luc vo mentioned this issue in merge request !390 of GooPay Services / admin-portal-gateway on branch release20261211: https://goopay.atlassian.net/browse/GP2-4532#icft=GP2-4532feat(dashboard): add batch update and reload functionalities for...
- [2026-11-12T13:52:21.584+0700] GooPay Technical Team: canh.lam mentioned this issue in commit 7af6b713 of GooPay Services / admin-portal-gateway on branch main: Merge branch 'release20261211' into 'main' https://goopay.atlassian.net/browse/GP2-4532#icft=GP2-4532feat(dashboard): add batch update and reload functionalities for... See merge request goopay-services/admin-portal-gateway!390
- [2026-11-12T13:52:22.219+0700] GooPay Technical Team: canh.lam mentioned this issue in commit a3fa0204 of GooPay Services / admin-portal-gateway: https://goopay.atlassian.net/browse/GP2-4532#icft=GP2-4532feat(dashboard): add batch update and reload functionalities for...
- [2026-11-12T14:03:09.633+0700] GooPay Technical Team: Lam Dao mentioned this issue in merge request !777 of GooPay Services / admin-portal-web on branch feat/GP2-4135-reconciliation: #patch https://goopay.atlassian.net/browse/GP2-4135#icft=GP2-4135[CMS] Merchant & Bank Reconciliation screens
- [2026-11-18T14:03:17.272+0700] GooPay Technical Team: Lam Dao mentioned this issue in merge request !815 of GooPay Services / admin-portal-web on branch feature/GP2-4277-email-template-main: #patch https://goopay.atlassian.net/browse/GP2-4277#icft=GP2-4277[CMS] Email template management

### Changelog
- [2026-11-20T10:31:25.620+0700] status: 'In Progress' -> 'UAT'
- [2026-11-18T14:03:17.725+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - #patch [GP2-4277][CMS] Email template m'
- [2026-11-17T09:49:55.727+0700] fix version: '' -> 'v1.20.0'
- [2026-11-17T09:49:55.727+0700] fix version: 'v1.19.0' -> ''
- [2026-11-12T14:03:10.052+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - #patch [GP2-4135][CMS] Merchant & Bank '
- [2026-11-12T13:52:22.942+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4532]feat(dashboard): add batch update an'
- [2026-11-12T13:52:22.044+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - Merge branch \'release20261211\' into \'main\' (We'
- [2026-11-12T11:01:53.802+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - [GP2-4532]feat(dashboard): add batch up'
- [2026-11-12T11:01:40.377+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4532]feat(dashboard): add batch update an'
- [2026-11-11T11:11:53.239+0700] fix version: '' -> 'v1.19.0'
- [2026-11-11T11:11:53.239+0700] fix version: 'v1.18.0' -> ''
- [2026-11-10T13:03:47.501+0700] sprint: 'GP2 Sprint 50, GP2 Sprint 51' -> 'GP2 Sprint 50, GP2 Sprint 51, GP2 Sprint 52'
- [2026-10-28T14:40:52.015+0700] fix version: '' -> 'v1.18.0'
- [2026-10-28T11:07:58.935+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - Merge branch \'fix/export-mail\' into \'main\' (We'
- [2026-10-28T11:07:53.575+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - [GP2-4532][GP2-4641] fix: export (Web L'
- [2026-10-28T11:07:26.192+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4532][GP2-4641] fix: export (Web Link)"'
- [2026-10-27T13:18:47.518+0700] sprint: 'GP2 Sprint 50' -> 'GP2 Sprint 50, GP2 Sprint 51'
- [2026-10-24T20:30:03.603+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - Merge branch \'feat/GP2-4641\' into \'main\' (Web '
- [2026-10-24T20:29:06.583+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - [GP2-4532][GP2-4641] feat: add convert '
- [2026-10-24T20:28:41.076+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4532][GP2-4641] feat: add convert with fi'
- [2026-10-24T19:52:06.651+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - Merge branch \'feat/GP2-4641\' into \'main\' (Web '
- [2026-10-24T19:49:39.933+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - [GP2-4532][GP2-4641] feat: add futa exp'
- [2026-10-24T19:48:42.494+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - Merge branch \'feat/GP2-4641\' into \'develop\' (W'
- [2026-10-24T19:48:41.944+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4532][GP2-4641]feat: Enhance finalize log'
- [2026-10-24T19:48:25.432+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4532][GP2-4641] feat: add futa export wor'
- [2026-10-24T19:45:06.883+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - [GP2-4532][GP2-4641]feat: Enhance final'
- [2026-10-24T19:44:30.761+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4532][GP2-4641]feat: Enhance finalize log'
- [2026-10-22T17:09:38.692+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - Merge branch \'feat/docs\' into \'develop\' (Web L'
- [2026-10-22T17:07:46.299+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - [GP2-4532] update postman docs (Web Lin'
- [2026-10-22T17:07:17.929+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4532] update postman docs (Web Link)"'
- [2026-10-22T17:07:17.660+0700] remoteworkitemlink: 'This work item links to "Commit - [GP2-4532][GP2-4576] feat: Implement batch upd' -> 'This work item links to "Commit - [GP2-4532][GP2-4576] feat: Implement batch upd'
- [2026-10-22T17:07:17.504+0700] remoteworkitemlink: 'This work item links to "Commit - Merge branch \'feat/GP2-4576\' into \'develop\' (W' -> 'This work item links to "Commit - Merge branch \'feat/GP2-4576\' into \'develop\' (W'
- [2026-10-22T16:55:45.671+0700] remoteworkitemlink: 'This work item links to "Commit - Merge branch \'feat/GP2-4576\' into \'develop\' (W' -> 'This work item links to "Commit - Merge branch \'feat/GP2-4576\' into \'develop\' (W'
- [2026-10-22T16:55:45.411+0700] remoteworkitemlink: 'This work item links to "Commit - [GP2-4532][GP2-4576] feat: Implement batch upd' -> 'This work item links to "Commit - [GP2-4532][GP2-4576] feat: Implement batch upd'
- [2026-10-22T16:53:01.198+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - Merge branch \'feat/recon-GP2-4575\' into \'main\''
- [2026-10-22T16:06:08.563+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - [GP2-4532][GP2-4575] Add new workflows '
- [2026-10-22T16:05:50.485+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4532][GP2-4575] Add new workflows for FUT'
- [2026-10-22T16:01:27.711+0700] remoteworkitemlink: 'This work item links to "Commit - Merge branch \'feat/GP2-4576\' into \'develop\' (W' -> 'This work item links to "Commit - Merge branch \'feat/GP2-4576\' into \'develop\' (W'
- [2026-10-22T16:01:27.505+0700] remoteworkitemlink: 'This work item links to "Commit - [GP2-4532][GP2-4576] feat: Implement batch upd' -> 'This work item links to "Commit - [GP2-4532][GP2-4576] feat: Implement batch upd'
- [2026-10-22T15:13:24.391+0700] remoteworkitemlink: 'This work item links to "Commit - #patch [GP2-4532][GP2-4629] Implement batch up' -> 'This work item links to "Commit - #patch [GP2-4532][GP2-4629] Implement batch up'
- [2026-10-22T14:24:00.092+0700] remoteworkitemlink: 'This work item links to "Commit - #patch [GP2-4532][GP2-4629] Implement batch up' -> 'This work item links to "Commit - #patch [GP2-4532][GP2-4629] Implement batch up'
- [2026-10-22T13:51:57.678+0700] remoteworkitemlink: 'This work item links to "Commit - #patch [GP2-4532][GP2-4629] Implement batch up' -> 'This work item links to "Commit - #patch [GP2-4532][GP2-4629] Implement batch up'

## GP2-4807 — Thiết lập ConfigFee và tính cấu hình phí
- type: story | status: In Progress | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-11-25T08:47:10.869+0700
- links: is blocked by GP2-4641

### Description
## 1. User Story / Business Objective
Là OPS / Kế toán GooPay, tôi muốn phí của mỗi giao dịch được tính tự động ngay khi đối soát MATCHED. Phí tính theo Biểu phí mà Admin khai báo bằng JSON, và hiển thị cùng tổng quyết toán trên màn Đối soát Merchant. Tôi cũng muốn cấn trừ công nợ từ file OPS import và từ đợt tính lại cuối tháng, để chốt đúng số tiền quyết toán cho đối tác mà không phải tính tay hay xây thêm màn cấu hình phí.

## 2. Scope
In Scope

1. Cấu hình Biểu phí

- Admin khai báo Rule Config JSON trên CMS Administrator › Cấu hình hệ thống MasterData:

- Key = configFeeId
- Nhóm key = RECON_FEE_CONFIG
- Loại dữ liệu = JSON
- Hệ thống validate JSON trước khi lưu và lưu lịch sử version.
2. Chạy thử trên live (thay SmokeTest)

- Biểu phí mới có mode = SHADOW: phí chỉ để tham khảo, không trừ vào quyết toán.
- OPS xác nhận đạt thì Admin đổi sang LIVE.
3. Tính phí sau khi MATCHED

- Ngay khi giao dịch MATCHED, hệ thống chọn rule và tính phí.
- Với rule TIERED, hằng ngày luôn áp bậc phí cao nhất.
- Có job bù trên System task schedule cho giao dịch MATCHED nhưng chưa có phí.
4. Tính lại cuối tháng

- Job fee-recalc-monthly (cron 0 2 1 * *) tính lại phí theo doanh thu tháng thực tế.
- Nếu có chênh lệch, hệ thống sinh dòng công nợ hoàn cho đối tác.
5. Hiển thị trên Đối soát Merchant

- Thêm cột Phí (cạnh Giá trị giao dịch), Mức phí áp dụng và Trạng thái phí; thêm bộ lọc Trạng thái phí.
- File xuất Excel có thêm các cột mới.
6. Import công nợ

- OPS import file công nợ theo template trên tab Công nợ cấn trừ.
- Danh sách hiển thị cả công nợ nguồn OPS và nguồn Hệ thống.
Out of Scope

- Màn cấu hình phí riêng (Condition Builder / form Rule) và luồng phê duyệt nhiều cấp: để Sprint sau, tuỳ tần suất dùng.
- Mô phỏng trên dữ liệu quá khứ, và SmokeTest (đang pending).
- Sửa phí thủ công, tự động chuyển tiền hoàn (chỉ cấn trừ qua công nợ), sửa công nợ nguồn Hệ thống.
- Đối soát Rada qua sFTP (UC27): làm Story riêng.

## 3. Business Rules
A. Biểu phí JSON (cấu trúc theo PRD mục 4.2; mẫu fee_config_example.json)

1. Trường cấp Biểu phí: configFeeId, version, partnerCode, partnerType, feeDirection (RECEIVABLE/PAYABLE), collectMethod (NET), mode (SHADOW/LIVE), effectiveFrom, vat, rounding, dailyTierPolicy = HIGHEST, monthlyRecalc.
2. Trường mỗi rule: ruleId, serviceCode, feeType, priority, condition, formula.

- Formula hỗ trợ: FIXED, PERCENTAGE (min/max), TIERED, EXPRESSION.
3. Quy tắc validate (các lỗi FEE_001–FEE_005, FEE_008):

- Không có 2 Biểu phí cùng partnerCode + feeDirection + serviceCode có hiệu lực giao nhau.
- Không trùng priority trong cùng serviceCode.
- Biểu phí có ít nhất 1 rule.
- Tiers liên tục, không chồng và không hở; tỷ lệ > 0; max ≥ min.
- Sửa Biểu phí phải tăng version. effectiveFrom không nằm trong quá khứ.
4. Biểu phí mới luôn có mode = SHADOW. Admin chỉ đổi sang LIVE khi OPS đã xác nhận chạy thử đạt.
5. Đổi chế độ không tính lại hồi tố: LIVE chỉ áp cho giao dịch MATCHED từ effectiveFrom trở đi. LIVE → SHADOW dùng để tạm dừng áp phí.
B. Tính phí hằng ngày 6. Chỉ tính cho giao dịch reconcile_status = MATCHED. 7. Chọn rule:

- Lọc theo serviceCode, rồi kiểm tra condition.
- Nhiều rule thoả thì lấy rule có priority nhỏ nhất.
- Không rule nào thoả thì trạng thái phí = NO_RULE, kèm cảnh báo Telegram.

1. Thứ tự tính: công thức → min/max → VAT → làm tròn.
2. TIERED hằng ngày áp tỷ lệ bậc cao nhất.
3. Mỗi giao dịch chỉ có 1 dòng phí hiệu lực, gồm ruleId, version, mức áp dụng và trạng thái. Chạy lại job không sinh trùng.
C. Tổng quyết toán 11. Tổng quyết toán = Σ giá trị MATCHED − Σ phí trạng thái Áp dụng ± Σ công nợ áp vào kỳ. 12. Phí "Chạy thử" và "NO_RULE" vẫn hiển thị trên dòng nhưng không được cộng vào Tổng phí.
D. Tính lại cuối tháng 13. Chỉ tính lại phí LIVE của các Biểu phí có monthlyRecalc.enabled = true. 14. Chênh lệch = phí đã thu (bậc cao nhất) − phí theo bậc doanh thu tháng. - Chênh lệch > 0: sinh 1 dòng công nợ +, nguồn Hệ thống, áp vào kỳ quyết toán kế tiếp. - Chênh lệch = 0: không sinh dòng. 15. Dòng phí chuyển trạng thái "Đã tính lại" và vẫn giữ giá trị gốc. 16. Chạy lại cùng kỳ không sinh trùng công nợ. 17. Biểu phí đang SHADOW chỉ ghi kết quả tham khảo, không sinh công nợ.
E. Import công nợ 18. Các cột của template: partnerCode, applyDate, type (+/−), amount, referenceCode, reason. 19. Số tiền cấn trừ lấy đúng theo file OPS gửi; hệ thống không tự tính lại. 20. Các lỗi validate theo dòng (CN_001–CN_005): - thiếu cột, hoặc amount ≤ 0; - partnerCode không tồn tại; - applyDate thuộc kỳ đã quyết toán; - trùng referenceCode. 21. File có dòng lỗi thì không import phần nào. 22. Huỷ công nợ OPS chỉ được khi dòng đó chưa áp vào kỳ đã quyết toán.

## 4. Acceptance Criteria
Cấu hình

- AC1

- Given Admin tạo bản ghi RECON_FEE_CONFIG với JSON hợp lệ
- When bấm Lưu
- Then bản ghi được lưu với mode = SHADOW, version = 1.0, và hiện khi lọc theo Nhóm key.
- AC2

- Given JSON sai cú pháp, thiếu trường, trùng hiệu lực, trùng priority hoặc tiers lỗi
- When bấm Lưu
- Then không lưu và báo đúng mã lỗi FEE_00x.
- AC3

- Given Admin sửa Biểu phí nhưng không tăng version
- When bấm Lưu
- Then hệ thống không cho lưu.
Chạy thử / LIVE

- AC4

- Given Biểu phí DIBEE đang SHADOW
- When giao dịch MATCHED
- Then có phí với trạng thái "Chạy thử", và Tổng quyết toán không trừ khoản này.
- AC5

- Given Admin đổi LIVE với effectiveFrom = T
- When có giao dịch MATCHED
- Then giao dịch từ T có phí "Áp dụng" và được trừ vào quyết toán; giao dịch trước T giữ nguyên.
Tính phí

- AC6

- Given rule CF-0101 PERCENTAGE 0,08% (min 1.000, max 50.000) cho WALLET
- When giao dịch WALLET 2.000.000đ MATCHED
- Then phí = 1.600đ (+VAT nếu cấu hình), Mức phí áp dụng = "CF-0101 · 0,08%".
- AC7

- Given giao dịch 500.000đ thuộc CF-0101
- When tính phí
- Then phí = 1.000đ (chạm min).
- AC8

- Given rule TIERED 0–2 tỷ @0,10%, ≥2 tỷ @0,08%
- When giao dịch 10.000.000đ MATCHED
- Then phí hằng ngày = 10.000đ (áp 0,10%).
- AC9

- Given giao dịch không thoả rule nào
- When MATCHED
- Then trạng thái phí = NO_RULE, không trừ vào quyết toán, có cảnh báo Telegram.
- AC10

- Given giao dịch DISCREPANCY
- When chạy tính phí
- Then không sinh phí.
- AC11

- Given có giao dịch MATCHED chưa có phí
- When job bù chạy
- Then giao dịch được tính phí, không sinh dòng trùng.
Tính lại cuối tháng

- AC12

- Given DIBEE có doanh thu MATCHED tháng 10 = 2,5 tỷ, đã thu 2.750.000đ
- When job chạy 02:00 ngày 01/11
- Then sinh công nợ +550.000đ "Hoàn chênh lệch phí thu hộ tháng 10", áp vào kỳ kế tiếp.
- AC13

- Given doanh thu tháng < 2 tỷ, hoặc job đã chạy cho kỳ đó
- When job chạy
- Then không sinh công nợ (không trùng).
- AC14

- Given tham số job sai, hoặc đối tác không có Biểu phí
- When job chạy
- Then không tính và có cảnh báo Telegram.
Đối soát Merchant

- AC15

- Given OPS lọc DIBEE ngày D
- When mở màn hình
- Then mỗi giao dịch MATCHED có Phí / Mức phí áp dụng / Trạng thái phí, và 4 thẻ tổng tính đúng công thức Rule 11.
- Ví dụ: 1.248.500.000 − 1.124.300 + 356.000 = 1.247.731.700.
- AC16

- Given OPS bấm Xuất Excel
- When tải file
- Then file có các cột Phí, Mức phí áp dụng, Trạng thái phí.
Import công nợ (OutOfScope)

- AC17

- Given file hợp lệ 3 dòng
- When OPS xác nhận import
- Then tạo 3 dòng công nợ nguồn OPS, và Tổng quyết toán của kỳ tương ứng thay đổi đúng ±.
- AC18

- Given file có dòng lỗi (trùng referenceCode, kỳ đã quyết toán, …)
- When upload
- Then màn xem trước đánh dấu lỗi CN_00x theo dòng, nút Xác nhận bị khoá.
- AC19

- Given dòng công nợ OPS chưa áp kỳ
- When OPS bấm Huỷ
- Then dòng chuyển Đã huỷ và không còn được tính vào quyết toán.

## 5. UI/UX

- Không xây màn mới. Dùng lại các màn hiện có:

- Cấu hình hệ thống MasterData
- System task schedule (w3)
- Đối soát Merchant: thêm cột và thẻ tổng (w4)
- Tab Công nợ cấn trừ (w5) và modal Import công nợ (w6)
- Wireframe: FT_FeeCalculation_Wireframes_v0.1.0.html.

## 6. Technical Impact

- CMS Administrator (Cấu hình hệ thống MasterData), Fee engine, Reconciliation DB, System task schedule (scron-job), CMS Đối soát Merchant, module công nợ, Telegram alert.
- Technical Design: TBD – Dev/Tech to define. Gồm: cách trigger tính phí sau MATCHED (event hay batch), validate JSON schema, nơi lưu lịch sử version.

## 7. Data Impact

- Bản ghi config nhóm RECON_FEE_CONFIG, kèm lịch sử version.
- Dòng phí theo giao dịch: phí, VAT, ruleId, version, mức áp dụng, trạng thái (Chạy thử / Áp dụng / NO_RULE / Đã tính lại).
- Dòng công nợ: nguồn OPS / Hệ thống, kỳ áp, trạng thái, file gốc, người import.

## 8. Dependency

- Pipeline đối soát UC01–UC09 phải sinh trạng thái MATCHED ổn định.
- Template công nợ do OPS cung cấp.

## 9. Configuration

- Biểu phí: nhóm key RECON_FEE_CONFIG.
- Các job:

- fee-recalc-monthly: cron 0 2 1 * *, timezone Asia/Ho_Chi_Minh, tham số {"partnerCodes":[...],"period":"PREVIOUS_MONTH","configGroup":"RECON_FEE_CONFIG"}.
- Job bù tính phí: tần suất TBD.

## 10. Permission / Security

- Admin: tạo / sửa nhóm RECON_FEE_CONFIG, đổi mode.
- OPS: import / huỷ công nợ.

## 11. Definition of Ready
Đã đủ: cấu trúc JSON, quy tắc chọn rule và tính phí, cơ chế chạy thử / LIVE, công thức quyết toán, tính lại cuối tháng, template công nợ, mã lỗi và wireframe. Các câu hỏi còn lại đều Non-blocking.

PRD: https://goopay.atlassian.net/wiki/spaces/PT/pages/505315583/T+nh+n+ng+C+u+h+nh+T+nh+ph 
READY FOR DEVELOPMENT

### Acceptance Criteria
(trống)

### Comments
- [2026-11-17T15:55:09.567+0700] GooPay Technical Team: luc vo mentioned this issue in merge request !49 of GooPay Services / auto-reconcile-service on branch fix/fee-loader: https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807https://goopay.atlassian.net/browse/GP2-5598#icft=GP2-5598feat: Implement ScheduleSnapshot for fee schedule...
- [2026-11-17T15:57:10.207+0700] GooPay Technical Team: luc vo mentioned this issue in commit 4a8cb36e of GooPay Services / auto-reconcile-service on branch develop: Merge branch 'fix/fee-loader' into 'develop' https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807https://goopay.atlassian.net/browse/GP2-5598#icft=GP2-5598feat: Implement ScheduleSnapshot for fee schedule... See merge request goopay-services/auto-reconcile-service!49
- [2026-11-17T15:57:10.556+0700] GooPay Technical Team: luc vo mentioned this issue in commit d81b69e1 of GooPay Services / auto-reconcile-service: https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807https://goopay.atlassian.net/browse/GP2-5598#icft=GP2-5598feat: Implement ScheduleSnapshot for fee schedule...
- [2026-11-18T16:37:47.975+0700] GooPay Technical Team: luc vo mentioned this issue in commit 92f1b457 of GooPay Services / auto-reconcile-service on branch feat/GP2-4935-fee-job-coverage: https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807https://goopay.atlassian.net/browse/GP2-4935#icft=GP2-4935feat: Report period coverage on MONTHLY fee job Báo cáo tính phí MONTHLY chỉ nói về số giao dịch mà chính lần chạy đó nhìn thấy, mà MONTHLY lại chỉ chạy trên giao dịch đã có fee_rows CALCULATED/SHADOW. Một kỳ thiếu phí ngày vì vậy vẫn đọc như một lần chạy bình thường: "đã xử lý 10 / thành công 10 / không tính được 0". Thêm FeeRowRepository.CountUnpricedForPeriod và hai dòng vào tin Telegram: giao dịch MATCHED trong kỳ, và giao dịch chưa có phí ngày. Dùng lại đúng monthlyFeeTransactions nên mẫu số luôn là tập mà lần chạy thật sự đọc. Giao dịch chỉ có dòng NO_RULE tính là chưa có phí, giống cách MONTHLY bỏ qua nó.  - Đọc sau khi job kết thúc, trên context.WithoutCancel, nên lease hết hạn   hoặc job FAILED vẫn báo được số. - Đọc hỏng hoặc period sai định dạng thì in "không đọc được", không bỏ   dòng: báo cáo thiếu hai dòng này đọc y hệt một tháng đủ phí. - Chỉ MONTHLY. DAILY đã có NO_SCHEDULE/NO_RULE theo từng lần chạy. - periodMatched đếm theo goopayCode, còn processed đếm theo lượt   (summary, giao dịch), nên nhãn ghi rõ để không bị trừ nhầm cho nhau. Co-Authored-By: Claude Opus 5 (1M context) <[MASKED-EMAIL]>
- [2026-11-18T16:39:13.841+0700] GooPay Technical Team: luc vo mentioned this issue in commit 7a6f383f of GooPay Services / auto-reconcile-service on branch fix/GP2-4935-monthly-deleted-rows: https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807https://goopay.atlassian.net/browse/GP2-4935#icft=GP2-4935https://goopay.atlassian.net/browse/GP2-5258#icft=GP2-5258fix: Filter deleted reconcile rows before monthly dedup monthlyFeeTransactions khử trùng bằng LIMIT 1 BY goopay_code TRƯỚC khi lọc is_deleted. Khi n8n nạp lại một (merchant, reconcile_date) nó chạy ALTER TABLE ... UPDATE is_deleted = 1, updated_at = now64(...) lên dòng của run cũ, nên dòng đã bị thay thế lại MỚI HƠN dòng đang sống. Nó thắng ORDER BY updated_at DESC, bị LIMIT 1 BY chọn, rồi mệnh đề is_deleted ở query ngoài vứt đi – kéo theo cả giao dịch biến mất khỏi kỳ, dù bên dưới vẫn còn dòng MATCHED hợp lệ. Đo trên staging: OHILDG tháng 11 có 1551 giao dịch được tính phí ngày nhưng MONTHLY chỉ nhận 1325. 226 giao dịch thiếu đúng bằng run OHILDG-UPDATE-1657 (ngày 11-11). preview trả TXN_AMOUNT = 0 cho 11-11 trong khi DAILY tìm thấy 232 giao dịch MATCHED cùng ngày đó, và khoảng trống không xuất hiện ở bất kỳ dải ngày nào kể cả cửa sổ 91 ngày – loại bỏ khả năng lệch reconcile_date. Đẩy is_deleted = 0 vào subquery, trước LIMIT 1 BY. reconcile_status giữ nguyên ở ngoài: giao dịch thật sự chuyển MATCHED -> DISCREPANCY thì dòng mới nhất còn sống mang DISCREPANCY và vẫn phải rớt khỏi kỳ tính phí. Cùng khuôn với ListMatchedForDay, ListUnpriced và GetReconcileEntityByGoopayCode, vốn đã lọc is_deleted trong WHERE của chúng – đó là lý do DAILY và dashboard vẫn thấy những giao dịch mà MONTHLY đã mất. Đây là chỗ duy nhất trong service dùng LIMIT 1 BY, nên một dòng sửa cả sáu caller: ListMonthlySummaries, ListMonthlyTransactions, SumFeeForPeriod, SumMatchedPayAmount, SumMatchedRefundAmount, CountUnpricedForPeriod. Ảnh hưởng tiền (DIBEE/OHILDG, đo trên staging):  - 2026-09: TXN_AMOUNT không đổi - 2026-10: +29.953.144 (chưa có fee row nên phí tháng không đổi) - 2026-11: +46.804.611, phí tháng 1325 -> 1551 giao dịch Tier không nhảy: các giao dịch vốn đã có phí tháng giữ nguyên monthly_applied_rate. Cần chạy lại MONTHLY và phát hành lại preview quyết toán đã gửi cho hai kỳ trên. Fixture GP-C trong TestMonthlyFeesUseLatestUniqueTransactions trước đây pin đúng hành vi sai (dòng mới nhất is_deleted=1 => loại cả giao dịch); đã dựng lại theo đúng ngữ nghĩa deactivate của n8n. Co-Authored-By: Claude Opus 5 (1M context) <[MASKED-EMAIL]>
- [2026-11-18T16:40:28.623+0700] GooPay Technical Team: luc vo mentioned this issue in merge request !51 of GooPay Services / auto-reconcile-service on branch fix/GP2-4935-monthly-deleted-rows: https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807https://goopay.atlassian.net/browse/GP2-4935#icft=GP2-4935https://goopay.atlassian.net/browse/GP2-5258#icft=GP2-5258fix: Filter deleted reconcile rows before monthly dedup
- [2026-11-18T16:41:32.210+0700] GooPay Technical Team: luc vo mentioned this issue in merge request !52 of GooPay Services / auto-reconcile-service on branch feat/GP2-4935-fee-job-coverage: https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807https://goopay.atlassian.net/browse/GP2-4935#icft=GP2-4935feat: Report period coverage on MONTHLY fee job
- [2026-11-18T16:54:31.124+0700] GooPay Technical Team: luc vo mentioned this issue in commit 0b3e92ea of GooPay Services / auto-reconcile-service: https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807https://goopay.atlassian.net/browse/GP2-4935#icft=GP2-4935feat: Report period coverage on MONTHLY fee job
- [2026-11-18T16:54:31.172+0700] GooPay Technical Team: luc vo mentioned this issue in commit 05f7e644 of GooPay Services / auto-reconcile-service on branch develop: Merge branch 'feat/GP2-4935-fee-job-coverage' into 'develop' https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807https://goopay.atlassian.net/browse/GP2-4935#icft=GP2-4935feat: Report period coverage on MONTHLY fee job See merge request goopay-services/auto-reconcile-service!52
- [2026-11-18T16:54:42.123+0700] GooPay Technical Team: luc vo mentioned this issue in commit 7c0e4217 of GooPay Services / auto-reconcile-service: https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807https://goopay.atlassian.net/browse/GP2-4935#icft=GP2-4935https://goopay.atlassian.net/browse/GP2-5258#icft=GP2-5258fix: Filter deleted reconcile rows before monthly dedup
- [2026-11-18T16:54:42.449+0700] GooPay Technical Team: luc vo mentioned this issue in commit 5bd0ce92 of GooPay Services / auto-reconcile-service on branch develop: Merge branch 'fix/GP2-4935-monthly-deleted-rows' into 'develop' https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807https://goopay.atlassian.net/browse/GP2-4935#icft=GP2-4935https://goopay.atlassian.net/browse/GP2-5258#icft=GP2-5258fix: Filter deleted reconcile rows before monthly dedup See merge request goopay-services/auto-reconcile-service!51
- [2026-11-19T10:15:14.379+0700] GooPay Technical Team: canh.lam mentioned this issue in commit 8d720659 of GooPay Services / config-service: https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807https://goopay.atlassian.net/browse/GP2-4913#icft=GP2-4913feat(recon-fee-config): add RECON_FEE_CONFIG constants and validation logic
- [2026-11-19T10:15:14.403+0700] GooPay Technical Team: canh.lam mentioned this issue in commit 2cf6a051 of GooPay Services / config-service on branch develop: Merge branch 'feat/GP2-4913' into 'develop' https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807https://goopay.atlassian.net/browse/GP2-4913#icft=GP2-4913feat(recon-fee-config): add RECON_FEE_CONFIG constants and validation logic See merge request goopay-services/config-service!92
- [2026-11-19T11:48:37.187+0700] GooPay Technical Team: luc vo mentioned this issue in commit 4f59d93c of GooPay Services / admin-portal-web on branch fix/GP2-4807: https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807 fix: Add ReconciliationOriginalTransactionLink component and integrate into reconciliation tables
- [2026-11-19T11:48:57.369+0700] GooPay Technical Team: luc vo mentioned this issue in merge request !825 of GooPay Services / admin-portal-web on branch fix/GP2-4807: https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807 fix: Add ReconciliationOriginalTransactionLink component and...
- [2026-11-19T13:14:12.195+0700] GooPay Technical Team: luc vo mentioned this issue in commit 6fc11500 of GooPay Services / config-service: https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807https://goopay.atlassian.net/browse/GP2-4913#icft=GP2-4913feat(recon-fee-config): add RECON_FEE_CONFIG constants and validation logic
- [2026-11-19T13:27:30.003+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit 68e60ac3 of GooPay Services / admin-portal-web on branch develop: #fix https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807https://goopay.atlassian.net/browse/GP2-4928#icft=GP2-4928[CMS] Add ReconciliationOriginalTransactionLink component and...
- [2026-11-19T13:28:10.643+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit 27188941 of GooPay Services / admin-portal-web on branch cherry-pick-68e60ac3: #fix https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807https://goopay.atlassian.net/browse/GP2-4928#icft=GP2-4928[CMS] Add ReconciliationOriginalTransactionLink component and... (cherry picked from commit 68e60ac34aa3318f1cc4d06eaef39aaaac7c8db3) 4f59d93c https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807 fix: Add ReconciliationOriginalTransactionLink component and... Co-authored-by: luc vo <[MASKED-EMAIL]>
- [2026-11-19T13:28:11.885+0700] GooPay Technical Team: Lam Dao mentioned this issue in merge request !826 of GooPay Services / admin-portal-web on branch cherry-pick-68e60ac3: #fix https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807https://goopay.atlassian.net/browse/GP2-4928#icft=GP2-4928[CMS] Add ReconciliationOriginalTransactionLink component and...
- [2026-11-19T13:28:45.058+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit afc2cfa6 of GooPay Services / admin-portal-web on branch testing-1.4.11: #fix https://goopay.atlassian.net/browse/GP2-4807#icft=GP2-4807https://goopay.atlassian.net/browse/GP2-4928#icft=GP2-4928[CMS] Add ReconciliationOriginalTransactionLink component and...

### Changelog
- [2026-11-25T08:47:10.869+0700] sprint: 'GP2 Sprint 51, GP2 Sprint 52' -> 'GP2 Sprint 51, GP2 Sprint 52, GP2 Sprint 53'
- [2026-11-19T13:28:45.491+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #fix [GP2-4807][GP2-4928][CMS] Add Reconciliat'
- [2026-11-19T13:28:12.415+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - #fix [GP2-4807][GP2-4928][CMS] Add Reco'
- [2026-11-19T13:28:11.255+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #fix [GP2-4807][GP2-4928][CMS] Add Reconciliat'
- [2026-11-19T13:27:30.429+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #fix [GP2-4807][GP2-4928][CMS] Add Reconciliat'
- [2026-11-19T13:14:12.739+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4807][GP2-4913]feat(recon-fee-config): ad'
- [2026-11-19T11:48:57.876+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - [GP2-4807] fix: Add ReconciliationOrigi'
- [2026-11-19T11:48:37.720+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4807] fix: Add ReconciliationOriginalTran'
- [2026-11-19T10:15:15.242+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4807][GP2-4913]feat(recon-fee-config): ad'
- [2026-11-19T10:15:15.095+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - Merge branch \'feat/GP2-4913\' into \'develop\' (W'
- [2026-11-18T16:54:42.968+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4807][GP2-4935][GP2-5258]fix: Filter dele'
- [2026-11-18T16:54:42.856+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - Merge branch \'fix/GP2-4935-monthly-deleted-row'
- [2026-11-18T16:54:31.754+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - Merge branch \'feat/GP2-4935-fee-job-coverage\' '
- [2026-11-18T16:54:31.628+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4807][GP2-4935]feat: Report period covera'
- [2026-11-18T16:41:32.944+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - [GP2-4807][GP2-4935]feat: Report period'
- [2026-11-18T16:40:29.066+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - [GP2-4807][GP2-4935][GP2-5258]fix: Filt'
- [2026-11-18T16:39:14.314+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4807][GP2-4935][GP2-5258]fix: Filter dele'
- [2026-11-18T16:37:48.408+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4807][GP2-4935]feat: Report period covera'
- [2026-11-17T15:57:10.985+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4807][GP2-5598]feat: Implement ScheduleSn'
- [2026-11-17T15:57:10.649+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - Merge branch \'fix/fee-loader\' into \'develop\' ('
- [2026-11-17T15:55:10.024+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - [GP2-4807][GP2-5598]feat: Implement Sch'
- [2026-11-17T15:54:33.439+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4807][GP2-5598]feat: Implement ScheduleSn'
- [2026-11-17T09:50:09.435+0700] fix version: '' -> 'v1.20.0'
- [2026-11-17T09:50:09.435+0700] fix version: 'v1.19.0' -> ''
- [2026-11-16T13:19:48.512+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - [GP2-4807][GP2-4913]feat(recon-fee-conf'
- [2026-11-16T13:19:25.106+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4807][GP2-4913]feat(recon-fee-config): ad'
- [2026-11-13T09:23:37.070+0700] description: 'h2. 1. User Story / Business Objective\n\nLà *OPS / Kế toán GooPay*, tôi muốn *phí' -> 'h2. 1. User Story / Business Objective\n\nLà *OPS / Kế toán GooPay*, tôi muốn *phí'
- [2026-11-13T09:23:36.965+0700] remoteworkitemlink: '' -> 'This work item links to "Wiki Page (System Confluence)"'
- [2026-11-12T14:03:10.318+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - #patch [GP2-4135][CMS] Merchant & Bank '
- [2026-11-10T13:03:48.578+0700] sprint: 'GP2 Sprint 51' -> 'GP2 Sprint 51, GP2 Sprint 52'
- [2026-11-06T10:06:02.292+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - Merge branch \'fix/calc-vat\' into \'develop\' (We'
- [2026-11-06T10:05:55.727+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4807][GP2-4917][GP2-4923][GP2-4935] feat:'
- [2026-11-06T09:48:00.056+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4807][GP2-4917][GP2-4923][GP2-4935] feat:'
- [2026-11-06T09:47:57.991+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - [GP2-4807][GP2-4917][GP2-4923][GP2-4935'
- [2026-11-02T11:31:45.777+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #patch [GP2-4807][GP2-4928][GP2-4929]feat: rec'
- [2026-11-02T11:08:57.114+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - [GP2-4807][GP2-4928][GP2-4929]feat: Imp'
- [2026-11-02T11:08:26.741+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4807][GP2-4928][GP2-4929]feat: Implement '
- [2026-10-30T13:32:51.034+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - Merge branch \'feat/alert-mess\' into \'develop\' '
- [2026-10-30T13:32:50.510+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4807][GP2-4917][GP2-4923][GP2-4935] refac'
- [2026-10-30T13:30:50.808+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - [GP2-4807][GP2-4917][GP2-4923][GP2-4935'
- [2026-10-30T13:30:08.835+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-4807][GP2-4917][GP2-4923][GP2-4935] refac'

## GP2-5193 — 1. Luồng thiết lập: cấu hình đối soát, công thức chốt số, quy trình phê duyệt
- type: story | status: In Progress | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-11-25T08:47:10.128+0700
- links: -

### Description
#### User Story
Là Admin/OPS, tôi muốn khai báo đầy đủ cấu hình đối soát, công thức chốt số và quy trình phê duyệt cho từng đối tác, để luồng lập gói và phê duyệt chạy đúng thoả thuận mà không cần BE sửa tay.

#### Scope
In Scope

- Màn Cấu hình đối soát (Màn 1):

- Kênh đối soát dạng dropdown; Email To, CC.
- Khối Báo cáo đối soát.
- Code Type RECON_SETTLEMENT_CONFIG trên Quản lý Master Data (Màn 15), có kiểm tra JSON khi lưu.
- Cấu hình quy trình loại Quyết toán đối soát (Màn 3):

- Các bước phòng ban và bước Đối tác.
- Phạm vi quy trình chung hoặc đối tác cụ thể.
- Gắn Email Template theo thời điểm.
- Cấu hình chung: thời hạn phản hồi, giờ làm việc và ngày lễ, nhắc hạn, từ khoá email, lịch job lập gói.
Out of Scope

- Biểu phí: dùng module đang có, không xây màn mới.
- Hợp đồng đính kèm, kỳ Tuần, nút Chạy thử.

#### Business Rules
Cấu hình đối soát

1. Kênh đối soát: chọn 1 trong danh sách kênh lấy từ cấu hình kênh hiện có (SFTP, Mail; GP2-4532).
2. Email To bắt buộc, CC không bắt buộc; nhiều địa chỉ, đúng định dạng.
3. Gửi báo cáo đối soát = Tắt: từ ngày hiệu lực không lập gói mới; gói đang xử lý vẫn đi tiếp.
4. Kỳ báo cáo: chọn ít nhất 1 trong Ngày, Tháng.

- Chỉ Ngày → gói ngày; chỉ Tháng → gói tháng.
- Ngày + Tháng → chỉ gói ngày đi tiền.
5. Yêu cầu đối tác xác nhận: Có / Không (chỉ gửi thông báo).
6. Tự động xác nhận khi quá hạn:

- Bắt buộc chọn khi Yêu cầu xác nhận = Có.
- Chọn Có → popup xác nhận hợp đồng có điều khoản; lưu người chọn và thời điểm.
- Chưa có lịch làm việc cho kỳ tới → báo CFG_005.
7. Hiệu lực từ: từ ngày mai trở đi; đổi Kỳ báo cáo thì phải là ngày 01 (CFG_006).
Công thức chốt số

1. Bản ghi Master Data:

- Code = configSettlementId; Tên tiếng Việt, Tên tiếng Anh, Mô tả.
- Trường linh hoạt 1 = JSON; Trạng thái Hoạt động / Ngưng hoạt động.

1. Trường JSON:

- configSettlementId, version, partnerCode, partnerType.
- mode (SHADOW, LIVE), effectiveFrom, effectiveTo.
- params.DEDUCT_DAILY.
- components: chỉ SYSTEM, gồm 4 metric MATCHED_PAY_AMOUNT, MATCHED_REFUND_AMOUNT, DAILY_FEE_EX_VAT, DAILY_FEE_VAT.
- formulas (code, label, expr).
2. Kiểm tra khi lưu:

- Chỉ dùng + - * /, dấu ngoặc và hàm MIN, MAX, ABS, ROUND, CAP.
- Chỉ dùng biến đã khai báo phía trên; bắt buộc có SETTLEMENT_AMOUNT.
- Mã lỗi: SCF_001–SCF_005, SCF_007, SCF_008.
3. Biểu phí của đối tác thu GROSS mà DEDUCT_DAILY = 1 → không cho lưu (SCF_009).
4. Sửa công thức:

- Phải tăng version; effectiveFrom là ngày đầu một kỳ; bản cũ đặt effectiveTo.
- Bản mới chạy SHADOW ít nhất 1 kỳ trước khi LIVE (RK-18).
Quy trình phê duyệt
13. Bước mặc định:

- Bước 1: phòng ban OPS/Admin.
- Bước 2: Kế toán (tuỳ chọn).
- Bước cuối: Đối tác.

14. Ràng buộc khi lưu quy trình:

- Bước Đối tác phải ở cuối (APV_001).
- Phải có ít nhất 1 bước phòng ban trước bước Đối tác (APV_002).
- Chỉ một quy trình chung Active theo hiệu lực (APV_003).

15. Quy trình riêng: chọn đối tác ở Phạm vi áp dụng.
16. Email theo thời điểm:

- Khi gửi phê duyệt: RECON_STL_SUBMIT.
- Theo thời gian SLA: RECON_STL_SLA.
- Gửi đối tác xác nhận: RECON_STL_PARTNER_SEND.
- Nhắc hạn: RECON_STL_PARTNER_REMIND.
- Kết quả xác nhận: RECON_STL_PARTNER_RESULT.
- Người nhận Đối tác = To/CC lấy từ Cấu hình đối soát.

#### Acceptance Criteria

- AC1

- Given mở Cấu hình đối soát của DIBEE
- When bấm Kênh đối soát
- Then hiện dropdown các kênh và chọn được 1 kênh.
- AC2

- Given chưa chọn Kỳ báo cáo hoặc email sai định dạng
- When bấm LƯU
- Then báo CFG_001.
- AC3

- Given chọn Có ở Tự động xác nhận
- When chọn
- Then hiện popup xác nhận điều khoản; chưa có lịch làm việc cho kỳ tới thì báo CFG_005.
- AC4

- Given đổi Kỳ báo cáo với Hiệu lực từ không phải ngày 01
- When bấm LƯU
- Then báo CFG_006.
- AC5

- Given JSON v1.0 hợp lệ
- When Lưu ở Quản lý Master Data
- Then bản ghi RECON_SETTLEMENT_CONFIG được tạo, trạng thái Hoạt động.
- AC6

- Given công thức có lỗi
- When Lưu
- Then báo lỗi tương ứng: biến chưa khai báo → SCF_002; thiếu SETTLEMENT_AMOUNT → SCF_004; dùng TIER_FEE hoặc source IMPORT → SCF_005; không tăng version → SCF_007.
- AC7

- Given biểu phí của đối tác là GROSS
- When lưu công thức có DEDUCT_DAILY = 1
- Then báo SCF_009.
- AC8

- Given quy trình Quyết toán đối soát sai ràng buộc
- When Lưu
- Then báo lỗi tương ứng: bước Đối tác không ở cuối → APV_001; chỉ có bước Đối tác → APV_002; trùng quy trình chung Active → APV_003.

#### UI/UX

- Màn 1, Màn 2 (biểu phí, chỉ tham chiếu), Màn 3, Màn 15.

#### Technical Impact

- CMS Cấu hình đối soát (GP2-4532), Quản lý Master Data.
- Quy trình phê duyệt (approval-service, GP2-2588, GP2-3721); System task schedule.
- Technical Design: TBD – Dev/Tech to define.

#### Data Impact

- Thiết lập báo cáo theo đối tác, kèm lịch sử người bật tự động xác nhận.
- Bản ghi RECON_SETTLEMENT_CONFIG theo version.
- Quy trình loại Quyết toán đối soát.
- Tham số cấu hình chung (PRD 4.13.5).

#### Permission / Security

- Admin, OPS có quyền cấu hình.

PRD: https://goopay.atlassian.net/wiki/spaces/PT/pages/edit-v2/505184458
READY FOR DEVELOPMENT

### Acceptance Criteria
- AC1

- Given mở Cấu hình đối soát của DIBEE
- When bấm Kênh đối soát
- Then hiện dropdown các kênh và chọn được 1 kênh.
- AC2

- Given chưa chọn Kỳ báo cáo hoặc email sai định dạng
- When bấm LƯU
- Then báo CFG_001.
- AC3

- Given chọn Có ở Tự động xác nhận
- When chọn
- Then hiện popup xác nhận điều khoản; chưa có lịch làm việc cho kỳ tới thì báo CFG_005.
- AC4

- Given đổi Kỳ báo cáo với Hiệu lực từ không phải ngày 01
- When bấm LƯU
- Then báo CFG_006.
- AC5

- Given JSON v1.0 hợp lệ
- When Lưu ở Quản lý Master Data
- Then bản ghi RECON_SETTLEMENT_CONFIG được tạo, trạng thái Hoạt động.
- AC6

- Given công thức có lỗi
- When Lưu
- Then báo lỗi tương ứng: biến chưa khai báo → SCF_002; thiếu SETTLEMENT_AMOUNT → SCF_004; dùng TIER_FEE hoặc source IMPORT → SCF_005; không tăng version → SCF_007.
- AC7

- Given biểu phí của đối tác là GROSS
- When lưu công thức có DEDUCT_DAILY = 1
- Then báo SCF_009.
- AC8

- Given quy trình Quyết toán đối soát sai ràng buộc
- When Lưu
- Then báo lỗi tương ứng: bước Đối tác không ở cuối → APV_001; chỉ có bước Đối tác → APV_002; trùng quy trình chung Active → APV_003.

### Comments
- [2026-11-17T22:52:46.051+0700] GooPay Technical Team: truong.tran mentioned this issue in merge request !278 of GooPay Services / approval-service on branch cherry-pick-b7e378ca: #patch https://goopay.atlassian.net/browse/GP2-5241#icft=GP2-5241
- [2026-11-18T12:00:11.532+0700] GooPay Technical Team: luc vo mentioned this issue in commit b167a121 of GooPay Services / approval-service on branch feat/GP2-5302: https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5302#icft=GP2-5302 feat: implement flow template scope management
- [2026-11-18T12:01:38.375+0700] GooPay Technical Team: luc vo mentioned this issue in merge request !281 of GooPay Services / approval-service on branch feat/GP2-5302: https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5302#icft=GP2-5302 feat: implement flow template scope management
- [2026-11-18T13:43:01.967+0700] GooPay Technical Team: luc vo mentioned this issue in commit c6fb331a of GooPay Services / approval-service on branch feat/GP2-5302: https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5302#icft=GP2-5302 refactor: enhance flow template scope management by introducing TemplateScopeType and updating related functions and models
- [2026-11-18T14:30:06.947+0700] GooPay Technical Team: Lam Dao mentioned this issue in merge request !816 of GooPay Services / admin-portal-web on branch feat/GP2-3721-approval-email-template: #patch https://goopay.atlassian.net/browse/GP2-3721#icft=GP2-3721https://goopay.atlassian.net/browse/GP2-4384#icft=GP2-4384https://goopay.atlassian.net/browse/GP2-4438#icft=GP2-4438[CMS] Approval process email template configuration
- [2026-11-18T14:39:11.123+0700] GooPay Technical Team: luc vo mentioned this issue in commit 696f2f03 of GooPay Services / approval-service on branch feat/GP2-5302: https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5302#icft=GP2-5302 fix: reject a partner sent with a non-partner scope ValidateTemplateScope ignored scopeValue on the "" / GENERAL branch and normalizeScope then wiped it, so a request carrying a partner but no scopeType was stored as the quy trình chung of its biz type with no error and no log – the silent scope change this ticket exists to remove. The check now runs ahead of both ScopeForCreate and ScopeForUpdate, so the update path cannot smuggle one past an omitted scopeType either. Review follow-ups: drop the redundant branch in ScopeForUpdate, use models.TemplateScopeType directly instead of a second name in logic, thin the comments on the ScopeActivation constants, document when SupportsPartnerScope returns false, and add the score marker on UpsertFlowTemplate. DB tier: stop swallowing ElectTemplateFlow errors, seed the regression case's own rows instead of reading whatever the environment holds, and add the three missing cases – two partners on one prefix, revoking the quy trình chung while a partner template is in force, and the real prefixes. Co-Authored-By: Claude Opus 5 (1M context) <[MASKED-EMAIL]>
- [2026-11-18T14:49:48.177+0700] GooPay Technical Team: truong.tran mentioned this issue in commit f264b83c of GooPay Services / approval-service on branch feat/GP2-5302: https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5302#icft=GP2-5302 fix: reject a partner sent with a non-partner scope ValidateTemplateScope ignored scopeValue on the "" / GENERAL branch and normalizeScope then wiped it, so a request carrying a partner but no scopeType was stored as the quy trình chung of its biz type with no error and no log – the silent scope change this ticket exists to remove. The check now runs ahead of both ScopeForCreate and ScopeForUpdate, so the update path cannot smuggle one past an omitted scopeType either. Review follow-ups: drop the redundant branch in ScopeForUpdate, use models.TemplateScopeType directly instead of a second name in logic, thin the comments on the ScopeActivation constants, document when SupportsPartnerScope returns false, and add the score marker on UpsertFlowTemplate. DB tier: stop swallowing ElectTemplateFlow errors, seed the regression case's own rows instead of reading whatever the environment holds, and add the three missing cases – two partners on one prefix, revoking the quy trình chung while a partner template is in force, and the real prefixes. Co-Authored-By: Claude Opus 5 (1M context) <[MASKED-EMAIL]>
- [2026-11-18T14:49:48.523+0700] GooPay Technical Team: truong.tran mentioned this issue in commit e0c52860 of GooPay Services / approval-service: https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5302#icft=GP2-5302 refactor: enhance flow template scope management by introducing TemplateScopeType and updating related functions and models
- [2026-11-18T14:49:48.554+0700] GooPay Technical Team: truong.tran mentioned this issue in commit 59a01c73 of GooPay Services / approval-service: https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5302#icft=GP2-5302 feat: implement flow template scope management
- [2026-11-18T14:50:05.091+0700] GooPay Technical Team: truong.tran mentioned this issue in commit 3b83820f of GooPay Services / approval-service on branch develop: Merge branch 'feat/GP2-5302' into 'develop' https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5302#icft=GP2-5302 feat: implement flow template scope management See merge request goopay-services/approval-service!281
- [2026-11-18T14:50:05.132+0700] GooPay Technical Team: truong.tran mentioned this issue in commit 44ea3948 of GooPay Services / approval-service: https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5302#icft=GP2-5302 feat: implement flow template scope management
- [2026-11-18T14:52:04.701+0700] GooPay Technical Team: truong.tran mentioned this issue in commit a096e9a8 of GooPay Services / approval-service on branch cherry-pick-44ea3948: https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5302#icft=GP2-5302 feat: implement flow template scope management (cherry picked from commit 44ea39488cc4fc11179d633d19159fa681677aeb) 59a01c73 https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5302#icft=GP2-5302 feat: implement flow template scope management e0c52860 https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5302#icft=GP2-5302 refactor: enhance flow template scope management by... f264b83c https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5302#icft=GP2-5302 fix: reject a partner sent with a non-partner scope Co-authored-by: luc vo <[MASKED-EMAIL]>
- [2026-11-18T14:52:05.097+0700] GooPay Technical Team: truong.tran mentioned this issue in merge request !282 of GooPay Services / approval-service on branch cherry-pick-44ea3948: https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5302#icft=GP2-5302 feat: implement flow template scope management
- [2026-11-18T14:52:08.610+0700] GooPay Technical Team: truong.tran mentioned this issue in commit 607f462d of GooPay Services / approval-service on branch testing-1.4.0: Merge branch 'cherry-pick-44ea3948' into 'testing-1.4.0' https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5302#icft=GP2-5302 feat: implement flow template scope management See merge request goopay-services/approval-service!282
- [2026-11-19T09:46:23.466+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit da62309b of GooPay Services / admin-portal-web on branch feature/GP2-5193-GP2-5309-scope-list: #patch https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5309#icft=GP2-5309[CMS] Show and filter approval process scope, map scope error 187 to form field
- [2026-11-19T09:46:42.183+0700] GooPay Technical Team: Lam Dao mentioned this issue in merge request !823 of GooPay Services / admin-portal-web on branch feature/GP2-5193-GP2-5309-scope-list: #patch https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5309#icft=GP2-5309[CMS] Show and filter approval process scope, map scope error 187 to form field
- [2026-11-19T09:58:48.108+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit ca460f5f of GooPay Services / admin-portal-web on branch cherry-pick-da62309b: #patch https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5309#icft=GP2-5309[CMS] Show and filter approval process scope, map scope error 187 to form field (cherry picked from commit da62309b81fe756a2a8c60f790df7710dce90659) da62309b #patch https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5309#icft=GP2-5309[CMS] Show and filter approval process scope, map... Co-authored-by: lam.dao <[MASKED-EMAIL]>
- [2026-11-19T09:59:13.623+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit abb7dd1b of GooPay Services / admin-portal-web on branch cherry-pick-da62309b-2: #patch https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5309#icft=GP2-5309[CMS] Show and filter approval process scope, map scope error 187 to form field (cherry picked from commit da62309b81fe756a2a8c60f790df7710dce90659) da62309b #patch https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5309#icft=GP2-5309[CMS] Show and filter approval process scope, map... Co-authored-by: lam.dao <[MASKED-EMAIL]>
- [2026-11-19T09:59:13.917+0700] GooPay Technical Team: Lam Dao mentioned this issue in merge request !824 of GooPay Services / admin-portal-web on branch cherry-pick-da62309b-2: #patch https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5309#icft=GP2-5309[CMS] Show and filter approval process scope, map...
- [2026-11-19T10:00:15.855+0700] GooPay Technical Team: Lam Dao mentioned this issue in commit 3ee5277a of GooPay Services / admin-portal-web on branch testing-1.4.11: #patch https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5309#icft=GP2-5309[CMS] Show and filter approval process scope, map...

### Changelog
- [2026-11-25T08:47:10.128+0700] sprint: 'GP2 Sprint 52' -> 'GP2 Sprint 52, GP2 Sprint 53'
- [2026-11-19T10:00:16.321+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #patch [GP2-5193][GP2-5309][CMS] Show and filt'
- [2026-11-19T09:59:14.341+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - #patch [GP2-5193][GP2-5309][CMS] Show a'
- [2026-11-19T09:59:14.097+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #patch [GP2-5193][GP2-5309][CMS] Show and filt'
- [2026-11-19T09:58:48.589+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #patch [GP2-5193][GP2-5309][CMS] Show and filt'
- [2026-11-19T09:46:42.696+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - #patch [GP2-5193][GP2-5309][CMS] Show a'
- [2026-11-19T09:46:23.884+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #patch [GP2-5193][GP2-5309][CMS] Show and filt'
- [2026-11-18T14:52:09.089+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - Merge branch \'cherry-pick-44ea3948\' into \'test'
- [2026-11-18T14:52:05.888+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - [GP2-5193][GP2-5302] feat: implement fl'
- [2026-11-18T14:52:05.270+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5193][GP2-5302] feat: implement flow temp'
- [2026-11-18T14:50:05.645+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5193][GP2-5302] feat: implement flow temp'
- [2026-11-18T14:50:05.557+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - Merge branch \'feat/GP2-5302\' into \'develop\' (W'
- [2026-11-18T14:49:49.440+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5193][GP2-5302] feat: implement flow temp'
- [2026-11-18T14:49:49.318+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5193][GP2-5302] refactor: enhance flow te'
- [2026-11-18T14:49:48.963+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5193][GP2-5302] fix: reject a partner sen'
- [2026-11-18T14:39:11.998+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5193][GP2-5302] fix: reject a partner sen'
- [2026-11-18T14:30:07.442+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - #patch [GP2-3721][GP2-4384][GP2-4438][C'
- [2026-11-18T13:43:02.821+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5193][GP2-5302] refactor: enhance flow te'
- [2026-11-18T12:01:38.811+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - [GP2-5193][GP2-5302] feat: implement fl'
- [2026-11-18T12:00:11.968+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5193][GP2-5302] feat: implement flow temp'
- [2026-11-17T22:52:46.849+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - #patch GP2-5241 (Web Link)"'
- [2026-11-17T22:52:46.465+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #patch GP2-5241 (Web Link)"'
- [2026-11-17T20:15:12.608+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5193][GP2-5265] refactor: enhance partner'
- [2026-11-17T19:51:46.396+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5193][GP2-5265] fix: improve error handli'
- [2026-11-17T19:31:11.522+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5193][GP2-5265] refactor: enhance EXTERNA'
- [2026-11-17T17:56:36.448+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5193][GP2-5265] refactor: update EXTERNAL'
- [2026-11-17T17:31:03.303+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5193][GP2-5265] feat: introduce ReconPart'
- [2026-11-17T16:46:07.583+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5193][GP2-5265] feat: implement partner r'
- [2026-11-16T11:58:51.612+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #patch [GP2-5193][GP2-5308][GP2-5310][GP2-5311'
- [2026-11-16T11:58:19.396+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #patch [GP2-5193][GP2-5311][CMS] Align email t'
- [2026-11-16T11:57:45.640+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - Merge branch \'develop\' into feature/GP2-5193-G'
- [2026-11-16T11:21:07.021+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - Merge branch \'feat/GP2-5307\' into \'develop\' (W'
- [2026-11-16T11:05:21.607+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - [GP2-5193][GP2-5307]feat: Enhance settl'
- [2026-11-16T11:03:07.383+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5193][GP2-5307]feat: Enhance settlement c'
- [2026-11-16T10:58:29.676+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #patch [GP2-5193][GP2-5311][GP2-5309][CMS] Add'
- [2026-11-13T17:44:06.580+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - Merge branch \'feat/GP2-5239-GP2-5258\' into \'de'
- [2026-11-13T17:44:05.426+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5193][GP2-5239][GP2-5258] feat: Add settl'
- [2026-11-13T16:06:51.198+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5193][GP2-5239][GP2-5258] feat: Create vi'
- [2026-11-13T15:47:06.896+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - [GP2-5193][GP2-5239][GP2-5258] feat: Ad'
- [2026-11-13T15:46:36.310+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5193][GP2-5239][GP2-5258] feat: Add settl'

## GP2-5194 — Luồng lập kỳ quyết toán và phê duyệt nội bộ 
- type: story | status: Done | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-11-19T17:08:56.122+0700
- links: blocks GP2-5635

### Description
#### User Story (Userflow 01)
Là OPS / Kế toán, tôi muốn khi kỳ đã chốt, hệ thống tự tính phí và thuế GTGT, lập Yêu cầu quyết toán đúng số và đưa qua các phòng ban duyệt một lần, để chỉ quyết toán đúng số mới đi tiếp đến đối tác.

#### Scope
In Scope

- Job lập Yêu cầu quyết toán theo kỳ.
- Tính phí và thuế GTGT theo biểu phí; engine tính số theo công thức LIVE.
- Bản chụp số liệu, khoá giao dịch.
- Báo cáo 7 dòng và file đính kèm.
- Tạo yêu cầu phê duyệt; phòng ban duyệt hoặc từ chối; lập lại kỳ quyết toán.
- Danh sách kỳ quyết toán; email nội bộ.
Out of Scope

- Gửi đối tác và xử lý phản hồi: ST-3.
- Công nợ, khoản phí ngoài hệ thống, tính lại phí tháng, chi tiền: S53.

#### Business Rules
Lập kỳ quyết toán

1. Một Yêu cầu quyết toán ứng với 1 đối tác × 1 kỳ × 1 chiều phí. Mã kỳ quyết toán: STL-{partnerCode}-{yyyyMMdd ngày đầu kỳ}-v{n}.
2. Thời điểm lập kỳ quyết toán:

- Kỳ ngày: khi ngày đã chốt.
- Kỳ tháng: ngày làm việc đầu tiên của tháng sau, khi mọi ngày trong tháng đã chốt.
3. Điều kiện để lập kỳ quyết toán: đối tác bật Gửi báo cáo; có biểu phí LIVE, công thức LIVE, tài khoản quyết toán đã duyệt.
4. Giao dịch được xếp vào kỳ quyết toán:

- Theo ngày đối soát mà giao dịch thành MATCHED (RK-02).
- Mỗi giao dịch chỉ thuộc một yêu cầu quyết toán còn hiệu lực (RK-01, STL_008).
5. Yêu cầu quyết toán là cap dữ liệu tại thời điểm thực hiện:

- Giao dịch bị khoá từ lúc vào kỳ quyết toán (RK-03).
- Tài khoản nhận lấy theo bản chụp (RK-06).
6. Lỗi khi lập kỳ quyết toán:

- Kỳ chưa chốt → không lập, Telegram STL_001.
- Còn giao dịch chưa có rule phí, hoặc biểu phí LIVE thiếu vat hay rounding → kỳ quyết toán ở Nháp, STL_002.
Phí và thuế GTGT (PRD 4.12)

1. Thứ tự tính một giao dịch:

- Chọn rule theo serviceCode, condition, priority.
- Tính phí gốc theo formula; rate theo đơn vị %; TIERED hằng ngày áp bậc phí cao nhất.
- Áp min, max trên phí chưa thuế.
- Tính thuế và làm tròn.

1. Thuế GTGT và làm tròn (cách 1, mặc định):

- vat.included = false: Tổng phí = làm tròn(phí × (1 + rate/100)); Phí chưa thuế = làm tròn(Tổng × 100/(100 + rate)); Thuế = Tổng − Phí chưa thuế.
- vat.included = true: Thuế = làm tròn(Tổng × rate/(100 + rate)); Phí chưa thuế = Tổng − Thuế.
2. rounding.scope:

- TRANSACTION: làm tròn từng giao dịch.
- PERIOD: dòng phí lưu  số lẻ, làm tròn tổng của ngày.
3. Dòng phí lưu: ruleId, version biểu phí, phí chưa thuế, thuế suất, thuế GTGT, tổng phí. Hoàn tiền không hoàn phí.
Số tiền và báo cáo
11. Tính số theo công thức LIVE:

- Mỗi bước làm tròn nửa lên đến 1đ.
- Công nợ và khoản phí ngoài hệ thống bằng 0.
- Số âm → số đề nghị bằng 0, kỳ quyết toán hiện dòng “Phần âm chờ ghi nhận công nợ”.
- Dưới 10.000đ → hiện cảnh báo.

12. Tổng hợp quyết toán gồm 7 dòng:

1. Tổng giá trị giao dịch thành công được tính phí.
2. Tổng giá trị hoàn tiền.
3. Doanh thu thu hộ thuần = dòng 1 − dòng 2.
4. Phí dịch vụ (chưa gồm thuế GTGT).
5. Thuế GTGT (ghi thuế suất; mỗi thuế suất một dòng).
6. Tổng phí phải trả = dòng 4 + dòng 5.
7. Số tiền GooPay thanh toán = dòng 3 − dòng 6 (bằng dòng 3 khi không trừ phí).

13. Cách tính phí có thêm dòng Chênh lệch làm tròn khi tổng phí từng giao dịch khác kết quả công thức.
14. Danh sách giao dịch theo các cột ở PRD 4.13.3.
15. File đính kèm: mật khẩu là 4 số cuối mã số thuế của đối tác; file gửi qua email che thông tin cá nhân người mua (RK-14).
Phê duyệt nội bộ
16. Tạo yêu cầu:

- Người yêu cầu là GooPay System.
- Dùng quy trình riêng của đối tác trước, quy trình chung sau.
- Mỗi kỳ chỉ một yêu cầu đang mở (RK-08).
- Không có quy trình phù hợp → kỳ quyết toán ở Nháp, STL_003.

17. Màn duyệt chỉ xem. Bấm Duyệt mở popup nêu đối tác, kỳ, số tiền thanh toán, tổng phí, bước tiếp theo và kênh gửi.
18. Từ chối bắt buộc lý do (STL_004). Kỳ quyết toán chuyển Bị từ chối, giao dịch được nhả khoá.
19. Không tự duyệt; quá SLA chỉ gửi nhắc.
20. Người duyệt:

- Phải thuộc phòng ban của bước; tài khoản hệ thống không được duyệt.
- Một người không duyệt hai bước của cùng yêu cầu (APV_004).

21. Kỳ bị từ chối: OPS tra soát, Lập lại kỳ quyết toán → tạo vN+1 đi lại từ Bước 1; vN chuyển Đã thay thế.
22. Bước phòng ban cuối duyệt xong → chuyển sang ST-3.

#### Acceptance Criteria

- AC1

- Given DIBEE đi kỳ ngày và ngày 03/11 đã chốt
- When job chạy
- Then tạo kỳ quyết toán STL-DIBEE-20261103-v1 ở Chờ phòng ban duyệt và một yêu cầu phê duyệt có Người yêu cầu GooPay System.
- AC2

- Given kỳ quyết toán ngày 29/10 của DIBEE: 85.000.000, bậc phí 0,10%, thuế GTGT 10% chưa gồm, không có hoàn tiền
- When xem Tổng hợp quyết toán
- Then 7 dòng lần lượt là 85.000.000 / 0 / 85.000.000 / 85.000 / 8.500 / 93.500 / 84.906.500.
- AC3

- Given tuần 02/11–08/11: thu 520.000.000, hoàn 2.000.000, phí 520.000, thuế 52.000
- When lập kỳ quyết toán
- Then số đề nghị = 517.428.000.
- AC4

- Given một giao dịch 182.280đ, phí 0,10%, thuế 10%, ROUND, TRANSACTION
- When tính phí
- Then phí chưa thuế 183, thuế 18, tổng 201.
- AC5

- Given phí cố định 1.650 đã gồm thuế 10%
- When tính phí
- Then phí chưa thuế 1.500, thuế 150.
- AC6

- Given thu 1.000.000, hoàn 4.000.000
- When lập kỳ quyết toán
- Then số đề nghị bằng 0 và kỳ quyết toán hiện dòng phần âm 3.001.100.
- AC7

- Given kỳ quyết toán của kỳ đã được lập
- When job chạy lại cho cùng kỳ
- Then không tạo kỳ quyết toán hoặc yêu cầu trùng.
- AC8

- Given có giao dịch đã thuộc một kỳ quyết toán khác còn hiệu lực
- When lập kỳ quyết toán
- Then không lập và báo STL_008.
- AC9

- Given biểu phí LIVE thiếu vat
- When lập kỳ quyết toán
- Then kỳ quyết toán ở Nháp và báo STL_002.
- AC10

- Given kỳ quyết toán đã lập
- When OPS Reload một giao dịch trong kỳ quyết toán
- Then thao tác bị chặn.
- AC11

- Given kỳ quyết toán đang ở Bước 1
- When OPS bấm Duyệt và Xác nhận ở popup
- Then yêu cầu chuyển sang Bước 2.
- AC12

- Given người đã duyệt Bước 1
- When duyệt Bước 2 của cùng yêu cầu
- Then báo APV_004.
- AC13

- Given bấm Từ chối mà không nhập lý do
- When gửi
- Then báo STL_004.
- AC14

- Given kỳ quyết toán Bị từ chối
- When OPS bấm Lập lại kỳ quyết toán
- Then có kỳ quyết toán vN+1 ở Chờ phòng ban duyệt; vN chuyển Đã thay thế.

#### UI/UX

- Userflow 01.
- Màn 4, Màn 5, Màn 6, Màn 12.

#### Technical Impact

- Job trên System task schedule, engine công thức, Reconciliation DB.
- Biểu phí RECON_FEE_CONFIG (GP2-4807); approval-service; Quản lý yêu cầu phê duyệt.
- Technical Design: TBD – Dev/Tech to define.

#### Data Impact

- Kỳ quyết toán, bản chụp số liệu, liên kết giao dịch–kỳ quyết toán, dòng phí, yêu cầu phê duyệt (danh mục trường ở PRD 4.13.1, 4.13.2).

#### Dependency

- GP2 - 5193
- Pipeline đối soát UC01–UC09.
- GP2-4537 Fields thay thế, để email nội bộ có dữ liệu kỳ quyết toán.

PRD:https://goopay.atlassian.net/wiki/spaces/PT/pages/edit-v2/505184458
READY FOR DEVELOPMENT

### Acceptance Criteria
- AC1

- Given DIBEE đi kỳ ngày và ngày 03/11 đã chốt
- When job chạy
- Then tạo kỳ quyết toán STL-DIBEE-20261103-v1 ở Chờ phòng ban duyệt và một yêu cầu phê duyệt có Người yêu cầu GooPay System.
- AC2

- Given kỳ quyết toán ngày 29/10 của DIBEE: 85.000.000, bậc phí 0,10%, thuế GTGT 10% chưa gồm, không có hoàn tiền
- When xem Tổng hợp quyết toán
- Then 7 dòng lần lượt là 85.000.000 / 0 / 85.000.000 / 85.000 / 8.500 / 93.500 / 84.906.500.
- AC3

- Given tuần 02/11–08/11: thu 520.000.000, hoàn 2.000.000, phí 520.000, thuế 52.000
- When lập kỳ quyết toán
- Then số đề nghị = 517.428.000.
- AC4

- Given một giao dịch 182.280đ, phí 0,10%, thuế 10%, ROUND, TRANSACTION
- When tính phí
- Then phí chưa thuế 183, thuế 18, tổng 201.
- AC5

- Given phí cố định 1.650 đã gồm thuế 10%
- When tính phí
- Then phí chưa thuế 1.500, thuế 150.
- AC6

- Given thu 1.000.000, hoàn 4.000.000
- When lập kỳ quyết toán
- Then số đề nghị bằng 0 và kỳ quyết toán hiện dòng phần âm 3.001.100.
- AC7

- Given kỳ quyết toán của kỳ đã được lập
- When job chạy lại cho cùng kỳ
- Then không tạo kỳ quyết toán hoặc yêu cầu trùng.
- AC8

- Given có giao dịch đã thuộc một kỳ quyết toán khác còn hiệu lực
- When lập kỳ quyết toán
- Then không lập và báo STL_008.
- AC9

- Given biểu phí LIVE thiếu vat
- When lập kỳ quyết toán
- Then kỳ quyết toán ở Nháp và báo STL_002.
- AC10

- Given kỳ quyết toán đã lập
- When OPS Reload một giao dịch trong kỳ quyết toán
- Then thao tác bị chặn.
- AC11

- Given kỳ quyết toán đang ở Bước 1
- When OPS bấm Duyệt và Xác nhận ở popup
- Then yêu cầu chuyển sang Bước 2.
- AC12

- Given người đã duyệt Bước 1
- When duyệt Bước 2 của cùng yêu cầu
- Then báo APV_004.
- AC13

- Given bấm Từ chối mà không nhập lý do
- When gửi
- Then báo STL_004.
- AC14

- Given kỳ quyết toán Bị từ chối
- When OPS bấm Lập lại kỳ quyết toán
- Then có kỳ quyết toán vN+1 ở Chờ phòng ban duyệt; vN chuyển Đã thay thế.

### Comments
- [2026-11-06T15:09:31.987+0700] Võ Đắc Lực: @Trọng Trương Minh hiện tại vat đang được config trong fee config, e check lại giúp e vat trong tính toán đối soát với fee config đang như nào nha a
- [2026-11-06T15:52:43.814+0700] Trọng Trương Minh: Hi@Võ Đắc Lực em,  - Anh xác nhận lại về phần tính phí tạm tính trên ngày hiện tại mình không tính trên từng giao dịch → Mà đến kì quyết toán → Luồng vận hành mới tính VAT trên tổng số giao dịch hiện có nha em
- [2026-11-16T13:42:26.128+0700] GooPay Technical Team: luc vo mentioned this issue in commit 07730ae7 of GooPay Services / approval-service on branch feat/GP2-5241: https://goopay.atlassian.net/browse/GP2-5194#icft=GP2-5194https://goopay.atlassian.net/browse/GP2-5241#icft=GP2-5241feat(recon-fee-config): add RECON_FEE_CONFIG constants and validation logic
- [2026-11-17T18:01:17.073+0700] GooPay Technical Team: truong.tran mentioned this issue in merge request !277 of GooPay Services / approval-service on branch feat/GP2-5241: Resolve https://goopay.atlassian.net/browse/GP2-5241#icft=GP2-5241 "Feat/"
- [2026-11-17T22:52:46.064+0700] GooPay Technical Team: truong.tran mentioned this issue in merge request !278 of GooPay Services / approval-service on branch cherry-pick-b7e378ca: #patch https://goopay.atlassian.net/browse/GP2-5241#icft=GP2-5241
- [2026-11-17T22:52:46.208+0700] GooPay Technical Team: truong.tran mentioned this issue in commit 1bd91d4b of GooPay Services / approval-service on branch cherry-pick-b7e378ca: #patch https://goopay.atlassian.net/browse/GP2-5241#icft=GP2-5241 (cherry picked from commit b7e378cabd007c481b1fc3c42b49e87e9fd0fe76) 07730ae7 https://goopay.atlassian.net/browse/GP2-5194#icft=GP2-5194https://goopay.atlassian.net/browse/GP2-5241#icft=GP2-5241feat(recon-fee-config): add RECON_FEE_CONFIG constants and validation logic a5efac1b https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5265#icft=GP2-5265 feat: implement partner reconciliation email handling and validation logic 724a0aef https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5265#icft=GP2-5265 feat: introduce ReconPartnerActOnStepEnabled flag and... ab0a9dfa https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5265#icft=GP2-5265 refactor: update EXTERNAL step validation logic to allow... 596517e1 https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5265#icft=GP2-5265 refactor: enhance EXTERNAL step handling by allowing... 5d2921b1 https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5265#icft=GP2-5265 fix: improve error handling in ActOnStep by... 598efc7c https://goopay.atlassian.net/browse/GP2-5193#icft=GP2-5193https://goopay.atlassian.net/browse/GP2-5265#icft=GP2-5265 refactor: enhance partner step validation and email handling logic Co-authored-by: luc vo <[MASKED-EMAIL]>
- [2026-11-18T17:16:16.500+0700] GooPay Technical Team: luc vo mentioned this issue in commit 115581e6 of GooPay Services / config-service on branch feat/GP2-4913: https://goopay.atlassian.net/browse/GP2-5194#icft=GP2-5194https://goopay.atlassian.net/browse/GP2-5241#icft=GP2-5241 feat(recon-fee-config): enhance validation logic for tiers and schedules
- [2026-11-18T17:24:34.306+0700] GooPay Technical Team: luc vo mentioned this issue in commit 0832c8e7 of GooPay Services / config-service on branch feat/GP2-4913: https://goopay.atlassian.net/browse/GP2-5194#icft=GP2-5194https://goopay.atlassian.net/browse/GP2-5241#icft=GP2-5241 fix(recon-fee-config): update RECON_FEE_CONFIG_INVALID code and enhance tier validation logic
- [2026-11-19T09:46:35.299+0700] GooPay Technical Team: luc vo mentioned this issue in commit 6efbc8a9 of GooPay Services / config-service on branch feat/GP2-4913: https://goopay.atlassian.net/browse/GP2-5194#icft=GP2-5194https://goopay.atlassian.net/browse/GP2-5241#icft=GP2-5241 fix(recon-fee-config): improve validation for effective dates and enhance handling of zero time
- [2026-11-19T13:14:12.215+0700] GooPay Technical Team: luc vo mentioned this issue in commit cef32cb0 of GooPay Services / config-service: https://goopay.atlassian.net/browse/GP2-5194#icft=GP2-5194https://goopay.atlassian.net/browse/GP2-5241#icft=GP2-5241 fix(recon-fee-config): improve validation for effective dates and enhance handling of zero time
- [2026-11-19T13:14:12.220+0700] GooPay Technical Team: luc vo mentioned this issue in commit 0821db43 of GooPay Services / config-service: https://goopay.atlassian.net/browse/GP2-5194#icft=GP2-5194https://goopay.atlassian.net/browse/GP2-5241#icft=GP2-5241 feat(recon-fee-config): enhance validation logic for tiers and schedules
- [2026-11-19T13:14:12.504+0700] GooPay Technical Team: luc vo mentioned this issue in commit 6c5d9e3c of GooPay Services / config-service: https://goopay.atlassian.net/browse/GP2-5194#icft=GP2-5194https://goopay.atlassian.net/browse/GP2-5241#icft=GP2-5241 fix(recon-fee-config): update RECON_FEE_CONFIG_INVALID code and enhance tier validation logic
- [2026-11-19T13:14:29.170+0700] GooPay Technical Team: luc vo mentioned this issue in merge request !98 of GooPay Services / config-service on branch feat/GP2-4913-testing: https://goopay.atlassian.net/browse/GP2-5194#icft=GP2-5194https://goopay.atlassian.net/browse/GP2-5241#icft=GP2-5241 fix(recon-fee-config): update RECON_FEE_CONFIG_INVALID...
- [2026-11-19T13:18:19.834+0700] GooPay Technical Team: canh.lam mentioned this issue in commit 31febcef of GooPay Services / config-service: https://goopay.atlassian.net/browse/GP2-5194#icft=GP2-5194https://goopay.atlassian.net/browse/GP2-5241#icft=GP2-5241 fix(recon-fee-config): update RECON_FEE_CONFIG_INVALID...
- [2026-11-19T13:18:20.809+0700] GooPay Technical Team: canh.lam mentioned this issue in commit 75c54057 of GooPay Services / config-service on branch testing-1.5.0: Merge branch 'feat/GP2-4913-testing' into 'testing-1.5.0' https://goopay.atlassian.net/browse/GP2-5194#icft=GP2-5194https://goopay.atlassian.net/browse/GP2-5241#icft=GP2-5241 fix(recon-fee-config): update RECON_FEE_CONFIG_INVALID... See merge request goopay-services/config-service!98

### Changelog
- [2026-11-19T17:08:56.122+0700] link: '' -> 'This work item blocks GP2-5635'
- [2026-11-19T17:08:23.609+0700] resolution: 'Done' -> "Won't Do"
- [2026-11-19T17:08:20.336+0700] resolution: '' -> 'Done'
- [2026-11-19T17:08:20.336+0700] status: 'To Do' -> 'Done'
- [2026-11-19T13:18:21.260+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - Merge branch \'feat/GP2-4913-testing\' into \'tes'
- [2026-11-19T13:18:20.378+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5194][GP2-5241] fix(recon-fee-config): up'
- [2026-11-19T13:14:29.588+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - [GP2-5194][GP2-5241] fix(recon-fee-conf'
- [2026-11-19T13:14:12.906+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5194][GP2-5241] fix(recon-fee-config): up'
- [2026-11-19T13:14:12.790+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5194][GP2-5241] feat(recon-fee-config): e'
- [2026-11-19T13:14:12.668+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5194][GP2-5241] fix(recon-fee-config): im'
- [2026-11-19T09:46:35.745+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5194][GP2-5241] fix(recon-fee-config): im'
- [2026-11-18T17:24:35.087+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5194][GP2-5241] fix(recon-fee-config): up'
- [2026-11-18T17:16:17.304+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5194][GP2-5241] feat(recon-fee-config): e'
- [2026-11-17T22:52:46.616+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - #patch GP2-5241 (Web Link)"'
- [2026-11-17T22:52:46.479+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - #patch GP2-5241 (Web Link)"'
- [2026-11-17T18:01:17.529+0700] remoteworkitemlink: '' -> 'This work item links to "Merge request - Resolve GP2-5241 "Feat/" (Web Link)"'
- [2026-11-16T13:42:26.635+0700] remoteworkitemlink: '' -> 'This work item links to "Commit - [GP2-5194][GP2-5241]feat(recon-fee-config): ad'
- [2026-11-09T14:52:40.638+0700] sprint: 'GP2 Sprint 52' -> ''
- [2026-11-06T16:53:47.469+0700] story points: '28' -> '26'
- [2026-11-06T16:51:00.956+0700] story points: '25' -> '28'
- [2026-11-06T16:50:34.770+0700] story points: '20' -> '25'
- [2026-11-06T16:50:13.352+0700] story points: '18' -> '20'
- [2026-11-06T16:49:47.672+0700] story points: '15' -> '18'
- [2026-11-06T16:49:28.167+0700] story points: '10' -> '15'
- [2026-11-06T16:48:58.304+0700] story points: '5' -> '10'
- [2026-11-06T16:48:30.175+0700] story points: '' -> '5'
- [2026-11-06T13:14:21.329+0700] description: 'h4. User Story (Userflow 01)\n\nLà OPS / Kế toán, tôi muốn khi kỳ đã chốt, hệ thốn' -> 'h4. User Story (Userflow 01)\n\nLà OPS / Kế toán, tôi muốn khi kỳ đã chốt, hệ thốn'
- [2026-11-06T13:12:19.310+0700] summary: 'Luồng lập gói(kì đối soát) và phê duyệt nội bộ ' -> 'Luồng lập kỳ quyết toán và phê duyệt nội bộ '
- [2026-11-06T13:07:22.644+0700] assignee: 'Lê Hải Thanh' -> 'Lâm Văn Cảnh'

## GP2-5195 — Luồng đối tác xác nhận đến Chờ quyết toán 
- type: story | status: Done | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-11-19T17:14:49.115+0700
- links: blocks GP2-5639

### Description
#### User Story (Userflow 02)
Là đối tác, tôi muốn nhận Gói quyết toán và xác nhận hoặc báo sai lệch qua Email hoặc Merchant Portal, để chốt số với GooPay một lần. Là OPS, tôi muốn gói hết hạn hoặc phản hồi không rõ được xử lý đúng quy tắc, để không gói nào bị treo.

#### Scope
In Scope

- Gửi gói (xác nhận hoặc chỉ thông báo) qua Email và Portal.
- Đối tác xác nhận hoặc báo sai lệch; đọc email trả lời; kênh nào trước thì được ghi nhận.
- Hạn phản hồi theo giờ làm việc, nhắc hạn, tự động xác nhận.
- OPS ghi nhận gói Đã phản hồi, Quá hạn, Đối tác báo sai lệch.
- Email gửi đối tác và field email.
Out of Scope

- Chi tiền: S53.

#### Business Rules

1. Sau bước phòng ban cuối:

- Yêu cầu đối tác xác nhận = Không → gửi email thông báo kèm báo cáo, gói chuyển Chờ quyết toán.
- Yêu cầu đối tác xác nhận = Có → gửi đối tác, gói chuyển Chờ đối tác xác nhận.
2. Kênh gửi:

- Email luôn được gửi, từ hộp thư kênh Mail đối soát, đến To/CC; tiêu đề có mã gói.
- Kênh Portal tự bật khi đối tác có tài khoản Merchant Portal đang hoạt động.
3. Nội dung email:

- Dùng field ở PRD 4.13.4 ({reportCode}, {settlementAmount}, {vatAmount}, {confirmDeadline}…).
- Bắt buộc ghi: hạn phản hồi; quá hạn chưa phản hồi thì GooPay vẫn tạm tính phí; sai lệch báo sau hạn vẫn được tính lại hoặc điều chỉnh vào cuối tháng; quy tắc mật khẩu file.
4. Trên Portal: Xác nhận, hoặc Báo sai lệch (lý do bắt buộc, MP_001).
5. Qua Email:

- Dòng đầu email trả lời có từ khoá “xác nhận” hoặc “sai lệch”.
- Không có từ khoá, có cả hai, hoặc người gửi ngoài To/CC → gói chuyển Đã phản hồi, Telegram OPS.
6. Kênh nào phản hồi trước thì được ghi nhận:

- Kênh còn lại hiện “Đã được xác nhận”, không cho thao tác.
- Email đến sau chỉ ghi lịch sử.
7. Email chỉ tự ghi nhận khi người gửi qua kiểm tra SPF/DKIM. Chưa có kiểm tra thì mọi xác nhận qua email gửi Telegram cho OPS soát (RK-13).
8. Hạn phản hồi:

- Hạn = thời điểm gửi thành công + thời hạn phản hồi (cấu hình chung).
- Chỉ đếm giờ làm việc, trừ cuối tuần và ngày lễ; mốc giờ theo GMT+7.
- Gửi email Nhắc hạn trước khi hết hạn.
9. Khi hết hạn:

- Tự động xác nhận = Có → gói chuyển Tự động xác nhận, rồi Chờ quyết toán.
- Tự động xác nhận = Không → gói chuyển Quá hạn, nhắc lặp lại, Telegram OPS.
- Gói đang ở Đã phản hồi thì không tự xác nhận.
10. OPS xử lý:

- Gói Đã phản hồi hoặc Quá hạn: Ghi nhận Xác nhận hoặc Sai lệch, bằng chứng bắt buộc (STL_004).
- Gói Đối tác báo sai lệch: tra soát, Lập lại gói thành vN+1; vN+1 đi lại từ Bước 1 của ST-2.
11. Lỗi và trường hợp trễ:

- Gửi email lỗi → gói chuyển Gửi lỗi, OPS gửi lại.
- Sai lệch báo sau khi gói đã tự động xác nhận → ghi Phản hồi trễ, Telegram OPS.
- Trạng thái gói đã đổi bởi người khác → STL_005.

#### Acceptance Criteria

- AC1

- Given gói đang Chờ đối tác xác nhận
- When đối tác Xác nhận trên Portal
- Then gói chuyển Chờ quyết toán; email trả lời đến sau chỉ ghi lịch sử.
- AC2

- Given đối tác trả lời email với dòng đầu “xác nhận”
- When hệ thống đọc email
- Then gói chuyển Chờ quyết toán; Portal hiện “Đã được xác nhận”.
- AC3

- Given email trả lời không có từ khoá
- When hệ thống đọc email
- Then gói chuyển Đã phản hồi và gửi Telegram cho OPS.
- AC4

- Given đối tác Báo sai lệch trên Portal mà không nhập lý do
- When gửi
- Then báo MP_001.
- AC5

- Given gói được gửi gần cuối giờ làm việc ngày thứ Sáu
- When tính hạn phản hồi
- Then phần giờ còn lại tính tiếp từ ngày làm việc kế tiếp.
- AC6

- Given gói hết hạn phản hồi
- When Tự động xác nhận = Có
- Then gói chuyển Tự động xác nhận rồi Chờ quyết toán; nếu = Không thì chuyển Quá hạn và gửi Telegram cho OPS.
- AC7

- Given Yêu cầu đối tác xác nhận = Không
- When bước phòng ban cuối duyệt
- Then gói chuyển Chờ quyết toán và đối tác nhận email thông báo.
- AC8

- Given email gửi đối tác của gói DIBEE ngày 29/10
- When đối tác mở email
- Then email có mã gói, số tiền thanh toán 84.906.500, thuế GTGT 8.500 và hạn phản hồi.
- AC9

- Given gói Quá hạn
- When OPS Ghi nhận Xác nhận kèm bằng chứng
- Then gói chuyển Chờ quyết toán; thiếu bằng chứng thì báo STL_004.
- AC10

- Given gói Đối tác báo sai lệch
- When OPS bấm Lập lại gói
- Then có gói vN+1 ở Chờ phòng ban duyệt.

#### UI/UX

- Userflow 02 (02_doi_tac_xac_nhan).
- Màn 7, Màn 8, Màn 9; nút Xử lý ở Màn 4.

#### Technical Impact

- Merchant Portal, hộp thư kênh Mail đối soát (GP2-4532), Email Template, System task schedule, Telegram.
- Technical Design: TBD – Dev/Tech to define.

#### Dependency

- GP2-5194
- GP2-4537 Fields thay thế. Dự phòng: đợt 1 chạy Portal, hoặc template tĩnh và tắt tự động xác nhận.

PRD:https://goopay.atlassian.net/wiki/spaces/PT/pages/edit-v2/505184458

READY FOR DEVELOPMENT

### Acceptance Criteria
- AC1

- Given gói đang Chờ đối tác xác nhận
- When đối tác Xác nhận trên Portal
- Then gói chuyển Chờ quyết toán; email trả lời đến sau chỉ ghi lịch sử.
- AC2

- Given đối tác trả lời email với dòng đầu “xác nhận”
- When hệ thống đọc email
- Then gói chuyển Chờ quyết toán; Portal hiện “Đã được xác nhận”.
- AC3

- Given email trả lời không có từ khoá
- When hệ thống đọc email
- Then gói chuyển Đã phản hồi và gửi Telegram cho OPS.
- AC4

- Given đối tác Báo sai lệch trên Portal mà không nhập lý do
- When gửi
- Then báo MP_001.
- AC5

- Given gói được gửi gần cuối giờ làm việc ngày thứ Sáu
- When tính hạn phản hồi
- Then phần giờ còn lại tính tiếp từ ngày làm việc kế tiếp.
- AC6

- Given gói hết hạn phản hồi
- When Tự động xác nhận = Có
- Then gói chuyển Tự động xác nhận rồi Chờ quyết toán; nếu = Không thì chuyển Quá hạn và gửi Telegram cho OPS.
- AC7

- Given Yêu cầu đối tác xác nhận = Không
- When bước phòng ban cuối duyệt
- Then gói chuyển Chờ quyết toán và đối tác nhận email thông báo.
- AC8

- Given email gửi đối tác của gói DIBEE ngày 29/10
- When đối tác mở email
- Then email có mã gói, số tiền thanh toán 84.906.500, thuế GTGT 8.500 và hạn phản hồi.
- AC9

- Given gói Quá hạn
- When OPS Ghi nhận Xác nhận kèm bằng chứng
- Then gói chuyển Chờ quyết toán; thiếu bằng chứng thì báo STL_004.
- AC10

- Given gói Đối tác báo sai lệch
- When OPS bấm Lập lại gói
- Then có gói vN+1 ở Chờ phòng ban duyệt.

### Changelog
- [2026-11-19T17:14:49.115+0700] link: '' -> 'This work item blocks GP2-5639'
- [2026-11-19T17:14:30.912+0700] resolution: 'Done' -> "Won't Do"
- [2026-11-19T17:14:27.485+0700] resolution: '' -> 'Done'
- [2026-11-19T17:14:27.485+0700] status: 'To Do' -> 'Done'
- [2026-11-09T14:53:41.098+0700] sprint: 'GP2 Sprint 52' -> ''
- [2026-11-06T17:16:50.882+0700] story points: '34' -> '29'
- [2026-11-06T17:15:45.603+0700] story points: '31' -> '34'
- [2026-11-06T17:15:21.337+0700] story points: '26' -> '31'
- [2026-11-06T17:15:02.858+0700] story points: '21' -> '26'
- [2026-11-06T17:14:37.017+0700] story points: '16' -> '21'
- [2026-11-06T17:14:19.363+0700] story points: '13' -> '16'
- [2026-11-06T17:13:52.829+0700] story points: '10' -> '13'
- [2026-11-06T17:13:35.634+0700] story points: '5' -> '10'
- [2026-11-06T17:13:08.144+0700] story points: '' -> '5'
- [2026-11-06T16:57:45.904+0700] description: 'h4. User Story (Userflow 02)\n\nĐối tác nhận Kỳ đối soát quyết toán và xác nhận ho' -> 'h4. User Story (Userflow 02)\n\nLà *đối tác*, tôi muốn *nhận Gói quyết toán và xác'
- [2026-11-06T13:21:14.881+0700] description: 'h4. User Story (Userflow 02)\n\nLà *đối tác*, tôi muốn *nhận Gói quyết toán và xác' -> 'h4. User Story (Userflow 02)\n\nĐối tác nhận Kỳ đối soát quyết toán và xác nhận ho'
- [2026-11-06T13:06:58.934+0700] assignee: 'Lê Hải Thanh' -> 'Lâm Văn Cảnh'

## GP2-5635 — Luồng lập Bảng kê đối soát và phê duyệt nội bộ
- type: story | status: In Progress | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-11-23T16:16:59.804+0700
- links: is blocked by GP2-5194

### Description
#### User Story
Là OPS / Kế toán, tôi muốn hệ thống tự lập Bảng kê đối soát và file giao dịch đối soát khi kỳ ngày đã chốt, rồi đưa qua các phòng ban quy trình duyệt, để chỉ số liệu đối soát đã được duyệt mới được gửi đến đối tác xác nhận.

#### Scope
In Scope

- Tự động lập Kỳ đối soát cho kỳ ngày; lưu bản chụp số liệu, khoá giao dịch.
- Bảng kê đối soát theo template BIZ; file đính kèm gồm Bảng kê và danh sách giao dịch đối soát.
- Tạo yêu cầu phê duyệt; phòng ban duyệt hoặc từ chối; lập lại, huỷ Kỳ đối soát.
Out of Scope

- Gửi Bảng kê cho đối tác và xử lý phản hồi của đối tác: thuộc story Luồng gửi và đối tác xác nhận Bảng kê đối soát.

#### Business Rules
Lập Kỳ đối soát

1. Một Kỳ đối soát ứng với 1 đối tác × 1 ngày × 1 chiều phí.
2. Mã biên bản đối soát gồm: mã đối tác, ngày đầu kỳ (năm-tháng-ngày viết liền) và số phiên bản. Ví dụ: DIBEE-20261103-v1.
3. Hệ thống lập Kỳ đối soát khi ngày đã chốt, với đối tác đang bật Gửi báo cáo và có biểu phí đang áp dụng.
4. Giao dịch được xếp vào kỳ theo ngày đối soát mà giao dịch chuyển sang trạng thái đã khớp, không theo ngày tạo giao dịch.
5. Mỗi giao dịch chỉ thuộc một Kỳ đối soát còn hiệu lực. Nếu có giao dịch đã thuộc kỳ khác còn hiệu lực thì không lập kỳ và báo lỗi trùng giao dịch.
6. Giao dịch bị khoá từ lúc vào kỳ: không Reload, không cập nhật lệnh xử lý.
7. Các trường hợp không lập được:

- Ngày chưa chốt → không lập kỳ, gửi Telegram cho OPS.
- Còn giao dịch chưa có biểu phí → Kỳ đối soát ở trạng thái Nháp, gửi Telegram cho OPS.
- Không có quy trình phê duyệt phù hợp → Kỳ đối soát ở trạng thái Nháp, gửi Telegram cho OPS.
8. Hệ thống chạy lại cho cùng một ngày không tạo kỳ hoặc yêu cầu phê duyệt trùng.
Bảng kê đối soát

1. Tiêu đề, phụ đề và phần thông tin đầu trang theo template BIZ: Kỳ, Đơn vị tiền tệ VND, Mã đối tác, Tên đối tác, Mã biên bản đối soát, Kỳ đối soát.
2. Các cột: STT | Khoản mục | Số lượng GD | [A] Giá trị | Mức phí tạm tính | [B] Phí tạm tính (chưa VAT) | [A] − [B] | Ghi chú.
3. Mỗi dòng là một tài khoản merchant × một dịch vụ có phát sinh giao dịch trong kỳ.
4. Phí tạm tính là phí chưa VAT; kỳ ngày không tính VAT.
5. Dòng hoàn tiền ghi số dương và được trừ khi cộng tổng. Phí của dòng hoàn tiền tính theo chính sách phí khi hoàn tiền được khai báo trong biểu phí của đối tác.
6. Dòng TỔNG CỘNG:

- Số lượng GD: cộng tất cả các dòng.
- [A], [B], [A] − [B]: cộng các dòng phát sinh, trừ các dòng hoàn tiền.
- Cột Mức phí để trống.
7. Số liệu, tên cột, cách tính và chiều cộng/trừ của từng dòng do hệ thống định nghĩa và tính. File template chỉ quy định bố cục và định dạng; sửa file template không làm thay đổi số liệu.
8. File đính kèm .xlsx:

- Sheet Bảng kê và sheet Data (danh sách giao dịch đối soát).
- Chỉ chứa giá trị, không chứa công thức Excel.
- Mật khẩu mở file là 4 số cuối mã số thuế của đối tác.
- Che thông tin cá nhân của người mua.
Phê duyệt nội bộ

1. Tạo yêu cầu phê duyệt:

- Người yêu cầu là GooPay System.
- Ưu tiên quy trình riêng của đối tác; không có thì dùng quy trình chung.
- Mỗi Kỳ đối soát chỉ có một yêu cầu phê duyệt đang xử lý.
2. Màn chi tiết yêu cầu chỉ xem, gồm tab Bảng kê đối soát, Danh sách giao dịch và Lịch sử.
3. Bấm Duyệt mở popup xác nhận, hiển thị: đối tác, kỳ, tổng [A] − [B], tổng phí, bước tiếp theo và kênh gửi.
4. Từ chối bắt buộc nhập lý do. Kỳ đối soát chuyển Bị từ chối và giao dịch được nhả khoá.
5. Người duyệt:

- Không có bước tự duyệt; quá SLA chỉ gửi nhắc.
- Phải thuộc phòng ban của bước đó; tài khoản hệ thống không được duyệt.
- Một người không được duyệt hai bước của cùng một yêu cầu.
6. Kỳ Bị từ chối: OPS tra soát rồi bấm Lập lại → hệ thống tạo phiên bản mới, duyệt lại từ Bước 1; phiên bản cũ chuyển Đã thay thế.
7. Kỳ không cần gửi đối tác: OPS bấm Huỷ kèm lý do → Kỳ đối soát chuyển Đã huỷ, giao dịch được nhả khoá.
8. Bước phòng ban cuối cùng duyệt xong → Kỳ đối soát chuyển sang luồng gửi đối tác xác nhận.

#### Acceptance Criteria

- AC1

- Given DIBEE đối soát theo ngày và ngày 03/11/2026 đã chốt
- When hệ thống chạy lập kỳ
- Then tạo Kỳ đối soát DIBEE-20261103-v1 ở trạng thái Chờ phòng ban duyệt và một yêu cầu phê duyệt có Người yêu cầu là GooPay System.
- AC2

- Given ngày 29/10/2026 DIBEE thu 85.000.000, phí 0,10%, không có hoàn tiền
- When xem Bảng kê
- Then [A] 85.000.000, [B] 85.000, [A] − [B] 84.915.000; không có VAT.
- AC3

- Given trong ngày có Thu hộ 10.000.000 và Hoàn tiền 200.000
- When xem Bảng kê
- Then dòng Hoàn tiền hiện 200.000; TỔNG CỘNG [A] là 9.800.000; cột Mức phí của dòng tổng để trống.
- AC4

- Given Kỳ đối soát của ngày đã được lập
- When hệ thống chạy lại cho cùng ngày
- Then không tạo kỳ hoặc yêu cầu phê duyệt trùng.
- AC5

- Given có giao dịch đã thuộc một Kỳ đối soát khác còn hiệu lực
- When lập kỳ
- Then không lập kỳ và báo lỗi trùng giao dịch.
- AC6

- Given Kỳ đối soát đã lập
- When OPS Reload một giao dịch trong kỳ
- Then thao tác bị chặn.
- AC7

- Given file template bị sửa (thêm cột, đổi công thức trong file)
- When xuất file
- Then số liệu không đổi; file có sheet Bảng kê và sheet Data, không chứa công thức Excel, mở bằng 4 số cuối mã số thuế của đối tác.
- AC8

- Given yêu cầu đang ở Bước 1
- When OPS bấm Duyệt và xác nhận ở popup
- Then yêu cầu chuyển sang Bước 2.
- AC9

- Given người đã duyệt Bước 1
- When người đó duyệt tiếp Bước 2 của cùng yêu cầu
- Then bị chặn và báo đã duyệt một bước của yêu cầu này.
- AC10

- Given bấm Từ chối mà không nhập lý do
- When gửi
- Then báo yêu cầu nhập lý do.
- AC11

- Given Kỳ đối soát Bị từ chối
- When OPS bấm Lập lại
- Then có phiên bản mới ở Chờ phòng ban duyệt; phiên bản cũ chuyển Đã thay thế.
- AC12

- Given Kỳ đối soát Bị từ chối
- When OPS bấm Huỷ kèm lý do
- Then Kỳ đối soát chuyển Đã huỷ, giao dịch được nhả khoá.

#### UI/UX

- Màn Danh sách Kỳ đối soát.
- Màn Chi tiết yêu cầu phê duyệt (tab Bảng kê đối soát, Danh sách giao dịch, Lịch sử).
- Popup Duyệt.
- Bảng kê theo template BIZ.

#### Technical Impact

- Lịch chạy tự động trên System task schedule, Reconciliation DB, approval-service, màn Quản lý yêu cầu phê duyệt.
- Technical Design: TBD – Dev/Tech to define.

#### Data Impact

- Kỳ đối soát, bản chụp số liệu, liên kết giao dịch với Kỳ đối soát, yêu cầu phê duyệt, định nghĩa các dòng/cột của Bảng kê (tên, cách tính, chiều cộng/trừ).

#### Dependency

- Cấu hình đối soát đối tác và quy trình phê duyệt (story Luồng thiết lập, Sprint 52).
- Biểu phí: phí tạm tính chưa VAT, chính sách phí khi hoàn tiền.
- Trường thay thế cho email nội bộ để hiển thị dữ liệu Kỳ đối soát.

#### 
READY FOR DEVELOPMENT

### Acceptance Criteria
- AC1

- Given DIBEE đối soát theo ngày và ngày 03/11/2026 đã chốt
- When hệ thống chạy lập kỳ
- Then tạo Kỳ đối soát DIBEE-20261103-v1 ở trạng thái Chờ phòng ban duyệt và một yêu cầu phê duyệt có Người yêu cầu là GooPay System.
- AC2

- Given ngày 29/10/2026 DIBEE thu 85.000.000, phí 0,10%, không có hoàn tiền
- When xem Bảng kê
- Then [A] 85.000.000, [B] 85.000, [A] − [B] 84.915.000; không có VAT.
- AC3

- Given trong ngày có Thu hộ 10.000.000 và Hoàn tiền 200.000
- When xem Bảng kê
- Then dòng Hoàn tiền hiện 200.000; TỔNG CỘNG [A] là 9.800.000; cột Mức phí của dòng tổng để trống.
- AC4

- Given Kỳ đối soát của ngày đã được lập
- When hệ thống chạy lại cho cùng ngày
- Then không tạo kỳ hoặc yêu cầu phê duyệt trùng.
- AC5

- Given có giao dịch đã thuộc một Kỳ đối soát khác còn hiệu lực
- When lập kỳ
- Then không lập kỳ và báo lỗi trùng giao dịch.
- AC6

- Given Kỳ đối soát đã lập
- When OPS Reload một giao dịch trong kỳ
- Then thao tác bị chặn.
- AC7

- Given file template bị sửa (thêm cột, đổi công thức trong file)
- When xuất file
- Then số liệu không đổi; file có sheet Bảng kê và sheet Data, không chứa công thức Excel, mở bằng 4 số cuối mã số thuế của đối tác.
- AC8

- Given yêu cầu đang ở Bước 1
- When OPS bấm Duyệt và xác nhận ở popup
- Then yêu cầu chuyển sang Bước 2.
- AC9

- Given người đã duyệt Bước 1
- When người đó duyệt tiếp Bước 2 của cùng yêu cầu
- Then bị chặn và báo đã duyệt một bước của yêu cầu này.
- AC10

- Given bấm Từ chối mà không nhập lý do
- When gửi
- Then báo yêu cầu nhập lý do.
- AC11

- Given Kỳ đối soát Bị từ chối
- When OPS bấm Lập lại
- Then có phiên bản mới ở Chờ phòng ban duyệt; phiên bản cũ chuyển Đã thay thế.
- AC12

- Given Kỳ đối soát Bị từ chối
- When OPS bấm Huỷ kèm lý do
- Then Kỳ đối soát chuyển Đã huỷ, giao dịch được nhả khoá.

### Comments
- [2026-11-23T14:37:20.031+0700] GooPay Technical Team: luc vo mentioned this issue in commit 69e4c92a of GooPay Services / auto-reconcile-service on branch feat/GP2-5647: https://goopay.atlassian.net/browse/GP2-5635#icft=GP2-5635https://goopay.atlassian.net/browse/GP2-5647#icft=GP2-5647 feat: Add reconcile period feature with application, handler, and database integration
- [2026-11-23T14:37:57.736+0700] GooPay Technical Team: luc vo mentioned this issue in merge request !54 of GooPay Services / auto-reconcile-service on branch feat/GP2-5647: https://goopay.atlassian.net/browse/GP2-5635#icft=GP2-5635https://goopay.atlassian.net/browse/GP2-5647#icft=GP2-5647 feat: Add reconcile period feature with application,...
- [2026-11-23T15:09:26.315+0700] GooPay Technical Team: luc vo mentioned this issue in commit 119ea7c8 of GooPay Services / auto-reconcile-service on branch feat/GP2-5647: https://goopay.atlassian.net/browse/GP2-5635#icft=GP2-5635https://goopay.atlassian.net/browse/GP2-5647#icft=GP2-5647  feat: Add error handling for period mode mismatch and enhance fake data structures for testing
- [2026-11-23T15:38:21.950+0700] GooPay Technical Team: luc vo mentioned this issue in commit 3d716c71 of GooPay Services / auto-reconcile-service on branch feat/GP2-5647: https://goopay.atlassian.net/browse/GP2-5635#icft=GP2-5635https://goopay.atlassian.net/browse/GP2-5647#icft=GP2-5647 feat: Enhance reconcile period functionality by adding feeDirection parameter to relevant methods and updating tests to ensure proper handling of fee direction in queries
- [2026-11-23T16:16:58.982+0700] GooPay Technical Team: luc vo mentioned this issue in commit 5e0ec062 of GooPay Services / auto-reconcile-service on branch feat/GP2-5647: https://goopay.atlassian.net/browse/GP2-5635#icft=GP2-5635https://goopay.atlassian.net/browse/GP2-5647#icft=GP2-5647 feat: Enhance fee and reconcile period functionalities by adding feeDirection parameter to relevant methods and updating tests for proper handling of fee direction in queries

### Changelog
- [2026-11-23T16:16:59.804+0700] remoteworkitemlink: '' -> 'Commit - [GP2-5635][GP2-5647] feat: Enhance fee and reconcile period functionali'
- [2026-11-23T15:38:22.409+0700] remoteworkitemlink: '' -> 'Commit - [GP2-5635][GP2-5647] feat: Enhance reconcile period functionality by ad'
- [2026-11-23T15:09:26.804+0700] remoteworkitemlink: '' -> 'Commit - [GP2-5635][GP2-5647]  feat: Add error handling for period mode mismatch'
- [2026-11-23T14:37:58.280+0700] remoteworkitemlink: '' -> 'Merge request - [GP2-5635][GP2-5647] feat: Add reconcile period feature with app'
- [2026-11-23T14:37:20.505+0700] remoteworkitemlink: '' -> 'Commit - [GP2-5635][GP2-5647] feat: Add reconcile period feature with applicatio'
- [2026-11-23T10:47:52.034+0700] status: 'To Do' -> 'In Progress'
- [2026-11-20T13:53:55.534+0700] story points: '13' -> '17'
- [2026-11-20T11:35:59.209+0700] story points: '12' -> '13'
- [2026-11-20T10:44:28.746+0700] story points: '11' -> '12'
- [2026-11-20T09:15:49.643+0700] assignee: 'Lâm Văn Cảnh' -> 'Nguyễn Vũ Ngọc Trai'
- [2026-11-20T09:07:02.029+0700] story points: '10' -> '11'
- [2026-11-20T09:07:01.031+0700] story points: '8' -> '10'
- [2026-11-20T09:06:59.682+0700] story points: '' -> '8'
- [2026-11-20T09:06:19.987+0700] assignee: 'Lê Hải Thanh' -> 'Lâm Văn Cảnh'
- [2026-11-19T17:08:56.154+0700] link: '' -> 'This work item is blocked by GP2-5194'
- [2026-11-19T17:08:05.228+0700] issueparentassociation: '' -> 'GP2-2141'
- [2026-11-19T17:07:51.468+0700] assignee: '' -> 'Lê Hải Thanh'
- [2026-11-19T17:07:44.536+0700] sprint: '' -> 'GP2 Sprint 53'

## GP2-5639 — Luồng gửi và đối tác xác nhận Bảng kê đối soát
- type: story | status: To Do | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-11-20T13:54:33.849+0700
- links: is blocked by GP2-5195

### Description
#### User Story
Đối tác, tôi muốn nhận Bảng kê đối soát và file giao dịch, xác nhận hoặc báo sai lệch qua Email hoặc Merchant Portal, để thống nhất số liệu đối soát với GooPay. 
OPS, tôi muốn kỳ hết hạn hoặc phản hồi không rõ được xử lý đúng quy tắc, để không Kỳ đối soát nào bị treo.

#### Scope
In Scope

- Gửi Bảng kê (cần xác nhận hoặc chỉ thông báo) qua Email và Merchant Portal.
- Đối tác xác nhận hoặc báo sai lệch; đọc email trả lời; kênh nào phản hồi trước thì được ghi nhận.
- Hạn phản hồi theo giờ làm việc, nhắc hạn, tự động xác nhận.
- OPS ghi nhận các kỳ Đã phản hồi, Quá hạn, Đối tác báo sai lệch.
- Nội dung email gửi đối tác.

#### Business Rules

1. Sau khi bước phòng ban cuối cùng duyệt:

- Yêu cầu đối tác xác nhận = Không → gửi email thông báo kèm Bảng kê → Kỳ đối soát chuyển Đã xác nhận.
- Yêu cầu đối tác xác nhận = Có → gửi qua Email và Merchant Portal → Kỳ đối soát chuyển Chờ đối tác xác nhận.
2. Kênh gửi:

- Email luôn được gửi từ hộp thư kênh Mail đối soát, đến danh sách To theo cấu hình đối tác.
- CC luôn có [MASKED-EMAIL], cộng thêm danh sách CC theo cấu hình đối tác.
- Tiêu đề email: [Tên viết tắt đối tác-GOOPAY] Đối soát DV [Tên dịch vụ] [Kỳ] – [Mã biên bản đối soát].
- Kênh Merchant Portal tự bật khi đối tác có tài khoản Merchant Portal đang hoạt động.
3. Nội dung email, theo mẫu mail đối soát đang gửi:

- Lời chào: "Kính gửi anh/chị đối tác [Tên công ty đối tác]".
- Câu mở: GOOPAY gửi đối soát số liệu thu hộ, phí dịch vụ [Tên dịch vụ] [Kỳ] (file đính kèm).
- Bảng kê hiển thị dạng bảng trong thân email, không chèn ảnh; số liệu giống file đính kèm.
- Khi cần xác nhận: "Quý đối tác vui lòng kiểm tra số liệu và phản hồi trước [Hạn phản hồi]. Nếu có chênh lệch, điều chỉnh, xin vui lòng phản hồi để kịp thời xử lý. Quá thời gian trên, nếu không nhận được phản hồi thì xem như số liệu trên là đúng."
- Hạn phản hồi hiển thị dạng "giờ:phút ngày ngày/tháng/năm", ví dụ "16:00 ngày 06/10/2026".
- Cách phản hồi: trả lời email với dòng đầu là "xác nhận" hoặc "sai lệch", hoặc phản hồi qua đường dẫn Merchant Portal.
- Quy tắc mật khẩu file; chữ ký bộ phận Đối soát GooPay.
4. Trên Merchant Portal: hiển thị cùng Bảng kê và số liệu với email và file. Đối tác bấm Xác nhận, hoặc Báo sai lệch (bắt buộc nhập lý do, đính kèm file không bắt buộc).
5. Phản hồi qua email:

- Dòng đầu email trả lời có từ khoá "xác nhận" hoặc "sai lệch".
- Không có từ khoá, có cả hai từ khoá, hoặc người gửi không nằm trong To/CC → Kỳ đối soát chuyển Đã phản hồi, gửi Telegram cho OPS.
6. Kênh nào phản hồi trước thì được ghi nhận:

- Kênh còn lại hiện "Đã được xác nhận", không cho thao tác.
- Email đến sau chỉ ghi lịch sử.
7. Email chỉ được tự ghi nhận khi người gửi qua kiểm tra xác thực SPF/DKIM. Chưa có kiểm tra này thì mọi xác nhận qua email đều gửi Telegram để OPS soát lại.
8. Hạn phản hồi:

- Hạn = thời điểm gửi thành công + thời hạn phản hồi trong cấu hình chung.
- Chỉ đếm giờ làm việc, trừ cuối tuần và ngày lễ; theo giờ Việt Nam (GMT+7).
- Gửi email nhắc hạn trước khi hết hạn.
9. Khi hết hạn:

- Tự động xác nhận = Có → Kỳ đối soát chuyển Tự động xác nhận, rồi Đã xác nhận. Chỉ bật được khi hợp đồng có điều khoản tự động xác nhận và lịch làm việc đã khai báo cho kỳ tới.
- Tự động xác nhận = Không → Kỳ đối soát chuyển Quá hạn, nhắc lặp lại, gửi Telegram cho OPS.
- Kỳ đang ở Đã phản hồi thì không tự xác nhận.
10. OPS xử lý:

- Kỳ Đã phản hồi hoặc Quá hạn: OPS ghi nhận Xác nhận hoặc Sai lệch, bắt buộc kèm bằng chứng.
- Kỳ Đối tác báo sai lệch: OPS tra soát, điều chỉnh trên giao dịch gốc, rồi bấm Lập lại → phiên bản mới duyệt lại từ Bước 1 của luồng phê duyệt nội bộ.
11. Lỗi và phản hồi trễ:

- Gửi email lỗi → Kỳ đối soát chuyển Gửi lỗi; OPS bấm Gửi lại.
- Đối tác báo sai lệch sau khi kỳ đã Đã xác nhận → ghi Phản hồi trễ, gửi Telegram cho OPS; OPS điều chỉnh trên giao dịch gốc.
- Trạng thái kỳ đã được người khác thay đổi → báo kỳ đã chuyển trạng thái, yêu cầu tải lại.

#### Acceptance Criteria

- AC1

- Given Kỳ đối soát đang Chờ đối tác xác nhận
- When đối tác bấm Xác nhận trên Merchant Portal
- Then Kỳ đối soát chuyển Đã xác nhận; email trả lời đến sau chỉ ghi lịch sử.
- AC2

- Given đối tác trả lời email với dòng đầu "xác nhận", người gửi nằm trong To/CC và qua kiểm tra SPF/DKIM
- When hệ thống đọc email
- Then Kỳ đối soát chuyển Đã xác nhận; Merchant Portal hiện "Đã được xác nhận".
- AC3

- Given email trả lời không có từ khoá
- When hệ thống đọc email
- Then Kỳ đối soát chuyển Đã phản hồi và gửi Telegram cho OPS.
- AC4

- Given đối tác bấm Báo sai lệch trên Merchant Portal mà không nhập lý do
- When gửi
- Then báo yêu cầu nhập lý do sai lệch.
- AC5

- Given Kỳ đối soát được gửi gần cuối giờ làm việc ngày thứ Sáu
- When tính hạn phản hồi
- Then phần giờ còn lại được tính tiếp từ ngày làm việc kế tiếp.
- AC6

- Given Kỳ đối soát hết hạn phản hồi
- When Tự động xác nhận = Có
- Then chuyển Tự động xác nhận rồi Đã xác nhận; nếu Tự động xác nhận = Không thì chuyển Quá hạn và gửi Telegram cho OPS.
- AC7

- Given Yêu cầu đối tác xác nhận = Không
- When bước phòng ban cuối cùng duyệt
- Then Kỳ đối soát chuyển Đã xác nhận; đối tác nhận email thông báo không có đoạn hạn phản hồi.
- AC8

- Given Bảng kê ngày 29/10/2026 của DIBEE
- When đối tác mở email
- Then tiêu đề có mã biên bản đối soát; CC có “[MASKED-EMAIL]”; bảng trong thân email có [A] 85.000.000, [B] 85.000, [A] − [B] 84.915.000, không có VAT.
- AC9

- Given cấu hình đối tác chỉ có To, không có CC
- When gửi email
- Then CC vẫn có [MASKED-EMAIL].
- AC10

- Given Kỳ đối soát Quá hạn
- When OPS ghi nhận Xác nhận kèm bằng chứng
- Then Kỳ đối soát chuyển Đã xác nhận; thiếu bằng chứng thì báo yêu cầu nhập bằng chứng.
- AC11

- Given Kỳ đối soát Đối tác báo sai lệch
- When OPS điều chỉnh giao dịch gốc và bấm Lập lại
- Then có phiên bản mới ở Chờ phòng ban duyệt.

#### UI/UX

- Merchant Portal: màn Xác nhận Bảng kê đối soát.
- CMS: nút Xử lý trên màn Danh sách Kỳ đối soát.

#### Technical Impact

- Merchant Portal, hộp thư kênh Mail đối soát, Email Template (gửi đối tác, nhắc hạn, kết quả xác nhận), n8n đọc email trả lời, System task schedule, Telegram.
- Technical Design: TBD – Dev/Tech to define.

#### Dependency

- Story Luồng lập Bảng kê đối soát và phê duyệt nội bộ.
- Cấu hình chung đã làm ở Sprint 52: thời hạn phản hồi, lịch làm việc, từ khoá email, Email To/CC của đối tác.
- Trường thay thế cho Email Template: tên viết tắt đối tác, tên công ty đối tác, tên dịch vụ, kỳ, mã biên bản đối soát, bảng Bảng kê, đường dẫn Merchant Portal, hạn phản hồi. Dự phòng: đợt đầu chạy Merchant Portal, hoặc dùng template tĩnh và tắt tự động xác nhận.

#### 
READY FOR DEVELOPMENT

### Acceptance Criteria
- AC1

- Given Kỳ đối soát đang Chờ đối tác xác nhận
- When đối tác bấm Xác nhận trên Merchant Portal
- Then Kỳ đối soát chuyển Đã xác nhận; email trả lời đến sau chỉ ghi lịch sử.
- AC2

- Given đối tác trả lời email với dòng đầu "xác nhận", người gửi nằm trong To/CC và qua kiểm tra SPF/DKIM
- When hệ thống đọc email
- Then Kỳ đối soát chuyển Đã xác nhận; Merchant Portal hiện "Đã được xác nhận".
- AC3

- Given email trả lời không có từ khoá
- When hệ thống đọc email
- Then Kỳ đối soát chuyển Đã phản hồi và gửi Telegram cho OPS.
- AC4

- Given đối tác bấm Báo sai lệch trên Merchant Portal mà không nhập lý do
- When gửi
- Then báo yêu cầu nhập lý do sai lệch.
- AC5

- Given Kỳ đối soát được gửi gần cuối giờ làm việc ngày thứ Sáu
- When tính hạn phản hồi
- Then phần giờ còn lại được tính tiếp từ ngày làm việc kế tiếp.
- AC6

- Given Kỳ đối soát hết hạn phản hồi
- When Tự động xác nhận = Có
- Then chuyển Tự động xác nhận rồi Đã xác nhận; nếu Tự động xác nhận = Không thì chuyển Quá hạn và gửi Telegram cho OPS.
- AC7

- Given Yêu cầu đối tác xác nhận = Không
- When bước phòng ban cuối cùng duyệt
- Then Kỳ đối soát chuyển Đã xác nhận; đối tác nhận email thông báo không có đoạn hạn phản hồi.
- AC8

- Given Bảng kê ngày 29/10/2026 của DIBEE
- When đối tác mở email
- Then tiêu đề có mã biên bản đối soát; CC có “[MASKED-EMAIL]”; bảng trong thân email có [A] 85.000.000, [B] 85.000, [A] − [B] 84.915.000, không có VAT.
- AC9

- Given cấu hình đối tác chỉ có To, không có CC
- When gửi email
- Then CC vẫn có [MASKED-EMAIL].
- AC10

- Given Kỳ đối soát Quá hạn
- When OPS ghi nhận Xác nhận kèm bằng chứng
- Then Kỳ đối soát chuyển Đã xác nhận; thiếu bằng chứng thì báo yêu cầu nhập bằng chứng.
- AC11

- Given Kỳ đối soát Đối tác báo sai lệch
- When OPS điều chỉnh giao dịch gốc và bấm Lập lại
- Then có phiên bản mới ở Chờ phòng ban duyệt.

### Changelog
- [2026-11-20T13:54:33.849+0700] story points: '12' -> '15'
- [2026-11-20T13:54:30.897+0700] story points: '11' -> '12'
- [2026-11-20T11:59:00.583+0700] story points: '13' -> '11'
- [2026-11-20T11:31:55.318+0700] story points: '8' -> '13'
- [2026-11-20T11:19:49.156+0700] story points: '7' -> '8'
- [2026-11-20T09:15:58.491+0700] assignee: 'Lâm Văn Cảnh' -> 'Nguyễn Vũ Ngọc Trai'
- [2026-11-20T09:07:05.393+0700] story points: '5' -> '7'
- [2026-11-20T09:07:04.285+0700] story points: '' -> '5'
- [2026-11-20T09:04:24.389+0700] assignee: 'Lê Hải Thanh' -> 'Lâm Văn Cảnh'
- [2026-11-19T17:14:49.152+0700] link: '' -> 'This work item is blocked by GP2-5195'

## PROD-266 — [PRD] - Xử lí dữ liệu và tiến hành đối soát giao dịch
- type: story | status: Done | priority: Medium | parent: GP2-2141
- labels: - | components: - | updated: 2026-09-16T09:07:36.190+0700
- links: is blocked by GP2-4219; is blocked by GP2-4135; is blocked by GP2-4136

### Description
Master Plan
S47 Matching & Reconciliation: 
Grooming PRD: 24/08/2026

- Cập nhật trạng thái đối soát
- Tạo danh sách giao dịch sai lệch
PRD: https://goopay.atlassian.net/wiki/pages/resumedraft.action?draftId=463863919&draftShareId=58bfd3ae-12ae-4e16-a0a0-d868255d400c 
-----------------
- Tra soát và xử lý sai lệch
- Cập nhật kết quả tra soát

### Acceptance Criteria
(trống)

### Comments
- [2026-08-19T09:27:09.450+0700] Trọng Trương Minh: Tra soát trạng thái Bank: Quản lý yêu cầu phê duyệt  - Processing(Sai lệch): Nhiều mã không xác định được giao dịch lỗi () → Manual tra sổ phụ ngân hàng/ cấp tools query trạng thái ngân hàng  → IPN( Thu hộ),…
- [2026-09-16T09:07:34.123+0700] Trọng Trương Minh: Đã thực hiện grooming và lên story S48

### Changelog
- [2026-09-16T09:07:36.190+0700] resolution: '' -> 'Done'
- [2026-09-16T09:07:36.190+0700] status: 'In Progress' -> 'Done'
- [2026-09-16T09:07:12.634+0700] link: '' -> 'This work item is blocked by GP2-4136'
- [2026-09-16T09:07:12.452+0700] link: '' -> 'This work item is blocked by GP2-4135'
- [2026-09-16T09:07:12.247+0700] link: '' -> 'This work item is blocked by GP2-4219'
- [2026-09-07T09:17:51.655+0700] sprint: 'PROD Sprint 47' -> 'PROD Sprint 47, PROD Sprint 48'
- [2026-08-24T13:25:25.529+0700] description: '[Master Plan|https://docs.google.com/spreadsheets/d/1wudvuij9yrASPhvisq64SWPB81j' -> '[Master Plan|https://docs.google.com/spreadsheets/d/1wudvuij9yrASPhvisq64SWPB81j'
- [2026-08-20T09:47:50.350+0700] description: '[Master Plan|https://docs.google.com/spreadsheets/d/1wudvuij9yrASPhvisq64SWPB81j' -> '[Master Plan|https://docs.google.com/spreadsheets/d/1wudvuij9yrASPhvisq64SWPB81j'
- [2026-08-19T17:30:59.436+0700] attachment: '' -> 'image-[MASKED-PAN].png'
- [2026-08-19T17:30:59.328+0700] attachment: '' -> 'image-[MASKED-PAN].png'
- [2026-08-19T17:30:58.507+0700] attachment: '' -> 'image-[MASKED-PAN].png'
- [2026-08-18T14:48:09.571+0700] duedate: '' -> '2026-08-21 00:00:00.0'
- [2026-08-18T14:48:09.507+0700] description: '' -> '[Master Plan|https://docs.google.com/spreadsheets/d/1wudvuij9yrASPhvisq64SWPB81j'
- [2026-08-18T14:47:06.557+0700] issueparentassociation: '' -> 'GP2-2141'
- [2026-08-18T14:46:36.405+0700] status: 'To Do' -> 'In Progress'

