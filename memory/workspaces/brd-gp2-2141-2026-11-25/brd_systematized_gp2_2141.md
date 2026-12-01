# BRD — Hệ thống Đối soát Tự động & Quyết toán Đối tác (`gp2_2141`)

- **Nguồn:** Jira Epic `GP2-2141` (`key = GP2-2141 OR parent = GP2-2141 OR "Epic Link" = GP2-2141`) | snapshot `snapshot_gp2_2141.json` (`23` tickets) @ `2026-11-25`
- **Review/Audit:** `review_report_gp2_2141.md` verdict `BLOCK` (`S0: 2 | S1: 14 | S2: 9 | S3: 0`)
- **Trạng thái:** DRAFT — chờ User/BA `APPROVE` (Propose-Only; tuyệt đối không ghi ngược Jira)

---

## 1. Mục tiêu & Phạm vi
- **Mục tiêu nghiệp vụ:** Tự động hoá chuỗi đối soát giao dịch đa kênh giữa GooPay và các Đối tác (Ngân hàng, Trung gian thanh toán, Merchant), bao gồm: thu thập dữ liệu thô (`UC01`), chuẩn hoá & kết xuất/nạp dữ liệu (`UC02`, `UC03`, `UC25`), so khớp tự động & phân loại sai lệch (`UC05`, `UC06`, `UC07`), tra soát & cập nhật ngoại lệ đơn lẻ/theo lô/qua Email/sau điều chỉnh bút toán (`UC08`, `UC09`), tính phí đối soát theo biểu phí cấu hình (`ConfigFee`), lập Bảng kê đối soát kỳ ngày gửi đối tác xác nhận và phê duyệt nội bộ. (`Source: GP2-2141`)
- **In scope:**
  - Luồng dữ liệu đầu vào/đầu ra: Email, sFTP (`Goopay out` / `Dibee out`), API, Upload thủ công, DB Data Centralize nội bộ.
  - Động cơ đối soát theo Rule cấu hình được cho nhóm Merchant (Dibee, CTT...) và nhóm Ngân hàng (BIDV, VI, CHIHO...).
  - Quản lý giao dịch sai lệch, cập nhật theo lô, kênh Mail Merchant, Reload sau điều chỉnh bút toán.
  - Cấu hình biểu phí `RECON_FEE_CONFIG` (`SHADOW`/`LIVE`), tính phí giao dịch `MATCHED` và tính lại bậc phí cuối tháng (`fee-recalc-monthly`).
  - Cấu hình kỳ đối soát, công thức chốt số `RECON_SETTLEMENT_CONFIG`, quy trình phê duyệt nội bộ & lập/gửi Bảng kê đối soát kỳ ngày (`GP2-5193`, `GP2-5635`, `GP2-5639`).
- **Out of scope (theo nguồn Jira hiện tại):**
  - Kỳ báo cáo theo **Tuần** (`GP2-5193`, dòng `1563`).
  - Chuyển tiền chi trả thực tế (Disbursement/Payout) sau bước xác nhận quyết toán (`GP2-3798` dòng `516`, `GP2-5635`).
  - Công cụ chat/liên hệ trực tiếp với đối tác Dibee ngoài SFTP/Email/Portal (`GP2-4135` dòng `724`).
  - *(Chờ BA chốt)* Chức năng `Import công nợ` đang mâu thuẫn giữa `In Scope` (`GP2-4807` dòng `1274`) và tiêu đề `OutOfScope` trên `AC17–AC19` (`GP2-4807` dòng `1406`).

---

## 2. Các bên liên quan & Thuật ngữ
| Vai trò / Thuật ngữ | Mô tả | Source |
| :--- | :--- | :--- |
| **OPS (Vận hành đối soát)** | Theo dõi job thu thập/đối soát, tra soát giao dịch `DISCREPANCY`, cập nhật kết quả đơn lẻ/theo lô, bấm `Reload`, duyệt Bước 1 Bảng kê, ghi nhận bằng chứng xác nhận thay đối tác khi quá hạn. | `GP2-3799`, `GP2-4135`, `GP2-4532`, `GP2-5635`, `GP2-5639` |
| **Kế toán (Accounting)** | Quản lý yêu cầu điều chỉnh bút toán gốc, duyệt Bước 2 (tuỳ chọn) trong quy trình phê duyệt nội bộ, hậu kiểm công nợ và số liệu quyết toán. | `GP2-4532`, `GP2-4807`, `GP2-5193`, `GP2-5635` |
| **Admin** | Khai báo biểu phí `RECON_FEE_CONFIG`, công thức chốt số `RECON_SETTLEMENT_CONFIG`, chuyển chế độ `SHADOW ↔ LIVE` và thiết lập quy trình phê duyệt. | `GP2-4807`, `GP2-5193` |
| **Đối tác (Merchant / Bank)** | Cung cấp file đối soát đầu vào hoặc nhận file `Goopay out`; nhận Bảng kê đối soát qua Email / Merchant Portal và thực hiện `Xác nhận` hoặc `Báo sai lệch`. | `GP2-2941`, `GP2-4136`, `GP2-5639` |
| **`External` vs `Internal` Data** | `External`: dữ liệu giao dịch từ phía Ngân hàng/Đối tác đã qua chuẩn hoá; `Internal`: dữ liệu giao dịch nội bộ GooPay đồng bộ từ DB Data Centralize. | `GP2-3042`, `GP2-3436` |
| **`reconcileStatus`** | Trạng thái đối soát của giao dịch (nguồn `GP2-3798` dòng `520` nêu 6 giá trị nhưng mới liệt kê 5: `PENDING`/"Chờ đối soát", `MATCHED`/"Đã khớp", `DISCREPANCY`/"Sai lệch", `PROCESSED`/"Đã xử lý", `SETTLED`/"Đã quyết toán" — thiếu 1 giá trị enum cần BA bổ sung tại `OQ-06`). | `GP2-3798`, `GP2-4532` |
| **`SHADOW` vs `LIVE`** | Chế độ cấu hình biểu phí/công thức chốt số: `SHADOW` tính thử để đối chiếu (không cấn trừ vào quyết toán), `LIVE` áp dụng chính thức từ `effectiveFrom` không hồi tố. | `GP2-4807`, `GP2-5193` |
| **Bảng kê đối soát vs Kỳ quyết toán** | `GP2-5635`/`GP2-5639` định nghĩa **Bảng kê đối soát** kỳ ngày (chưa tính VAT, mã `{partnerCode}-{yyyyMMdd}-v{n}`); trong khi `GP2-5194`/`GP2-5195` (đã đóng `Won't Do`) định nghĩa **Kỳ quyết toán** có VAT (`STL-{partnerCode}-{yyyyMMdd}-v{n}`). Xem `OQ-01` & `OQ-02`. | `GP2-5193`, `GP2-5635`, `GP2-5639` |

---

## 3. Yêu cầu chức năng

### FR-001 — Thu thập dữ liệu đối soát đa kênh vào Raw Data (`UC01`)
- **Source:** `GP2-2941` (REF: `brd_source_gp2_2141.md:60-135`)
- **Priority:** Must
- **Mô tả:** Hệ thống tự động thu thập dữ liệu đối soát từ các đối tác qua 4 kênh (`Email`, `sFTP`, `API`, `Upload thủ công`) theo cấu hình kết nối và lịch chạy riêng của từng nguồn, kiểm tra tính hợp lệ & chống trùng trước khi lưu nguyên trạng vào vùng `Raw Data` kèm metadata phục vụ `UC02`.
- **AC-001.1:** Given nguồn dữ liệu đối tác được cấu hình kết nối (`Email` / `sFTP` / `API` / `Upload thủ công`) và lịch chạy hợp lệ, When đến thời điểm lập lịch, Then hệ thống thu thập dữ liệu và lưu vào `Raw Data` kèm metadata (`nguồn, thời gian nhận, Partner, Service, trạng thái xử lý`).
- **AC-001.2:** Given file hoặc dữ liệu đầu vào đã được thu thập trước đó (trùng tiêu chí kiểm tra `checksum, file name, transaction batch hoặc cấu hình`), When job thu thập chạy lại, Then hệ thống từ chối nạp trùng và ghi nhận log kiểm tra.
- **AC-001.3:** Given quá trình thu thập hoàn tất hoặc gặp lỗi, When kết thúc phiên chạy, Then hệ thống ghi log đầy đủ (`số file, số bản ghi, thành công/thất bại`) và sẵn sàng kích hoạt `UC02`.
- **Ghi chú / Giả định:** `HYPOTHESIS` ở 2 dòng mô tả cũ bị gạch ngang trong changelog (`brd_source_gp2_2141.md:68-69, 122`: cảnh báo Telegram & đồng bộ JSON n8n về CMS Portal) và chưa chốt khoá chống trùng cố định — chờ chốt tại `OQ-07`.

### FR-002 — Cô lập cấu hình Workflow thu thập theo từng Đối tác & Cảnh báo quá giờ Cutoff (`CR UC01`)
- **Source:** `GP2-3799`, `GP2-2941` (REF: `brd_source_gp2_2141.md:571-634`)
- **Priority:** Must
- **Mô tả:** Tách cấu hình `UC01_WORKFLOW_CONFIG` và luồng điều phối thu thập riêng biệt theo từng dịch vụ/đối tác (thay cho 1 workflow chung) để cho phép chỉnh sửa cấu hình hoặc retrigger thủ công phạm vi 1 đối tác bị lỗi mà không ảnh hưởng các đối tác khác, đồng thời gửi cảnh báo khi quá giờ cutoff mà chưa nhận được file đối soát.
- **AC-002.1:** Cutoff của 1 service đã cấu hình (VD `BIDV/CHIHO = 09:30`), when quá giờ cutoff mà chưa nhận được file, hệ thống gửi alert → OPS liên hệ đối tác bổ sung dữ liệu đối soát và thực hiện trigger thu thập lại.
- **AC-002.2:** *(Đề xuất từ mô tả gốc dòng `580-585` — `HYPOTHESIS` chờ duyệt)* Given OPS/Dev cập nhật cấu hình hoặc retrigger thủ công cho 1 đối tác bị lỗi, When thực thi thao tác, Then chỉ workflow của đối tác đó được chạy lại và không làm gián đoạn lịch chạy của các đối tác khác.
- **Ghi chú / Giả định:** `HYPOTHESIS` về phân quyền actor chạy script `scripts/generate-partner-workflows.mjs` (`brd_source_gp2_2141.md:601`) — chờ chốt tại `OQ-08`.

### FR-003 — Ánh xạ (Mapping) và chuẩn hoá dữ liệu đối soát đa nguồn (`UC02`)
- **Source:** `GP2-3083` (REF: `brd_source_gp2_2141.md:355-427`)
- **Priority:** Must
- **Mô tả:** Hệ thống đọc dữ liệu thô từ `Raw Data`, thực hiện kiểm tra trường bắt buộc và ánh xạ/chuẩn hoá dữ liệu từ nhiều định dạng nguồn khác nhau về schema chuẩn thống nhất của hệ thống theo cấu hình `Mapping Rule`, tách biệt bản ghi lỗi để không làm dừng toàn bộ lô dữ liệu hợp lệ.
- **AC-003.1:** Given dữ liệu thô từ nhiều nguồn có cấu hình `Mapping Rule`, When chạy `UC02`, Then hệ thống chuẩn hoá các trường về schema chuẩn (`Date/Time`, `Amount`, `Currency`, `Transaction ID`, `Reference ID`, `Transaction Status`...).
- **AC-003.2:** Given trong lô có bản ghi thiếu trường bắt buộc hoặc sai định dạng chuẩn hoá, When hệ thống validate và xử lý, Then bản ghi lỗi được ghi nhận riêng kèm lý do mà không chặn các bản ghi hợp lệ trong cùng lô.
- **AC-003.3:** Given kết thúc phiên chuẩn hoá, When hoàn tất xử lý, Then hệ thống ghi nhận log kết quả gồm tổng số bản ghi, số thành công và số thất bại.
- **Ghi chú / Giả định:** `HYPOTHESIS` do danh sách trường chuẩn hoá kết thúc bằng dấu `…` (`brd_source_gp2_2141.md:375`) và Description bị sửa 9 ngày sau khi `Done` (`brd_source_gp2_2141.md:405`) — chờ chốt tại `OQ-09`.

### FR-004 — Tạo file dữ liệu đối soát chuẩn hoá lưu lên sFTP/Storage (`UC03`)
- **Source:** `GP2-3082` (REF: `brd_source_gp2_2141.md:272-354`)
- **Priority:** Must
- **Mô tả:** Hệ thống tự động kết xuất file dữ liệu đối soát từ tập dữ liệu đã chuẩn hoá theo định dạng (`CSV`, `TXT`, `Excel`) và quy tắc đặt tên của từng Partner + kỳ đối soát, lưu trữ lên thư mục sFTP hoặc Storage cấu hình và ghi nhận trạng thái/log kiểm toán.
- **AC-004.1:** Given dữ liệu đã chuẩn hoá của Partner và cấu hình định dạng thuộc `CSV`, `TXT` hoặc `Excel`, When chạy `UC03`, Then hệ thống sinh file đúng quy tắc đặt tên theo Partner + kỳ đối soát, lưu vào đúng thư mục sFTP/Storage và xác nhận tạo file thành công trước khi đóng Job (`Success`).
- **AC-004.2:** Given cấu hình yêu cầu định dạng ngoài `CSV/TXT/Excel` hoặc quá trình ghi file thất bại, When chạy `UC03`, Then hệ thống đánh dấu trạng thái `Failed` và gửi cảnh báo (alert).
- **AC-004.3:** Given Job `UC03` kết thúc, When lưu thông tin điều hành, Then hệ thống ghi đầy đủ 4 trường log: `Tên file`, `Thời gian tạo`, `Tổng số bản ghi`, `Kích thước file`.
- **Ghi chú / Giả định:** `HYPOTHESIS` đối với cụm `"và lưu dữ liệu vào DB"` trên tiêu đề ticket (`brd_source_gp2_2141.md:272, 352`) chưa có trong Description/AC — chờ chốt tại `OQ-10`.

### FR-005 — Nạp (Import) dữ liệu chuẩn hoá External vào Reconciliation DB (`UC25`)
- **Source:** `GP2-3042` (REF: `brd_source_gp2_2141.md:136-202`)
- **Priority:** Must
- **Mô tả:** Hệ thống đọc dữ liệu đối soát chuẩn hoá của phía đối tác (`External`), kiểm tra định dạng và trùng lặp, ánh xạ và nạp vào bảng `External` trong `Reconciliation DB` để làm đầu vào cho bước so khớp `UC05`.
- **AC-005.1:** Given file dữ liệu đối soát chuẩn hoá tồn tại và đúng format cấu hình, When chạy `UC25`, Then hệ thống nạp các bản ghi hợp lệ vào bảng `External` của `Reconciliation DB`, đảm bảo không import trùng dữ liệu đã tồn tại.
- **AC-005.2:** Given quá trình import kết thúc, When tổng kết phiên chạy, Then hệ thống ghi log số lượng (`Tổng record`, `Thành công`, `Thất bại`) và đánh dấu dữ liệu sẵn sàng cho bước Matching.
- **AC-005.3:** *(Chờ chốt hành vi đơn trị — `HYPOTHESIS`)* Khi phát hiện bản ghi lỗi trong quá trình import, hệ thống xử lý theo quy tắc lỗi đã cấu hình (`rollback transaction` hoặc `đánh dấu record lỗi` theo `brd_source_gp2_2141.md:159`).
- **Ghi chú / Giả định:** `HYPOTHESIS` tại `AC-005.3` do nguồn dùng liên từ `"hoặc"` giữa hai cơ chế trái ngược — chờ chốt tại `OQ-07`.

### FR-006 — Trích xuất, biến đổi và đối soát dữ liệu giao dịch Ngân hàng
- **Source:** `GP2-4219` (REF: `brd_source_gp2_2141.md:961-1008`)
- **Priority:** Must
- **Mô tả:** Hệ thống truy xuất, biến đổi và khớp nối dữ liệu giao dịch nhóm Ngân hàng theo bảng ánh xạ trường/điều kiện do PO quy định, thực hiện đối soát giao dịch Bank dựa trên số tiền và trạng thái giao dịch, đồng thời cô lập bản ghi `null`/lệch định dạng để không làm dừng toàn bộ lô xử lý.
- **AC-006.1:** Given dữ liệu giao dịch Ngân hàng trong kỳ đối soát, When hệ thống trích xuất và đối soát theo quy tắc ánh xạ bảng/trường/điều kiện của nhóm Bank (so khớp số tiền & trạng thái), Then số lượng và giá trị khớp đúng với tập dữ liệu mẫu nghiệm thu.
- **AC-006.2:** Given trong lô có bản ghi chứa giá trị `null` hoặc lệch định dạng, When luồng trích xuất chạy qua bản ghi đó, Then hệ thống không dừng toàn bộ batch mà cô lập bản ghi lỗi theo quy tắc xử lý ngoại lệ.
- **Ghi chú / Giả định:** `HYPOTHESIS` về hành vi cụ thể của `"quy tắc đã định"` khi gặp `null` (`brd_source_gp2_2141.md:979`) và ngưỡng `"tối ưu hiệu năng"` (`brd_source_gp2_2141.md:971`) — chờ chốt tại `OQ-11`.

### FR-007 — Đồng bộ giao dịch Internal và so khớp tự động External–Internal theo Rule (`UC05`)
- **Source:** `GP2-3436` (REF: `brd_source_gp2_2141.md:428-498`)
- **Priority:** Must
- **Mô tả:** Hệ thống tự động đồng bộ giao dịch nội bộ GooPay từ DB Data Centralize vào vùng `Internal` theo lịch cấu hình (mặc định hằng ngày); khi đủ dữ liệu hai bên (`External` & `Internal`), động cơ so khớp tự động đối chiếu theo bộ rule cấu hình được (`sai số số tiền cho phép`, `ánh xạ trạng thái`, `khoảng thời gian chấp nhận lệch`) và phân loại thành 3 kết quả: `Đã đối soát khớp`, `Đã đối soát lệch` (kèm tiêu chí lệch) hoặc `Thiếu dữ liệu` (chỉ có ở 1 bên).
- **AC-007.1:** *(Khung AC đề xuất từ Description dòng `434-443` do ticket gốc trống AC — `HYPOTHESIS`)* Given đến lịch đồng bộ Internal đã cấu hình, When job đồng bộ chạy (kể cả chạy lại cùng kỳ), Then giao dịch nội bộ thuộc kỳ được nạp vào vùng `Internal` không trùng lặp.
- **AC-007.2:** *(Đề xuất — `HYPOTHESIS`)* Given đã có đủ dữ liệu `External` và `Internal` của kỳ, When chạy `UC05` và cặp giao dịch thoả mãn ánh xạ trạng thái + độ lệch tiền/thời gian nằm trong ngưỡng rule cấu hình, Then kết quả trả về là `Đã đối soát khớp`.
- **AC-007.3:** *(Đề xuất — `HYPOTHESIS`)* Given cặp giao dịch tìm thấy ở cả 2 bên nhưng vượt sai số tiền, lệch trạng thái hoặc vượt khoảng thời gian cho phép, When chạy `UC05`, Then kết quả trả về là `Đã đối soát lệch` kèm chi tiết tiêu chí không khớp; nếu chỉ tồn tại ở 1 bên thì trả về `Thiếu dữ liệu`.
- **Ghi chú / Giả định:** `HYPOTHESIS` toàn bộ phần AC vì `GP2-3436` để `(trống)` AC (`brd_source_gp2_2141.md:449-450`), link PRD đang ở dạng draft (`447`), và `GP2-3081` (chứa quy tắc `Incremental/Full`) đã đóng `Won't Do` (`255`) — bắt buộc BA phê duyệt tại `OQ-05`.

### FR-008 — Cập nhật trạng thái đối soát (`reconcileStatus`) và gán mã lý do sai lệch (`UC06`)
- **Source:** `GP2-3798` (REF: `brd_source_gp2_2141.md:499-570`)
- **Priority:** Must
- **Mô tả:** Ngay sau `UC05`, hệ thống cập nhật đồng bộ trường `reconcileStatus` và `reason` cho cả bản ghi `External` và `Internal` từ trạng thái `"Chờ đối soát"` (`PENDING`) sang `MATCHED` (`"Đã khớp"`) hoặc `DISCREPANCY` (`"Sai lệch"` kèm 1 trong 7 mã `DIFF_*` chuẩn), tính `diffAmount = externalAmount - internalAmount` khi `reason = DIFF_AMT`, giữ nguyên trường `note` và không tác động lên các trạng thái sau đối soát (`PROCESSED`, `SETTLED`...).
- **AC-008.1:** UC05 trả kết quả `"Khớp"` cho 1 giao dịch, when hệ thống xử lý `UC06`, then `reconcileStatus` được set = `"Đã khớp"` (`MATCHED`) và `reason` để rỗng trên cả bản ghi `External` và `Internal`.
- **AC-008.2:** UC05 trả kết quả `"Lệch"` hoặc `"Thiếu 1 bên"`, when hệ thống xử lý `UC06`, then `reconcileStatus` được set = `"Sai lệch"` (`DISCREPANCY`), `reason` được gán đúng 1 trong 7 mã `DIFF_*` chuẩn (nếu `reason = DIFF_AMT` thì `diffAmount = externalAmount - internalAmount`, ngược lại để trống).
- **AC-008.3:** UC05 trả kết quả không xác định được, when hệ thống xử lý `UC06`, then bản ghi giữ nguyên trạng thái `"Chờ đối soát"`, không ghi đè; khi ghi DB thất bại hết số lần retry tự động thì dừng batch và gửi alert; khi hoàn tất ghi log số lượng theo từng `reconcileStatus`.
- **Ghi chú / Giả định:** `VERIFIED` hành vi chính; đang thiếu danh sách đầy đủ 6 giá trị `reconcileStatus` (mới nêu 5) và 7 mã `DIFF_*` (`brd_source_gp2_2141.md:520-521`) — chờ chốt tại `OQ-06`.

### FR-009 — Tổng hợp và xuất danh sách giao dịch sai lệch ra sFTP (`UC07`)
- **Source:** `GP2-3882`, `GP2-3798` (REF: `brd_source_gp2_2141.md:635-709`, `brd_source_gp2_2141.md:525-526`)
- **Priority:** Must
- **Mô tả:** Tự động kích hoạt ngay sau khi `UC06` hoàn tất để trích xuất toàn bộ giao dịch có `reconcileStatus = "Sai lệch"` kèm đầy đủ ngữ cảnh hai bên (`goopayTransId`, `partnerType/partnerId`, `transactionType`, `transactionCreateAt`, `externalAmount`, `internalAmount`, `diffAmount`, `reason`, `reasonLabel`, `assignee`) và xuất thành file lên sFTP.
- **AC-009.1:** Có bản ghi vừa được `UC06` set `"Sai lệch"`, when `UC07` trigger, then bản ghi đó xuất hiện trong file danh sách giao dịch sai lệch xuất ra sFTP với đầy đủ các trường ngữ cảnh quy định.
- **AC-009.2:** Bản ghi có `reason = DIFF_AMT`, when xuất danh sách, then `diffAmount` hiển thị giá trị `externalAmount - internalAmount`; các mã `reason` khác thì `diffAmount` để trống.
- **Ghi chú / Giả định:** `HYPOTHESIS` về khoá kết nối đối với giao dịch thừa phía đối tác không có `goopayTransId` (do `GP2-3798` dòng `525` ghi `JOIN theo goopayTransId`) — chờ chốt tại `OQ-06`.

### FR-010 — Xuất dữ liệu giao dịch GooPay sang SFTP cho Merchant tự đối chiếu (`Goopay out`)
- **Source:** `GP2-4136` (REF: `brd_source_gp2_2141.md:873-960`)
- **Priority:** Must
- **Mô tả:** Theo lịch đối soát định kỳ đã cấu hình cho Merchant kênh SFTP (như Dibee), hệ thống trích xuất các giao dịch GooPay thuộc đúng kỳ đối soát đã ở trạng thái cuối (`Success`/`Fail`), loại trừ giao dịch đang xử lý (`Processing`) và giao dịch đã xuất ở kỳ trước, đóng gói thành file đẩy lên thư mục SFTP `Goopay out`.
- **AC-010.1:** Given đến lịch kỳ đối soát của Merchant, When job xuất dữ liệu chạy, Then hệ thống xuất toàn bộ giao dịch trạng thái cuối (`Success`/`Fail`) của đúng kỳ đó lên thư mục SFTP `Goopay out` và không xuất trùng giao dịch kỳ trước.
- **AC-010.2:** Given giao dịch phát sinh trong kỳ nhưng đang ở trạng thái `Processing`, When job xuất dữ liệu chạy, Then giao dịch đó không đưa vào file của kỳ hiện tại và được giữ lại chờ kỳ kế tiếp khi đã sang trạng thái cuối.
- **AC-010.3:** Given quá trình tạo hoặc đẩy file gặp lỗi giữa chừng, When job dừng lỗi, Then không đẩy file dở dang lên SFTP và thực hiện retry theo cấu hình chung.
- **Ghi chú / Giả định:** `HYPOTHESIS` về tên thư mục, định dạng file, quy ước đặt tên file (đang `TBD` tại `brd_source_gp2_2141.md:901`) và danh sách loại giao dịch xuất (`930`) — chờ chốt tại `OQ-12`.

### FR-011 — Đọc kết quả đối tác (`Dibee out`), tra soát trạng thái Ngân hàng (`UC08`) và cập nhật xử lý sai lệch (`UC09`)
- **Source:** `GP2-4135` (REF: `brd_source_gp2_2141.md:710-872`)
- **Priority:** Must
- **Mô tả:** Hệ thống đọc file phản hồi của Merchant từ thư mục SFTP `Dibee out` ghi nhận trạng thái/lý do lỗi làm đầu vào tra soát; hỗ trợ kiểm tra lại trạng thái giao dịch với nhóm Ngân hàng (`UC08`); cho phép OPS cập nhật kết quả tra soát (`UC09`) để hệ thống tự chạy lại đối soát (`UC05`) cho giao dịch đó và bảo toàn các giao dịch chưa xử lý xong qua các kỳ tiếp theo.
- **AC-011.1:** Given Dibee đã đẩy file kết quả lên `Dibee out`, When hệ thống đọc file, Then từng giao dịch được ghi nhận trạng thái giao dịch Merchant và lý do (nếu có) vào `Reconciliation`.
- **AC-011.2:** Given 1 giao dịch sai lệch thuộc nhóm Ngân hàng, When thực hiện kiểm tra lại trạng thái từ phía ngân hàng, Then hệ thống retry tối đa 3 lần (cách nhau 5 giây); nếu thành công thì cập nhật hiển thị trạng thái mới nhất, nếu thất bại hết 3 lần thì đánh dấu cần OPS tra cứu thủ công.
- **AC-011.3:** Given OPS cập nhật kết quả tra soát cho 1 giao dịch sai lệch, When lưu cập nhật, Then hệ thống tự động đối soát lại (`UC05`) giao dịch đó; nếu vẫn lệch thì cảnh báo cho OPS mà không lặp lại vô hạn.
- **AC-011.4:** Given giao dịch sai lệch chưa xử lý xong trong ngày phát sinh, When hệ thống chuyển sang kỳ đối soát mới, Then giao dịch giữ nguyên trạng thái `Sai lệch` và tiếp tục hiển thị cho OPS xử lý không giới hạn số kỳ.
- **Ghi chú / Giả định:** `HYPOTHESIS` ở 2 điểm: (1) commit `brd_source_gp2_2141.md:822` ghi nhận đã gỡ nút inquiry Bank khỏi màn CMS (`OQ-13`); (2) AC dòng `742` về tự động khớp mail CTT sau `8 giờ làm việc` mâu thuẫn với cách tính giờ liên tục của `GP2-4532` dòng `1157` (`OQ-04`).

### FR-012 — Cập nhật kết quả xử lý sai lệch theo lô (Batch Update)
- **Source:** `GP2-4532` (REF: `brd_source_gp2_2141.md:1035-1063`, `brd_source_gp2_2141.md:1085-1091`)
- **Priority:** Must
- **Mô tả:** Trên màn Đối soát Merchant và Đối soát Ngân hàng, cho phép OPS có quyền lọc danh sách giao dịch sai lệch (bắt buộc có bộ lọc tối thiểu khi chọn tất cả theo bộ lọc) hoặc tích chọn từng dòng để cập nhật trạng thái xử lý và ghi chú hàng loạt kèm bước xem trước số lượng cập nhật/bỏ qua.
- **AC-012.1:** Given OPS có quyền cập nhật kết quả đối soát và đã áp bộ lọc tối thiểu (`Run ID` hoặc `Đối tác + khoảng thời gian`), When chọn tất cả theo bộ lọc và mở modal cập nhật theo lô, Then modal hiển thị `"Dự kiến cập nhật N giao dịch, bỏ qua M giao dịch kèm lý do"`; nếu thay đổi bộ lọc thì xoá toàn bộ lựa chọn trước đó.
- **AC-012.2:** Given OPS xác nhận cập nhật theo lô cho tập giao dịch hợp lệ (chưa quyết toán và không thuộc diện bắt buộc đính kèm hồ sơ khiếu nại riêng), When lưu thành công, Then hệ thống cập nhật trạng thái mới và lưu đầy đủ trạng thái trước, trạng thái sau, Ghi chú, người cập nhật và thời điểm cho từng giao dịch; user không có quyền thì ẩn checkbox và nút cập nhật.
- **AC-012.3:** *(Đang khuyết vế `Then` tại dòng `1090` — `HYPOTHESIS`)* Given tập chọn có lẫn giao dịch đã quyết toán hoặc giao dịch của đối tác cần hồ sơ khiếu nại, When OPS bấm `Xác nhận & Gửi`, Then hệ thống không cập nhật các giao dịch vi phạm (hành vi bỏ qua từng dòng hay chặn toàn lô chờ BA chốt tại `OQ-14`).
- **Ghi chú / Giả định:** `HYPOTHESIS` tại `AC-012.3` (câu AC dòng `1090` bị cụt mất vế `/ Then`), bộ lọc tối thiểu (`1061` ghi `chờ xác nhận`) và giới hạn số giao dịch tối đa mỗi lần cập nhật (`1131` ghi `TBD`) — xem `OQ-14`.

### FR-013 — Đối soát Merchant mức giao dịch qua kênh Email & Tự động xác nhận quá hạn
- **Source:** `GP2-4532` (REF: `brd_source_gp2_2141.md:1064-1077`, `brd_source_gp2_2141.md:1092-1099`)
- **Priority:** Must
- **Mô tả:** Với Merchant cấu hình kênh đối soát `Mail` (có địa chỉ `To` và template `Merchant-out`, `CC` tuỳ chọn), sau khi nạp dữ liệu hệ thống gửi email đối soát và quản lý kỳ mail qua 6 trạng thái (`Gửi lỗi`, `Chờ phản hồi`, `Đã phản hồi`, `Tự động xác nhận`, `Phản hồi trễ`, `Đã đóng`); nếu có reply trong thread trước hạn thì báo Telegram cho OPS xử lý thủ công, nếu hết thời gian chờ không có reply thì tự động chuyển các giao dịch `Chờ đối soát` sang `Đã khớp`.
- **AC-013.1:** Given Merchant cấu hình kênh `Mail` hợp lệ, When hoàn tất nạp dữ liệu kỳ, Then hệ thống gửi mail đối soát và chuyển kỳ sang `Chờ phản hồi` (nếu gửi lỗi thì sang `Gửi lỗi`, chưa tính giờ chờ và cho phép OPS gửi lại).
- **AC-013.2:** Given kỳ mail đang `Chờ phản hồi`, When phát sinh email reply trong chuỗi mail trước khi hết hạn chờ, Then kỳ chuyển sang `Đã phản hồi`, gửi cảnh báo Telegram cho OPS xác minh thủ công và chặn job tự động xác nhận.
- **AC-013.3:** Given kỳ mail đang `Chờ phản hồi` và không có reply cho đến khi vượt thời gian chờ cấu hình, When job tự động xác nhận chạy, Then các giao dịch còn `Chờ đối soát` của kỳ chuyển sang `Đã khớp` với người cập nhật là `Hệ thống` và kỳ chuyển sang `Tự động xác nhận` (nếu đối tác reply sau thời điểm này thì ghi `Phản hồi trễ`, báo Telegram và chặn sửa nếu giao dịch đã quyết toán).
- **Ghi chú / Giả định:** `HYPOTHESIS` do mâu thuẫn cách đếm thời gian chờ và cách đọc nội dung email giữa `GP2-4532` (`1067, 1157`: không đọc nội dung mail, đếm giờ liên tục không trừ ngày nghỉ), `GP2-4135` (`742`: CTT 8 giờ làm việc) và `GP2-5639` (`2621, 2631`: đọc từ khoá dòng đầu, chỉ đếm giờ làm việc) — chờ chốt tại `OQ-04`.

### FR-014 — Tải lại (`Reload`) giao dịch sai lệch sau điều chỉnh bút toán
- **Source:** `GP2-4532` (REF: `brd_source_gp2_2141.md:1078-1084`, `brd_source_gp2_2141.md:1100-1110`)
- **Priority:** Must
- **Mô tả:** Liên kết giao dịch sai lệch với yêu cầu điều chỉnh bút toán mới nhất theo Mã GooPay từ phân hệ Quản lý yêu cầu phê duyệt của Kế toán; khi yêu cầu điều chỉnh đã duyệt/có hiệu lực và giao dịch chưa quyết toán/chưa bị khoá bởi kỳ đối soát, cho phép OPS bấm `Reload lại` để lấy giá trị giao dịch gốc mới sau điều chỉnh.
- **AC-014.1:** Given giao dịch sai lệch có yêu cầu điều chỉnh ở Kế toán (lấy yêu cầu gần nhất nếu có nhiều yêu cầu, hiển thị `"-"` nếu không có), When yêu cầu đạt trạng thái `Đã hiệu lực` và giao dịch chưa quyết toán / chưa bị khoá trong kỳ đối soát, Then nút `Reload lại` được bật ở danh sách và màn chi tiết.
- **AC-014.2:** Given OPS bấm `Reload lại` trên giao dịch đủ điều kiện, When hệ thống tải lại dữ liệu gốc GooPay sau điều chỉnh, Then màn đối soát cập nhật giá trị giao dịch gốc mới, ghi nhận lịch sử Reload và chặn hoàn toàn thao tác `Reload` nếu giao dịch đã quyết toán.
- **Ghi chú / Giả định:** `HYPOTHESIS` do mâu thuẫn nội tại giữa Business Rules dòng `1082` (bật Popup chọn cập nhật auto hoặc Manual) và AC dòng `1106-1107` (chỉ hiển thị giá trị mới, trạng thái không tự đổi) — chờ chốt tại `OQ-14`.

### FR-015 — Thiết lập Biểu phí (`RECON_FEE_CONFIG`), tính phí giao dịch `MATCHED` và tính lại bậc phí cuối tháng
- **Source:** `GP2-4807` (REF: `brd_source_gp2_2141.md:1237-1405`, `brd_source_gp2_2141.md:1424-1468`)
- **Priority:** Must
- **Mô tả:** Cho phép Admin khai báo và quản lý phiên bản biểu phí JSON `RECON_FEE_CONFIG` (`SHADOW`/`LIVE`, hỗ trợ công thức `FIXED`, `PERCENTAGE` có `min/max`, `TIERED`, `EXPRESSION`); tự động tính phí cho từng giao dịch `reconcile_status = MATCHED` (áp bậc cao nhất hằng ngày với `TIERED`) kèm job bù chống sót; cuối tháng (`0 2 1 * *`) chạy `fee-recalc-monthly` tính chênh lệch giữa phí bậc cao nhất đã thu và phí theo bậc doanh thu tháng để sinh dòng công nợ hoàn phí `+` cho kỳ kế tiếp.
- **AC-015.1:** Given Admin tạo hoặc cập nhật `RECON_FEE_CONFIG`, When lưu cấu hình, Then hệ thống kiểm tra không giao hiệu lực trùng `partnerCode + feeDirection + serviceCode`, không trùng `priority`, dải `TIERED` liên tục không hở (`FEE_001..005, FEE_008`), bắt buộc tăng `version`, `effectiveFrom` không thuộc quá khứ và khởi tạo ở `mode = SHADOW`; chỉ áp phí vào quyết toán cho giao dịch `MATCHED` từ `effectiveFrom` trở đi khi chuyển sang `LIVE` (không hồi tố).
- **AC-015.2:** Given giao dịch có `reconcile_status = MATCHED` (bỏ qua `DISCREPANCY`), When tính phí hằng ngày hoặc chạy job bù, Then mỗi giao dịch chỉ sinh tối đa 1 dòng phí hiệu lực theo rule có `priority` nhỏ nhất thoả điều kiện (`Chạy thử` nếu `SHADOW`, `Áp dụng` nếu `LIVE`, hoặc `NO_RULE` kèm cảnh báo Telegram nếu không khớp rule nào) và hiển thị trên màn Đối soát Merchant / file xuất Excel.
- **AC-015.3:** Given biểu phí `LIVE` bật `monthlyRecalc.enabled = true`, When cron `fee-recalc-monthly` chạy lúc `02:00` ngày `01` hằng tháng và `Chênh lệch = phí đã thu (bậc cao nhất) − phí theo bậc doanh thu tháng > 0`, Then hệ thống sinh đúng 1 dòng công nợ `+` nguồn `Hệ thống` cho kỳ kế tiếp, đổi trạng thái các dòng phí gốc sang `"Đã tính lại"` (giữ nguyên giá trị gốc) và không sinh trùng khi chạy lại.
- **Ghi chú / Giả định:** **`HYPOTHESIS` (Đang bị chặn bởi Finding `S0` `B-BRD-30` tại `OQ-01`)**: `GP2-4807` dòng `1307` & `AC12` (`1380-1382`) đang tính gộp VAT ngay trên từng giao dịch hằng ngày, mâu thuẫn trực tiếp với `GP2-5635` dòng `2368` (*"kỳ ngày không tính VAT"*) và xác nhận của BA tại `GP2-5194` dòng `2075` (*"đến kì quyết toán mới tính VAT trên tổng số giao dịch"*). Ngoài ra thiếu chính sách phí hoàn tiền & chiều `PAYABLE`/`GROSS` (`OQ-03`).

### FR-016 — Import và quản lý Công nợ cấn trừ kỳ quyết toán
- **Source:** `GP2-4807` (REF: `brd_source_gp2_2141.md:1274-1277`, `brd_source_gp2_2141.md:1312-1312`, `brd_source_gp2_2141.md:1406-1422`)
- **Priority:** Should
- **Mô tả:** Cho phép OPS import file công nợ cấn trừ theo template (`partnerCode, applyDate, type (+/-), amount, referenceCode, reason`) trên tab Công nợ cấn trừ với nguyên tắc all-or-nothing khi có dòng lỗi, và cho phép huỷ dòng công nợ OPS khi chưa áp vào kỳ đã quyết toán.
- **AC-016.1:** Given OPS upload file công nợ cấn trừ, When toàn bộ các dòng hợp lệ, Then hệ thống tạo các bản ghi công nợ trạng thái `Chưa áp kỳ` giữ nguyên `amount` theo file; nếu có bất kỳ dòng nào vi phạm (`CN_001..005`: thiếu cột, `amount <= 0`, `partnerCode` không tồn tại, `applyDate` thuộc kỳ đã quyết toán, trùng `referenceCode`) thì từ chối toàn bộ file và báo lỗi theo dòng.
- **AC-016.2:** Given dòng công nợ do OPS import đang ở trạng thái `Chưa áp kỳ`, When OPS thực hiện Huỷ, Then dòng công nợ chuyển sang `Đã huỷ` và không đưa vào cấn trừ kỳ quyết toán; chặn huỷ nếu đã áp vào kỳ quyết toán.
- **Ghi chú / Giả định:** `HYPOTHESIS` về phạm vi release do `GP2-4807` để mục này trong `In Scope` (`1274`) nhưng tiêu đề nhóm `AC17–AC19` (`1406`) lại gắn nhãn `Import công nợ (OutOfScope)` — chờ chốt tại `OQ-15`.

### FR-017 — Thiết lập Cấu hình đối soát đối tác, Công thức chốt số (`RECON_SETTLEMENT_CONFIG`) & Quy trình phê duyệt
- **Source:** `GP2-5193` (REF: `brd_source_gp2_2141.md:1537-1801`)
- **Priority:** Must
- **Mô tả:** Cung cấp bộ màn hình thiết lập cho từng đối tác gồm: (1) Cấu hình kênh/email/kỳ báo cáo (`Ngày`, `Tháng`) và tuỳ chọn đối tác xác nhận / tự động xác nhận quá hạn; (2) Cấu hình JSON công thức chốt số `RECON_SETTLEMENT_CONFIG` dựa trên 4 biến hệ thống chuẩn; và (3) Cấu hình quy trình phê duyệt đa bước (OPS/Admin → Kế toán tuỳ chọn → Đối tác ở bước cuối) gắn kèm template email và lịch làm việc/SLA.
- **AC-017.1:** Given người dùng lưu Cấu hình đối soát của đối tác, When thiếu Kỳ báo cáo hoặc sai định dạng Email thì báo `CFG_001`; khi bật `Tự động xác nhận khi quá hạn` thì hiển thị popup xác nhận điều khoản hợp đồng và chặn lưu với `CFG_005` nếu chưa khai báo lịch làm việc; khi đổi Kỳ báo cáo mà ngày hiệu lực khác ngày `01` đầu tháng thì chặn lưu với `CFG_006`.
- **AC-017.2:** Given Admin lưu JSON `RECON_SETTLEMENT_CONFIG`, When công thức chỉ dùng 4 biến hệ thống (`MATCHED_PAY_AMOUNT`, `MATCHED_REFUND_AMOUNT`, `DAILY_FEE_EX_VAT`, `DAILY_FEE_VAT`), toán tử `+ - * / ()` và hàm `MIN, MAX, ABS, ROUND, CAP` kèm biến bắt buộc `SETTLEMENT_AMOUNT` và không vi phạm `GROSS + DEDUCT_DAILY = 1` (`SCF_009`), Then lưu thành công và yêu cầu bản sửa đổi mới phải chạy `SHADOW` ít nhất 1 kỳ trước khi bật `LIVE`.
- **AC-017.3:** Given thiết lập Quy trình phê duyệt (chung hoặc riêng từng đối tác), When lưu quy trình, Then hệ thống cưỡng chế bước Đối tác luôn ở cuối (`APV_001`), có tối thiểu 1 bước phòng ban nội bộ trước bước Đối tác (`APV_002`), và tại một thời điểm hiệu lực chỉ có duy nhất 1 quy trình chung `Active` (`APV_003`).
- **Ghi chú / Giả định:** `HYPOTHESIS` đối với luồng vận hành thực tế của `Kỳ báo cáo = Tháng` (và biến `DAILY_FEE_VAT`) khi `GP2-5194`/`GP2-5195` đã bị đóng `Won't Do` — chờ chốt tại `OQ-01` & `OQ-02`.

### FR-018 — Tự động lập Bảng kê đối soát kỳ ngày (chưa tính VAT), khoá giao dịch & phê duyệt nội bộ
- **Source:** `GP2-5635` (REF: `brd_source_gp2_2141.md:2329-2577`)
- **Priority:** Must
- **Mô tả:** Khi ngày đối soát đã chốt, hệ thống tự động gom các giao dịch chuyển sang `MATCHED` trong ngày đó (theo `1 đối tác × 1 ngày × 1 chiều phí`) để lập Kỳ đối soát với mã biên bản `{partnerCode}-{yyyyMMdd}-v{n}`, khoá cứng các giao dịch trong kỳ, kết xuất file `.xlsx` gồm sheet `Bảng kê` (tính phí tạm tính chưa VAT, trừ dòng hoàn tiền) và sheet `Data`, sau đó khởi chạy luồng phê duyệt nội bộ trước khi chuyển sang bước gửi đối tác.
- **AC-018.1:** Given ngày đối soát đã chốt của đối tác đang bật `Gửi báo cáo`, When chạy lập kỳ, Then hệ thống tạo mã `{partnerCode}-{yyyyMMdd}-v1` (chạy lại cùng ngày không tạo trùng; chặn lập nếu có giao dịch đã thuộc kỳ hiệu lực khác); nếu thiếu biểu phí hoặc thiếu quy trình duyệt phù hợp thì tạo ở `Nháp` và báo Telegram cho OPS, ngược lại chuyển sang `Chờ phòng ban duyệt` với người yêu cầu `GooPay System` và khoá toàn bộ giao dịch trong kỳ (chặn `Reload` và cập nhật lệnh xử lý).
- **AC-018.2:** Given kỳ đối soát ngày được lập, When tính số liệu `Bảng kê` (đơn vị VND, kỳ ngày không tính VAT), Then mỗi dòng ứng với `1 tài khoản merchant × 1 dịch vụ`, dòng hoàn tiền ghi dương nhưng được trừ khi cộng dòng `TỔNG CỘNG` cho các cột `[A] Giá trị`, `[B] Phí tạm tính (chưa VAT)` và `[A] − [B]` (trong khi `Số lượng GD` cộng tất cả các dòng, cột `Mức phí` tổng để trống); sửa bố cục file template không làm thay đổi số liệu tính toán.
- **AC-018.3:** Given kỳ đối soát đang `Chờ phòng ban duyệt`, When duyệt qua các bước nội bộ thì chặn cùng 1 người duyệt 2 bước trong cùng phiên bản; khi `Từ chối` (bắt buộc nhập lý do) thì chuyển `Bị từ chối` và nhả khoá giao dịch để OPS có thể bấm `Lập lại` (sinh `vN+1`, đổi bản cũ thành `Đã thay thế`) hoặc bấm `Huỷ` kèm lý do (chuyển `Đã huỷ`, nhả khoá giao dịch).
- **Ghi chú / Giả định:** `HYPOTHESIS` về điều kiện đánh dấu `"ngày đã chốt"` (`2353`), chính sách phí dòng hoàn tiền (`2369`) và xử lý khi tổng Hoàn tiền > Thu hộ — chờ chốt tại `OQ-03` & `OQ-16`.

### FR-019 — Gửi Bảng kê đối soát đa kênh (Email & Merchant Portal), đối tác xác nhận/báo sai lệch & xử lý quá hạn
- **Source:** `GP2-5639` (REF: `brd_source_gp2_2141.md:2578-2793`)
- **Priority:** Must
- **Mô tả:** Ngay sau khi hoàn tất bước duyệt nội bộ cuối của `FR-018`, hệ thống gửi Bảng kê đối soát qua Email (nhúng bảng tổng hợp HTML, đính kèm `.xlsx`, luôn CC hộp thư đối soát nội bộ) và hiển thị đồng nhất trên Merchant Portal; nếu không yêu cầu xác nhận thì chuyển thẳng `Đã xác nhận`, nếu yêu cầu xác nhận thì theo dõi phản hồi đa kênh (kênh đầu tiên thắng) và xử lý hạn phản hồi theo giờ làm việc `GMT+7`.
- **AC-019.1:** Given Kỳ đối soát vừa hoàn tất duyệt nội bộ cuối, When `Yêu cầu đối tác xác nhận = Không` thì gửi mail thông báo (không có câu hạn phản hồi) và chuyển ngay sang `Đã xác nhận`; When `Yêu cầu đối tác xác nhận = Có` thì gửi Email (kèm CC hộp thư đối soát nội bộ) + hiển thị trên Merchant Portal và chuyển sang `Chờ đối tác xác nhận` (nếu gửi mail lỗi thì sang `Gửi lỗi` để OPS bấm `Gửi lại`).
- **AC-019.2:** Given kỳ đang `Chờ đối tác xác nhận`, When đối tác bấm `Xác nhận` trên Merchant Portal hoặc trả lời Email từ địa chỉ thuộc `To/CC` vượt qua `SPF/DKIM` với dòng đầu là `"xác nhận"`, Then kỳ chuyển sang `Đã xác nhận` và khoá thao tác ở kênh còn lại; nếu đối tác `Báo sai lệch` (trên Portal bắt buộc nhập lý do, hoặc dòng đầu email là `"sai lệch"`) thì chuyển sang `Đối tác báo sai lệch`; nếu email không có từ khoá, chứa cả 2 từ khoá hoặc khác người gửi `To/CC` thì chuyển sang `Đã phản hồi` và báo Telegram cho OPS.
- **AC-019.3:** Given kỳ đang `Chờ đối tác xác nhận` và hết hạn phản hồi (tính theo giờ làm việc `GMT+7`, trừ cuối tuần và ngày lễ), When hết hạn (và không ở `Đã phản hồi`), Then nếu `Tự động xác nhận = Có` kỳ chuyển `Tự động xác nhận` rồi `Đã xác nhận`, nếu `= Không` kỳ chuyển `Quá hạn` kèm nhắc hạn và báo Telegram cho OPS (OPS ghi nhận Xác nhận/Sai lệch thủ công cho kỳ `Quá hạn` hoặc `Đã phản hồi` bắt buộc đính kèm bằng chứng).
- **AC-019.4:** *(Đang vướng xung đột khoá giao dịch với `FR-018` — `HYPOTHESIS`)* Given kỳ ở `Đối tác báo sai lệch` (hoặc nhận `Phản hồi trễ` sau khi `Đã xác nhận`), When OPS thực hiện tra soát, điều chỉnh trên giao dịch gốc và bấm `Lập lại`, Then hệ thống sinh phiên bản mới quay về Bước 1 của luồng phê duyệt nội bộ.
- **Ghi chú / Giả định:** `HYPOTHESIS` tại `AC-019.4` do `GP2-5635` dòng `2356, 2391, 2398` khoá cứng giao dịch gốc và chưa có quy tắc nhả khoá khi đối tác `Báo sai lệch` hoặc `Phản hồi trễ` — bắt buộc chốt tại `OQ-17`.

---

## 4. Yêu cầu phi chức năng

> Tuân thủ kỷ luật `SKILL.md:61`: Chỉ ghi nhận các ngưỡng và ràng buộc phi chức năng **có mặt trực tiếp trong nguồn Jira**; mọi ngưỡng chưa được khai báo (SLA batch, dung lượng tối đa đính kèm SMTP, thời hạn lưu trữ chứng từ) được đẩy sang mục `## Open Questions`.

### NFR-001 — Bảo mật File Bảng kê (`.xlsx`), Che giấu PII & Xác thực nguồn Email (`SPF/DKIM`)
- **Source:** `GP2-5635`, `GP2-5639` (REF: `brd_source_gp2_2141.md:2376-2381`, `brd_source_gp2_2141.md:2627-2627`)
- **Priority:** Must
- **Mô tả:** File đính kèm `.xlsx` xuất cho đối tác chỉ lưu giá trị tĩnh (cấm chứa công thức Excel để chống lệch hiển thị/formula injection), bắt buộc che thông tin cá nhân (PII) của người mua, đặt mật khẩu mở file bằng `4 số cuối mã số thuế` của đối tác; phản hồi xác nhận qua Email chỉ được tự động chấp nhận khi vượt qua kiểm tra `SPF/DKIM`.
- **AC-NFR001.1:** Given file `.xlsx` Bảng kê được sinh cho đối tác, When kiểm tra cấu trúc file, Then cả sheet `Bảng kê` và sheet `Data` chỉ chứa giá trị thuần (không có công thức Excel), thông tin cá nhân người mua đã được che và file yêu cầu đúng mật khẩu là 4 số cuối MST đối tác mới mở được.
- **AC-NFR001.2:** Given hệ thống nhận email phản hồi có từ khoá `"xác nhận"` hoặc `"sai lệch"`, When người gửi không vượt qua kiểm tra `SPF/DKIM` (hoặc hệ thống chưa bật kiểm tra này), Then không tự động chốt trạng thái mà chuyển cảnh báo về Telegram cho OPS kiểm tra thủ công.
- **Ghi chú / Giả định:** `VERIFIED` quy tắc gốc; quy tắc cắt 4 số cuối cho MST chi nhánh 13 số và danh sách cột che PII chờ làm rõ tại `OQ-18`.

### NFR-002 — Phân tách nhiệm vụ Phê duyệt (Segregation of Duties) & Kiểm soát chạy thử `SHADOW`
- **Source:** `GP2-5193`, `GP2-5635`, `GP2-4807` (REF: `brd_source_gp2_2141.md:1299-1300`, `brd_source_gp2_2141.md:1604-1605`, `brd_source_gp2_2141.md:2390-2390`)
- **Priority:** Must
- **Mô tả:** Ngăn xung đột lợi ích trong phê duyệt nội bộ bằng cách chặn một cá nhân duyệt 2 bước khác nhau trên cùng một phiên bản kỳ đối soát; mọi biểu phí `RECON_FEE_CONFIG` và công thức chốt số `RECON_SETTLEMENT_CONFIG` tạo/sửa mới phải khởi tạo ở chế độ `SHADOW` (riêng công thức chốt số bắt buộc chạy `SHADOW` tối thiểu `1 kỳ` trước khi chuyển `LIVE`) và không tính hồi tố quá khứ.
- **AC-NFR002.1:** Given user A đã phê duyệt Bước 1 của một phiên bản Kỳ đối soát, When chính user A cố gắng phê duyệt Bước 2 của cùng phiên bản đó, Then hệ thống từ chối thao tác.
- **AC-NFR002.2:** Given Admin tạo phiên bản mới của `RECON_SETTLEMENT_CONFIG`, When phiên bản đó chưa hoàn thành chạy `SHADOW` tối thiểu `1 kỳ`, Then hệ thống chặn chuyển sang trạng thái `LIVE`.
- **Ghi chú / Giả định:** `VERIFIED`.

### NFR-003 — Tính bất biến Audit Trail, Idempotency khi chạy lại Job & Ngưỡng Retry Tra soát Bank
- **Source:** `GP2-4135`, `GP2-4532`, `GP2-4807`, `GP2-5635` (REF: `brd_source_gp2_2141.md:732-732`, `brd_source_gp2_2141.md:1063-1063`, `brd_source_gp2_2141.md:1163-1164`, `brd_source_gp2_2141.md:1309-1311`, `brd_source_gp2_2141.md:2362-2362`)
- **Priority:** Must
- **Mô tả:** Mọi cập nhật trạng thái đối soát (thủ công, theo lô, tự động qua job) phải ghi nhận lịch sử hậu kiểm (trạng thái trước/sau, người cập nhật, thời điểm, ghi chú) và chặn cứng cập nhật/Reload trên giao dịch đã `SETTLED`; các batch job tính phí, tính lại phí tháng (`0 2 1 * *`) và lập kỳ đối soát phải đảm bảo idempotent (chạy lại cùng kỳ không sinh dòng phí/công nợ/kỳ đối soát trùng); luồng gọi lại kiểm tra trạng thái Ngân hàng (`UC08`) retry tối đa `3 lần`, cách nhau `5 giây`.
- **AC-NFR003.1:** Given bất kỳ thao tác cập nhật trạng thái đối soát nào (cá nhân, theo lô hoặc tự động bởi `Hệ thống`), When ghi xuống DB, Then bản ghi audit lưu đầy đủ trạng thái trước, trạng thái sau, người cập nhật, thời điểm và từ chối mọi thay đổi nếu giao dịch đã quyết toán.
- **AC-NFR003.2:** Given job tính phí bù, job `fee-recalc-monthly` hoặc job lập Kỳ đối soát bị kích hoạt chạy lại trên cùng tập dữ liệu/cùng kỳ, When thực thi, Then không tạo bản ghi phí, công nợ hoàn phí hoặc Kỳ đối soát trùng lặp; luồng inquiry trạng thái Bank dừng đúng sau `3 lần` thử thất bại (cách nhau `5 giây`).
- **Ghi chú / Giả định:** `VERIFIED`.

---

## 5. Ràng buộc, Phụ thuộc, Giả định
| ID | Loại | Nội dung | Source |
| :--- | :--- | :--- | :--- |
| **DEP-01** | Phụ thuộc ngoài tập review | Epic `GP2-2141` và Spike `GP2-2482` có link `blocks` tới các ticket hạ tầng `SRE-1478`, `SRE-1480`, `SRE-1481`, `SRE-1183` (chưa rõ trạng thái hoàn tất). | `GP2-2141`, `GP2-2482` |
| **DEP-02** | Phụ thuộc chặn trực tiếp | `GP2-4807` (`ConfigFee`) đang bị chặn trực tiếp (`is blocked by`) bởi ticket `GP2-4641` nằm ngoài Epic `GP2-2141`. | `GP2-4807` |
| **DEP-03** | Phụ thuộc dịch vụ liên quan | `GP2-4532` đang chờ `GP2-4676` (comment dòng `1185`); `GP2-5193` phụ thuộc `approval-service` (`GP2-2588`, `GP2-3721`); luồng Email Bảng kê phụ thuộc tính năng biến động `Fields thay thế` (`GP2-4537`). | `GP2-4532`, `GP2-5193`, `GP2-5635`, `GP2-5639` |
| **CON-01** | Ràng buộc vận hành | Lịch chạy job tính lại bậc phí tháng cố định cron `0 2 1 * *` (`02:00` sáng ngày `01` hằng tháng); việc đổi Kỳ báo cáo của đối tác chỉ được đặt `effectiveFrom` vào ngày `01` đầu tháng (`CFG_006`). | `GP2-4807`, `GP2-5193` |
| **ASM-01** | Giả định chờ xác nhận | Toàn bộ các mục đánh dấu `HYPOTHESIS` trong `FR-001..FR-019` (đặc biệt là xung đột tính VAT giữa `GP2-4807` và `GP2-5635`, và số phận luồng Quyết toán Tháng khi `GP2-5194`/`GP2-5195` đóng `Won't Do`) không được tự suy diễn khi code mà phải chờ BA/PO trả lời tại bảng `## Open Questions`. | `GP2-4807`, `GP2-5193`, `GP2-5635`, `GP2-5639` |

---

## 6. Ma trận truy vết (sinh từ tooling, không tự gõ tay)
| Req | Jira nguồn | Trạng thái Jira (Snapshot) | AC | Ghi chú |
| :--- | :--- | :--- | :---: | :--- |
| `FR-001` | `GP2-2941` | `GP2-2941`: Done | 3 | HYPOTHESIS (chờ chốt OQ) |
| `FR-002` | `GP2-3799`, `GP2-2941` | `GP2-3799`: Done; `GP2-2941`: Done | 2 | HYPOTHESIS (chờ chốt OQ) |
| `FR-003` | `GP2-3083` | `GP2-3083`: Done | 3 | HYPOTHESIS (chờ chốt OQ) |
| `FR-004` | `GP2-3082` | `GP2-3082`: Done | 3 | HYPOTHESIS (chờ chốt OQ) |
| `FR-005` | `GP2-3042` | `GP2-3042`: In Progress | 3 | HYPOTHESIS (chờ chốt OQ) |
| `FR-006` | `GP2-4219` | `GP2-4219`: UAT | 2 | HYPOTHESIS (chờ chốt OQ) |
| `FR-007` | `GP2-3436` | `GP2-3436`: Done | 3 | HYPOTHESIS (chờ chốt OQ) |
| `FR-008` | `GP2-3798` | `GP2-3798`: Done | 3 | VERIFIED |
| `FR-009` | `GP2-3882`, `GP2-3798` | `GP2-3882`: Done; `GP2-3798`: Done | 2 | HYPOTHESIS (chờ chốt OQ) |
| `FR-010` | `GP2-4136` | `GP2-4136`: Done | 3 | HYPOTHESIS (chờ chốt OQ) |
| `FR-011` | `GP2-4135` | `GP2-4135`: Done | 4 | HYPOTHESIS (chờ chốt OQ) |
| `FR-012` | `GP2-4532` | `GP2-4532`: UAT | 3 | HYPOTHESIS (chờ chốt OQ) |
| `FR-013` | `GP2-4532` | `GP2-4532`: UAT | 3 | HYPOTHESIS (chờ chốt OQ) |
| `FR-014` | `GP2-4532` | `GP2-4532`: UAT | 2 | HYPOTHESIS (chờ chốt OQ) |
| `FR-015` | `GP2-4807` | `GP2-4807`: In Progress | 3 | HYPOTHESIS (chờ chốt OQ) |
| `FR-016` | `GP2-4807` | `GP2-4807`: In Progress | 2 | HYPOTHESIS (chờ chốt OQ) |
| `FR-017` | `GP2-5193` | `GP2-5193`: In Progress | 3 | HYPOTHESIS (chờ chốt OQ) |
| `FR-018` | `GP2-5635` | `GP2-5635`: In Progress | 3 | HYPOTHESIS (chờ chốt OQ) |
| `FR-019` | `GP2-5639` | `GP2-5639`: To Do | 4 | HYPOTHESIS (chờ chốt OQ) |
| `NFR-001` | `GP2-5635`, `GP2-5639` | `GP2-5635`: In Progress; `GP2-5639`: To Do | 2 | VERIFIED |
| `NFR-002` | `GP2-5193`, `GP2-5635`, `GP2-4807` | `GP2-5193`: In Progress; `GP2-5635`: In Progress; `GP2-4807`: In Progress | 2 | VERIFIED |
| `NFR-003` | `GP2-4135`, `GP2-4532`, `GP2-4807`, `GP2-5635` | `GP2-4135`: Done; `GP2-4532`: UAT; `GP2-4807`: In Progress; `GP2-5635`: In Progress | 2 | VERIFIED |

---

## Excluded
> Ticket có trong `snapshot_gp2_2141.json` nhưng KHÔNG đưa thành Requirement active trong BRD sản phẩm, kèm lý do minh bạch theo quy tắc `SKILL.md:60`.

| Jira | Lý do loại trừ khỏi tập Requirement active |
| :--- | :--- |
| `GP2-2141` | Epic container (`Auto Reconciliation`, `status: In Progress`) — Description & AC để trống, phạm vi nghiệp vụ nằm ở các Story con. |
| `GP2-2482` | Ticket Spike / Research kỹ thuật (`[BE] Research Data Collection cho đối soát đa kênh`, `status: Done`) — kết quả kiến trúc đã chuyển hoá thành các story `GP2-2941`, `GP2-3083`, `GP2-3799`. |
| `GP2-3081` | Đã bị huỷ bỏ với `resolution = "Won't Do"` ngày `2026-08-14` (`brd_source_gp2_2141.md:255`, dù `status` hiển thị `Done`) sau khi gộp phạm vi đồng bộ Internal sang `GP2-3436` (cần BA xác nhận giữ lại các tiêu chí `Incremental/Full` tại `OQ-05`). |
| `GP2-4445` | Task thực thi kiểm thử của QC (`[QC] Verify kết quả xử lý đối soát merchant`, `type: task`, `status: Done`), không phát sinh yêu cầu nghiệp vụ mới. |
| `GP2-5194` | Đã bị huỷ bỏ với `resolution = "Won't Do"` ngày `2026-11-19` (`brd_source_gp2_2141.md:2092`, dù `status` hiển thị `Done` và còn link `blocks GP2-5635`) sau khi BA chốt tại comment dòng `2075` không tính VAT theo kỳ ngày và tách luồng Bảng kê ngày sang `GP2-5635`. Xem `OQ-01` & `OQ-02`. |
| `GP2-5195` | Đã bị huỷ bỏ với `resolution = "Won't Do"` ngày `2026-11-19` (`brd_source_gp2_2141.md:2312`, dù `status` hiển thị `Done` và còn link `blocks GP2-5639`), được thay thế ở luồng kỳ ngày bởi `GP2-5639`. Xem `OQ-02`. |
| `PROD-266` | Ticket quản lý đầu việc soạn thảo & Grooming PRD của BA (`[PRD] - Xử lí dữ liệu và tiến hành đối soát giao dịch`, `status: Done`), đã phân rã thành các story `GP2-3798`, `GP2-3882`, `GP2-4135`, `GP2-4136`, `GP2-4219`. |

---

## Open Questions
> Danh sách câu hỏi bắt buộc cần PO / BA / Kế toán / Tech Lead chốt trước hoặc trong khi triển khai (sắp theo mức độ chặn `S0` → `S1` → `S2`).

| # | Câu hỏi cần chốt | Ticket | Hỏi ai | Chặn requirement |
| :--- | :--- | :--- | :--- | :--- |
| **OQ-01** | **[S0 BLOCK — Mâu thuẫn tiền/thuế VAT]** `GP2-4807` (dòng `1307`, `AC12` dòng `1380–1382`) quy định tính phí hằng ngày theo thứ tự `công thức → min/max → VAT → làm tròn` trên **từng giao dịch** (và cộng cả 10% VAT vào công nợ hoàn bậc tháng `+550.000đ`), trong khi `GP2-5635` (dòng `2368`, `AC2` dòng `2408–2413`) quy định **kỳ ngày không tính VAT** và BA đã comment tại `GP2-5194` dòng `2075` là *"không tính trên từng giao dịch → đến kì quyết toán mới tính VAT trên tổng số giao dịch"*. Vậy `GP2-4807` phải bỏ bước nhân VAT trên giao dịch lẻ hằng ngày hay lưu tách 2 cột (`fee_ex_vat`, `fee_vat` để cung cấp cho `GP2-5193` dòng `1594`)? Dòng công nợ hoàn phí cuối tháng (`fee-recalc-monthly`) ghi số tiền trước VAT hay sau VAT? | `GP2-4807`, `GP2-5635`, `GP2-5193`, `GP2-5194` | BA (`Trọng Trương Minh`) & Kế toán đối soát | `FR-015`, `FR-017`, `FR-018` |
| **OQ-02** | **[S0 BLOCK — Ticket `Won't Do` vẫn `Done`, chặn story sống & khuyết luồng Kỳ Tháng]** `GP2-5194` và `GP2-5195` mang `resolution = "Won't Do"` (`2092`, `2312`) nhưng `status = Done`, vẫn gắn link `blocks GP2-5635` / `blocks GP2-5639` và có nhiều commit merge vào `testing-1.5.0` gắn mã `[GP2-5194]`; đồng thời `GP2-5193` (`1561`) vẫn cho phép cấu hình `Kỳ báo cáo = Tháng` nhưng ngoài `GP2-5194`/`GP2-5195` hiện không có ticket nào mô tả luồng lập Kỳ quyết toán Tháng (có tính VAT tổng) và nối từ `Đã xác nhận` của Bảng kê ngày (`GP2-5639`) sang bước `Chờ quyết toán` / chi tiền. Xác nhận: (a) Gỡ link `blocks` của `GP2-5194`/`5195` khỏi `GP2-5635`/`5639`? (b) Luồng Quyết toán Tháng có VAT được viết ở ticket mới nào (Sprint 53?) hay khôi phục một phần `GP2-5194`/`5195`? | `GP2-5194`, `GP2-5195`, `GP2-5193`, `GP2-5635`, `GP2-5639` | PO / BA (`Trọng Trương Minh`) | `FR-017`, `FR-018`, `FR-019` |
| **OQ-03** | **[S1 — Phí hoàn tiền, chiều `PAYABLE`/`GROSS` & bậc `TIERED`]** (a) `GP2-5635` dòng `2369` yêu cầu đọc *"chính sách phí khi hoàn tiền được khai báo trong biểu phí"*, nhưng schema `RECON_FEE_CONFIG` ở `GP2-4807` (`1288–1291`) chưa có trường này và chưa rõ doanh thu tháng xét bậc `TIERED` có trừ hoàn tiền không? (b) Công thức Tổng quyết toán khi `feeDirection = PAYABLE` hoặc `collectMethod = GROSS` đổi dấu thế nào? (c) `TIERED` luôn tính All-units (như `AC12`) hay có luỹ tiến từng bậc, và cú pháp hợp lệ của `formula = EXPRESSION` là gì? | `GP2-4807`, `GP2-5635`, `GP2-5193` | BA & Kế toán | `FR-015`, `FR-017`, `FR-018` |
| **OQ-04** | **[S1 — Mâu thuẫn SLA & đọc nội dung Email đối soát]** Cùng nghiệp vụ đối soát qua Email nhưng 3 ticket quy định 3 kiểu khác nhau: `GP2-4135` (`742`) tính `8 giờ làm việc` cho CTT; `GP2-4532` (`1067, 1157`) **không đọc nội dung mail** và tính giờ **liên tục 24/7 không trừ ngày nghỉ** (đồng thời dòng `1146` còn bỏ ngỏ việc gộp hay tách job mail CTT); `GP2-5639` (`2621, 2631`) **đọc dòng đầu tìm `"xác nhận"`/`"sai lệch"`** và **chỉ đếm giờ làm việc trừ cuối tuần/lễ**. Đề nghị chốt ranh giới áp dụng cho từng loại mail và cách lọc auto-reply nghỉ phép / bounce mail ở `GP2-4532` để không làm kẹt tự động xác nhận. | `GP2-4135`, `GP2-4532`, `GP2-5639` | BA & OPS Lead | `FR-011`, `FR-013`, `FR-019` |
| **OQ-05** | **[S1 — Thiếu 100% AC ở `GP2-3436` & kế thừa `GP2-3081` `Won't Do`]** Story lõi `GP2-3436` (26 SP) trống hoàn toàn AC và link PRD ở dạng draft (`447–450`). Đề nghị BA duyệt khung `AC-007.1..007.3`, chốt khoá ghép cặp giao dịch (`Matching Key`) cho từng nhóm đối tác, định nghĩa điều kiện kích hoạt `"có đủ dữ liệu 2 bên"`, xử lý giao dịch vắt qua mốc `00:00`, và xác nhận có giữ yêu cầu `Incremental/Full` từ `GP2-3081` (`Won't Do`) không. | `GP2-3436`, `GP2-3081` | PO / BA | `FR-007` |
| **OQ-06** | **[S1 — Thiếu giá trị enum `reconcileStatus`, mã `DIFF_*` & lỗi mất giao dịch `EXTERNAL_ONLY`]** (a) Liệt kê đủ 6 giá trị enum `reconcileStatus` (`GP2-3798` dòng `520` mới nêu 5) và đủ 7 mã `DIFF_*` kèm thứ tự ưu tiên khi lệch đa tiêu chí? (b) Ở `GP2-3798` dòng `525` (`UC07 ... JOIN theo goopayTransId`), các giao dịch thừa phía đối tác (`EXTERNAL_ONLY`, `goopayTransId = NULL`) được lấy lên danh sách sai lệch `GP2-3882` theo khoá nào để không bị rơi dữ liệu? | `GP2-3798`, `GP2-3882` | BA & Tech Lead | `FR-008`, `FR-009` |
| **OQ-07** | **[S1 — Hành vi lỗi Import `UC25` & khoá chống trùng `UC01`]** Ở `GP2-3042` dòng `159`, khi 1 file External có vài dòng lỗi thì bắt buộc **rollback toàn bộ file** hay **cho phép lưu dòng đúng & đánh dấu dòng lỗi**? Khoá chống trùng cố định của `UC01` (`GP2-2941` dòng `84`) và `UC25` (`GP2-3042` dòng `150`) là gì? Hai dòng mô tả cũ bị gạch trong changelog `GP2-2941` (`68–69, 122`) xác nhận đã bỏ đúng không? | `GP2-2941`, `GP2-3042` | BA & Tech Lead | `FR-001`, `FR-005` |
| **OQ-08** | **[S1 — Quyền chạy script rebuild & retrigger n8n]** Trong `GP2-3799` (`580–601`), OPS retrigger 1 đối tác trên CMS Portal hay trực tiếp trên n8n, và vai trò nào được phép chạy `scripts/generate-partner-workflows.mjs` sau khi sửa config? | `GP2-3799` | Tech Lead & OPS Lead | `FR-002` |
| **OQ-09** | **[S1 — Schema đầy đủ & chỉnh sửa sau `Done` của `GP2-3083`]** Bổ sung danh sách đầy đủ các trường chuẩn hoá thay cho dấu `…` (`375`), chỉ rõ trường bắt buộc, chuẩn múi giờ/tiền tệ, và xác nhận nội dung chỉnh sửa Description ngày `20/11/2026` (9 ngày sau khi `Done`, dòng `405`). | `GP2-3083` | BA | `FR-003` |
| **OQ-10** | **[S1 — Ý nghĩa `"và lưu dữ liệu vào DB"` của `GP2-3082`]** Tiêu đề `GP2-3082` (`272`) có cụm `"và lưu dữ liệu vào DB"` nhưng Description/AC chỉ xuất file lên sFTP/Storage — đây là lưu bảng log/metadata của file xuất hay trùng với `GP2-3042`? | `GP2-3082`, `GP2-3042` | BA | `FR-004`, `FR-005` |
| **OQ-11** | **[S1 — Quy tắc xử lý `null` & SLA của đối soát Bank `GP2-4219`]** Khi bản ghi Bank có trường `null`/lệch định dạng (`979`), hành vi đầu ra cụ thể là gì? Ngưỡng SLA cho yêu cầu `"tối ưu hiệu năng"` (`971`) là bao nhiêu, và vì sao `PROD-266` (`is blocked by GP2-4219`) đã `Done` khi `GP2-4219` còn đang `UAT`? | `GP2-4219`, `PROD-266` | PO / BA | `FR-006` |
| **OQ-12** | **[S1 — Chốt hợp đồng file SFTP `Goopay out` với Dibee (`GP2-4136`)]** Chốt các mục đang `TBD` tại dòng `901` (tên thư mục, định dạng file, quy ước đặt tên file), danh sách loại giao dịch xuất/loại trừ (comment dòng `930`), và xác nhận bỏ dòng `Data Impact` (`903`) bị chép nhầm từ luồng đọc `Dibee out`. | `GP2-4136` | BA & Tech Lead | `FR-010` |
| **OQ-13** | **[S1 — Luồng tra cứu trạng thái Bank trên CMS (`GP2-4135`)]** Commit dòng `822` ghi nhận đã gỡ nút inquiry trạng thái ngân hàng khỏi màn CMS (`Remove bank inquiry action and refresh check-status`) — vậy hiện tại `UC08` cho nhóm Ngân hàng vận hành tự động ngầm hay đã đổi thiết kế? | `GP2-4135` | BA & Dev Lead | `FR-011` |
| **OQ-14** | **[S1 — Điền vế `/ Then` bị cụt, chốt `TBD` & mâu thuẫn Popup Reload ở `GP2-4532`]** (a) Điền vế `/ Then` bị cụt ở AC dòng `1090`; (b) Chốt giới hạn số giao dịch tối đa mỗi lần batch update (`1131`), bộ lọc tối thiểu (`1061`), tên màn Đối soát ngân hàng & danh sách trạng thái trên modal (`1152–1153`); (c) Khi bấm `Reload lại`, hệ thống bật Popup chọn auto/manual (`1082`) hay chỉ cập nhật giá trị hiển thị và giữ nguyên trạng thái (`1106–1107`)? | `GP2-4532` | BA (`Trọng Trương Minh`) | `FR-012`, `FR-014` |
| **OQ-15** | **[S1 — Phạm vi `Import công nợ` & danh mục mã lỗi chi tiết]** (a) `Import công nợ` (`AC17–AC19`) thuộc phạm vi release của `GP2-4807` hay đã dời sang Sprint 53? (b) Cung cấp bảng ánh xạ 1-1 cho các mã lỗi `FEE_001..008`, `CN_001..005`, `CFG_001..006`, `SCF_001..009` để viết test tự động; (c) Chốt tần suất chạy `Job bù tính phí` (`TBD` dòng `1456`). | `GP2-4807`, `GP2-5193` | BA | `FR-015`, `FR-016`, `FR-017` |
| **OQ-16** | **[S1 — Tiêu chí `"ngày đã chốt"` & biên `0` giao dịch / Bảng kê âm]** (a) Sự kiện/mốc giờ nào xác nhận một ngày đối soát `D` là `"đã chốt"` để chạy `GP2-5635` (còn giao dịch `DISCREPANCY` chưa tra soát xong có cho lập Bảng kê phần `MATCHED` không)? (b) Ngày có `0` giao dịch `MATCHED` có sinh Bảng kê `0đ` không, và ngày có Hoàn tiền > Thu hộ (`[A] − [B] < 0`) hiển thị số âm hay `0`? | `GP2-5635` | BA & OPS Lead | `FR-018` |
| **OQ-17** | **[S1 — Deadlock khoá giao dịch khi Đối tác báo sai lệch & ràng buộc nút `Huỷ`]** (a) `GP2-5635` khoá giao dịch ngay khi vào kỳ và chỉ nhả khoá khi `Bị từ chối` hoặc `Đã huỷ`, vậy khi sang `GP2-5639` ở trạng thái `Đối tác báo sai lệch` (`2641`) hoặc `Phản hồi trễ` sau `Đã xác nhận` (`2645`), hệ thống mở khoá giao dịch gốc vào thời điểm nào để OPS điều chỉnh rồi bấm `Lập lại`? (b) Trạng thái nào được phép bấm `Huỷ`, làm sao chặn job tự động gom lại giao dịch vừa nhả khoá, và có áp Maker-Checker khi bật `LIVE` biểu phí / bấm `Lập lại` / ghi nhận xác nhận thay đối tác không? | `GP2-5635`, `GP2-5639`, `GP2-4807`, `GP2-5193` | BA, OPS Lead & Kiểm soát nội bộ | `FR-018`, `FR-019`, `NFR-002` |
| **OQ-18** | **[S2 — Quy chuẩn dữ liệu, NFR dung lượng SMTP, MST chi nhánh & các phụ thuộc ngoài Epic]** (a) Quy tắc cắt 4 số cuối khi MST đối tác có dạng chi nhánh `XXXXXXXXXX-001` hoặc trống, và danh sách cột che PII cụ thể trong sheet `Data`? (b) Xử lý khi file `.xlsx` vượt giới hạn đính kèm SMTP (~15–25MB), giới hạn số lần gửi mail nhắc hạn khi `Quá hạn`, và thời hạn lưu trữ (retention) cho Raw Data / file sFTP / chứng từ Bảng kê? (c) Trạng thái của các ticket phụ thuộc ngoài Epic (`GP2-4641`, `GP2-4676`, `GP2-4537`, `GP2-2588`, `GP2-3721`, `SRE-1478/1480/1481/1183`)? | `GP2-5635`, `GP2-5639`, `GP2-4807`, `GP2-2141` | BA, Tech Lead, Security & SRE | `NFR-001`, `NFR-003`, `DEP-01..03` |

---

## Changelog BRD
- `2026-11-25` v0.1 — Khởi tạo và hệ thống hoá từ `snapshot_gp2_2141.json` (`23` tickets thuộc Epic `GP2-2141`) theo chế độ Propose-Only (`/brd-jira-review`).
