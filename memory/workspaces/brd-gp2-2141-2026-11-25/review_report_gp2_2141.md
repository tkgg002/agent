# BRD Review & Audit Report — `gp2_2141`

- **Nguồn:** Jira Epic `GP2-2141` (`key = GP2-2141 OR parent = GP2-2141 OR "Epic Link" = GP2-2141`) | **Snapshot:** `snapshot_gp2_2141.json` (`23` tickets, lấy lúc `2026-11-25T10:14:25+07:00`)
- **Ngày:** `2026-11-25` | **Agent:** `Gemini 4 Carbon` | **Mode:** `Propose-Only` (chỉ đọc, tuyệt đối không ghi ngược Jira)
- **Rules nạp:** `rules/brd/base.md` + `rules/brd/lint_rules.json` | manifest `brd`: `none`
- **Tài liệu BRD chuẩn hoá đi kèm:** `brd_systematized_gp2_2141.md`

---

## 1. Verdict
**`BLOCK`** — S0: `2` | S1: `14` | S2: `9` | S3: `0`

> Bộ đặc tả của Epic `GP2-2141` (`Auto Reconciliation`) **chưa đủ điều kiện an toàn để triển khai/nghiệm thu khép kín luồng Tính phí – Bảng kê – Quyết toán** do tồn tại **2 xung đột mức `S0 BLOCK` chạm trực tiếp vào tiền thuế VAT và trạng thái huỷ bỏ của các story quyết toán**: (1) `GP2-4807` (`In Progress`) quy định tính gộp thuế VAT ngay trên từng giao dịch hằng ngày, mâu thuẫn trực diện với `GP2-5635` (`In Progress`, kỳ ngày không tính VAT — làm lệch số tiền đối soát cùng một ngày từ `84.906.500đ` thành `84.915.000đ`) và mâu thuẫn với xác nhận của BA tại comment `GP2-5194`; (2) hai story `GP2-5194` & `GP2-5195` (cùng `GP2-3081`) đã bị đổi `resolution` sang `"Won't Do"` nhưng vẫn để `status = Done`, vẫn giữ liên kết `blocks` chặn trực tiếp `GP2-5635` / `GP2-5639` và để trống hoàn toàn luồng lập Kỳ quyết toán Tháng có VAT dù `GP2-5193` vẫn cấu hình kỳ Tháng. Ngoài ra còn `14` điểm `S1 MUST-FIX` (trống 100% AC ở story lõi `GP2-3436`, kẹt khoá giao dịch khi đối tác báo sai lệch ở `GP2-5639`, mâu thuẫn 3 chiều SLA kênh Email, AC bị cụt câu ở `GP2-4532` và các mục `TBD` chưa chốt).

---

## 2. Scope
| Chỉ số | Giá trị |
| :--- | :--- |
| Tickets / Epic / Story / Bug / Task | `23 / 1 / 20 / 0 / 2` |
| Có AC / không AC (theo parser B1 / thực tế vật lý trong Description) | `13 / 10` *(thực tế vật lý: `18 / 5` — gồm `GP2-3436` Story lõi trống AC + `4` ticket container/research/QC/BA grooming)* |
| Trạng thái đang sống / đã huỷ (theo `status` / thực tế đối chiếu `resolution`) | `23 / 0` theo `status` (`15 Done, 5 In Progress, 2 UAT, 1 To Do`) — thực tế **`20 đang sống / 3 mang resolution "Won't Do"`** (`GP2-3081`, `GP2-5194`, `GP2-5195`) |

---

## 3. Findings (gộp theo `root_cause`, xếp severity)

### [S0] F01 — B-BRD-30 — Mâu thuẫn trực tiếp quy tắc tính thuế VAT hằng ngày và số tiền đối soát/công nợ hoàn phí (`VERIFIED`)
- **Ticket:** `GP2-4807`, `GP2-5635` (+ nguồn đối chiếu: `GP2-5193`, `GP2-5194`)
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1307-1311`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:2366-2369`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:2074-2075`
- **Trích:**
  > `GP2-4807` (`1307`, `1310`): `1. Thứ tự tính: công thức → min/max → VAT → làm tròn.` / `C. Tổng quyết toán 11. Tổng quyết toán = Σ giá trị MATCHED − Σ phí trạng thái Áp dụng ± Σ công nợ áp vào kỳ.`
  > `GP2-5635` (`2366`, `2368`): `2. Các cột: STT | Khoản mục | Số lượng GD | [A] Giá trị | Mức phí tạm tính | [B] Phí tạm tính (chưa VAT) | [A] − [B] | Ghi chú.` / `4. Phí tạm tính là phí chưa VAT; kỳ ngày không tính VAT.`
  > `GP2-5194` (`2075` — Comment BA `Trọng Trương Minh`): `- Anh xác nhận lại về phần tính phí tạm tính trên ngày hiện tại mình không tính trên từng giao dịch → Mà đến kì quyết toán → Luồng vận hành mới tính VAT trên tổng số giao dịch hiện có nha em`
- **Vì sao sai:** Cả `GP2-4807` và `GP2-5635` đều đang ở trạng thái `In Progress` nhưng quy định trái ngược nhau về thời điểm và đơn vị tính VAT. `GP2-4807` áp VAT ngay trên từng giao dịch hằng ngày (và tại `AC12` dòng `1380-1382` tính công nợ hoàn bậc tháng `+550.000đ` đã bao gồm 10% VAT), trong khi `GP2-5635` bỏ VAT khỏi kỳ ngày (với cùng bộ số liệu DIBEE ngày 29/10 `85.000.000đ`, `GP2-5635` dòng `2408-2413` ra `84.915.000đ` còn cách trừ VAT từng giao dịch ở `GP2-5194` dòng `1909-1914` ra `84.906.500đ` — chênh `8.500đ`), đồng thời `GP2-5193` dòng `1594` vẫn đòi cả hai biến `DAILY_FEE_EX_VAT` và `DAILY_FEE_VAT`.
- **Cần làm rõ / đề xuất:** Hỏi BA (`Trọng Trương Minh`) & Kế toán đối soát (`OQ-01`): Cập nhật lại `GP2-4807` bỏ bước nhân VAT trên giao dịch lẻ hằng ngày hay tách lưu 2 trường (`fee_ex_vat`, `fee_vat`)? Dòng công nợ hoàn phí cuối tháng (`fee-recalc-monthly`) ghi nhận trước VAT hay sau VAT?

### [S0] F02 — B-BRD-11 / B-BRD-30 — Ba ticket đã huỷ (`resolution = "Won't Do"`) vẫn để `status = Done`, giữ link `blocks` chặn story sống và làm khuyết luồng Kỳ Tháng (`VERIFIED`)
- **Ticket:** `GP2-5194`, `GP2-5195`, `GP2-3081` (+ liên đới: `GP2-5635`, `GP2-5639`, `GP2-5193`)
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:2091-2094`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:2311-2314`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:255-257`
- **Trích:**
  > `GP2-5194` (`2091-2094`): `- [2026-11-19T17:08:56.122+0700] link: '' -> 'This work item blocks GP2-5635'` / `- [2026-11-19T17:08:23.609+0700] resolution: 'Done' -> "Won't Do"` / `- [2026-11-19T17:08:20.336+0700] status: 'To Do' -> 'Done'`
  > `GP2-5195` (`2311-2314`): `- [2026-11-19T17:14:49.115+0700] link: '' -> 'This work item blocks GP2-5639'` / `- [2026-11-19T17:14:30.912+0700] resolution: 'Done' -> "Won't Do"`
  > `GP2-3081` (`255-257`): `- [2026-08-14T16:45:26.787+0700] resolution: 'Done' -> "Won't Do"`
- **Vì sao sai:** Việc đóng ticket bằng trạng thái `Done` kèm `resolution = "Won't Do"` nhưng gắn link `blocks` lên `GP2-5635` (`In Progress`) và `GP2-5639` (`To Do`), đồng thời các commit code (`2076-2088`) vẫn merge vào `testing-1.5.0` dưới mã `GP2-5194`, khiến Dev/QC không thể phân biệt yêu cầu nào đã huỷ hoàn toàn và yêu cầu nào còn hiệu lực. Nghiêm trọng hơn, `GP2-5193` (`1561-1565`) vẫn cho phép cấu hình `Kỳ báo cáo: Ngày, Tháng`, nhưng khi `GP2-5194`/`GP2-5195` bị đánh `"Won't Do"` thì toàn Epic mất sạch đặc tả cho **Kỳ quyết toán Tháng (có tính VAT)** và bước chuyển tiếp từ `Đã xác nhận` (`GP2-5639`) sang `Chờ quyết toán`.
- **Cần làm rõ / đề xuất:** Hỏi PO/BA (`OQ-02`): Xác nhận gỡ link `blocks` sai ngữ nghĩa (đổi sang `is superseded by` nếu đã thay thế), và cho biết luồng lập Kỳ quyết toán Tháng có VAT nằm ở ticket nào?

### [S1] F03 — B-BRD-01 & B-BRD-20 — Story so khớp lõi `GP2-3436` (`UC05`) trống 100% Acceptance Criteria, thiếu Matching Key & điều kiện kích hoạt (`VERIFIED`)
- **Ticket:** `GP2-3436` (+ liên đới: `GP2-3081`)
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:434-450`
- **Trích:**
  > `Sau khi có đủ dữ liệu 2 bên, hệ thống thực hiện so khớp tự động giữa dữ liệu External (đối tác) và Internal (nội bộ), dựa trên bộ rule cấu hình được...`
  > `PRD: https://goopay.atlassian.net/wiki/pages/resumedraft.action?draftId=455016551&draftShareId=1a62d3d0-874b-4f0c-9f34-c1c66bbb8a03`
  > `### Acceptance Criteria` / `(trống)`
- **Vì sao sai:** Story trung tâm của toàn bộ Epic (26 SP) không có bất kỳ AC nào, link PRD trỏ vào bản nháp chưa xuất bản (`resumedraft.action`), không định nghĩa trường khoá ghép cặp (`Matching Key`), không định nghĩa sự kiện kỹ thuật nào xác nhận `"có đủ dữ liệu 2 bên"`, và làm rơi các quy tắc đồng bộ `Incremental/Full` + chống trùng khi huỷ `GP2-3081`.
- **Cần làm rõ / đề xuất:** Hỏi PO/BA (`OQ-05`): Bổ sung AC chính thức (xem khung gợi ý `AC-007.1..007.3` trong `brd_systematized_gp2_2141.md`), xuất bản link PRD, chốt `Matching Key` và điều kiện kích hoạt `UC05`.

### [S1] F04 — B-BRD-32 & B-BRD-21 — Deadlock khoá giao dịch gốc khi Đối tác báo sai lệch hoặc Phản hồi trễ trên Bảng kê (`VERIFIED`)
- **Ticket:** `GP2-5635`, `GP2-5639`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:2355-2356`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:2391-2398`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:2640-2645`
- **Trích:**
  > `GP2-5635` (`2356`, `2391`, `2398`): `6. Giao dịch bị khoá từ lúc vào kỳ: không Reload, không cập nhật lệnh xử lý.` ... `Kỳ đối soát chuyển Bị từ chối và giao dịch được nhả khoá.` ... `Kỳ đối soát chuyển Đã huỷ, giao dịch được nhả khoá.`
  > `GP2-5639` (`2641`, `2645`): `- Kỳ Đối tác báo sai lệch: OPS tra soát, điều chỉnh trên giao dịch gốc, rồi bấm Lập lại...` / `- Đối tác báo sai lệch sau khi kỳ đã Đã xác nhận → ghi Phản hồi trễ, gửi Telegram cho OPS; OPS điều chỉnh trên giao dịch gốc.`
- **Vì sao sai:** `GP2-5635` chỉ định nghĩa nhả khoá giao dịch ở 2 trạng thái nội bộ (`Bị từ chối`, `Đã huỷ`), không có quy tắc mở khoá khi sang `GP2-5639` ở trạng thái `Đối tác báo sai lệch` hoặc `Phản hồi trễ`, khiến OPS bị chính cơ chế khoá chặn không thể điều chỉnh giao dịch gốc để bấm `Lập lại`.
- **Cần làm rõ / đề xuất:** Hỏi BA & OPS Lead (`OQ-17`): Chốt thời điểm hệ thống tự động mở khoá giao dịch gốc khi đối tác báo sai lệch (và với kỳ đã `Đã xác nhận` có `Phản hồi trễ` thì cho mở khoá lập `vN+1` hay xử lý bù trừ vào kỳ kế tiếp?).

### [S1] F05 — B-BRD-30 & B-BRD-31 — Mâu thuẫn 3 chiều về cơ chế đọc nội dung Email và cách tính SLA tự động xác nhận (`VERIFIED`)
- **Ticket:** `GP2-4135`, `GP2-4532`, `GP2-5639`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:742-742`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1067-1068`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1157-1158`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:2620-2631`
- **Trích:**
  > `GP2-4135` (`742`): `- Given CTT không phản hồi mail trong 8 giờ làm việc, When hết thời hạn, Then hệ thống tự động ghi nhận Đã khớp...`
  > `GP2-4532` (`1067`, `1157`): `Hệ thống không đọc nội dung mail.` / `Thời gian chờ phản hồi ... tính liên tục từ lúc gửi thành công, không trừ ngoài giờ hay ngày nghỉ.`
  > `GP2-5639` (`2621`, `2631`): `- Dòng đầu email trả lời có từ khoá "xác nhận" hoặc "sai lệch".` / `- Chỉ đếm giờ làm việc, trừ cuối tuần và ngày lễ; theo giờ Việt Nam (GMT+7).`
- **Vì sao sai:** Ba story quy định 3 quy tắc đếm hạn và parse email khác nhau cho bài toán xác nhận đối soát qua Email (riêng `GP2-4532` dòng `1146` còn chưa chốt gộp hay tách mail CTT, và vì không đọc nội dung mail nên dễ bị email auto-reply nghỉ phép / bounce chặn nhầm).
- **Cần làm rõ / đề xuất:** Hỏi BA & OPS Lead (`OQ-04`): Phân định rõ ranh giới giữa Kênh Mail mức giao dịch (`GP2-4532`), mail CTT (`GP2-4135`) và Email Bảng kê kỳ (`GP2-5639`); chốt quy tắc đếm giờ và lọc auto-reply/bounce.

### [S1] F06 — B-BRD-20 — Khuyết cấu trúc chính sách phí Hoàn tiền, công thức cho chiều `PAYABLE`/`GROSS` và đặc tả `EXPRESSION`/`TIERED` (`VERIFIED`)
- **Ticket:** `GP2-4807`, `GP2-5635` (+ liên đới: `GP2-5193`)
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1288-1291`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1310-1311`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:2368-2369`
- **Trích:**
  > `GP2-4807` (`1288-1291`): `1. Trường cấp Biểu phí: configFeeId, version, partnerCode, partnerType, feeDirection (RECEIVABLE/PAYABLE), collectMethod (NET), mode (SHADOW/LIVE), effectiveFrom, vat, rounding, dailyTierPolicy = HIGHEST, monthlyRecalc.` ... `- Formula hỗ trợ: FIXED, PERCENTAGE (min/max), TIERED, EXPRESSION.`
  > `GP2-5635` (`2369`): `5. Dòng hoàn tiền ghi số dương và được trừ khi cộng tổng. Phí của dòng hoàn tiền tính theo chính sách phí khi hoàn tiền được khai báo trong biểu phí của đối tác.`
- **Vì sao sai:** `GP2-5635` yêu cầu đọc chính sách phí hoàn tiền từ biểu phí nhưng schema `RECON_FEE_CONFIG` ở `GP2-4807` không có trường nào khai báo chính sách này; công thức Tổng quyết toán (`1310`) chỉ đúng với `RECEIVABLE + NET` mà chưa định nghĩa dấu khi `feeDirection = PAYABLE` hoặc `GROSS` (`GP2-5193:1601`); chưa đặc tả biến/toán tử của `EXPRESSION` và cách tính doanh thu tháng khi có hoàn tiền.
- **Cần làm rõ / đề xuất:** Hỏi BA & Kế toán (`OQ-03`): Bổ sung trường chính sách phí hoàn tiền vào schema `RECON_FEE_CONFIG`, chốt công thức cho `PAYABLE`/`GROSS` và cú pháp `EXPRESSION`.

### [S1] F07 — B-BRD-04 — Còn nhiều điểm chưa chốt (`TBD`, `cần xác nhận`, `Cần chốt`) trong các ticket nghiệp vụ active (`VERIFIED`)
- **Ticket:** `GP2-4136`, `GP2-4532`, `GP2-4807`, `GP2-3799`, `GP2-4135`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:900-901`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1061-1061`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1131-1153`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1456-1456`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:601-601`
- **Trích:**
  > `GP2-4136` (`901`): `Technical Design: TBD – Dev/Tech to define (bao gồm tên thư mục, định dạng file, quy ước đặt tên cụ thể).`
  > `GP2-4532` (`1131`, `1146`): `...giới hạn số giao dịch tối đa mỗi lần cập nhật theo lô...` / `- Mail đối soát CTT đang gửi tự động. Cần chốt tái sử dụng cơ chế hiện có hay chuyển sang job mới của Reconcile.`
  > `GP2-4807` (`1456`): `- Job bù tính phí: tần suất TBD.`
- **Vì sao sai:** Các thông số giao tiếp liên đối tác (quy ước thư mục/tên file SFTP với Dibee), ngưỡng giới hạn batch update, tần suất chạy job bù tính phí và phân quyền chạy script rebuild workflow (`GP2-3799:601`) là hợp đồng nghiệp vụ/vận hành bắt buộc phải chốt trước khi nghiệm thu.
- **Cần làm rõ / đề xuất:** Hỏi BA & Tech Lead (`OQ-08`, `OQ-12`, `OQ-14`, `OQ-15`): Điền giá trị chính thức thay thế toàn bộ các điểm `TBD`/`Cần chốt` trên.

### [S1] F08 — B-BRD-40 — Câu AC bị cắt cụt mất vế `/ Then` và mâu thuẫn hành vi Popup khi bấm `Reload` ở `GP2-4532` (`VERIFIED`)
- **Ticket:** `GP2-4532`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1082-1082`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1090-1090`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1106-1107`
- **Trích:**
  > Dòng `1090`: `- Given tập chọn có giao dịch đã quyết toán hoặc của đối tác cần hồ sơ khiếu nại / When OPS bấm Xác nhận & Gửi`
  > Dòng `1082` vs `1106`: `Hệ thống không tự so khớp lại mà hiển thị Popup để OPS chọn luồng cập nhật auto hoặc update bằng thao tác Manual` vs `When OPS bấm Reload lại / Then màn đối soát hiển thị giá trị giao dịch gốc GooPay mới sau điều chỉnh, và trạng thái giao dịch không tự đổi.`
- **Vì sao sai:** Câu AC dòng `1090` mất vế kết quả kỳ vọng (`/ Then ...`), còn hành vi nút `Reload lại` mâu thuẫn giữa Business Rules (có bật Popup chọn luồng auto/Manual) và AC (không có Popup, chỉ cập nhật số hiển thị).
- **Cần làm rõ / đề xuất:** Hỏi BA (`OQ-14`): Bổ sung vế `/ Then` cho dòng `1090` và chốt hành vi duy nhất khi bấm `Reload lại`.

### [S1] F09 — B-BRD-40 — Mâu thuẫn phạm vi `Import công nợ` (`In Scope` vs `OutOfScope`) và viết gộp mã lỗi `00x` không thể kiểm thử đơn trị (`VERIFIED`)
- **Ticket:** `GP2-4807`, `GP2-5193`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1274-1276`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1406-1417`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1600-1600`
- **Trích:**
  > `GP2-4807` (`1274-1276` vs `1406`): `6. Import công nợ / - OPS import file công nợ theo template trên tab Công nợ cấn trừ.` vs `Import công nợ (OutOfScope) / - AC17`
  > `GP2-4807` (`1326`, `1417`) & `GP2-5193` (`1600`): `báo đúng mã lỗi FEE_00x.` / `đánh dấu lỗi CN_00x theo dòng` / `Mã lỗi: SCF_001–SCF_005, SCF_007, SCF_008.`
- **Vì sao sai:** Không thể chốt phạm vi nghiệm thu của `AC17–AC19` khi vừa ghi trong `In Scope` vừa gắn nhãn `(OutOfScope)`; các dải mã lỗi `FEE_00x`, `CN_00x`, `SCF_00x` không có bảng định nghĩa từng mã cụ thể.
- **Cần làm rõ / đề xuất:** Hỏi BA (`OQ-15`): Xác nhận `Import công nợ` thuộc `GP2-4807` hay dời sang Sprint 53, và đính kèm bảng ánh xạ chi tiết từng mã lỗi.

### [S1] F10 — B-BRD-40 & B-BRD-20 — Khuyết giá trị enum `reconcileStatus`, khuyết danh mục 7 mã `DIFF_*` và rủi ro rơi giao dịch `EXTERNAL_ONLY` khi `JOIN theo goopayTransId` (`VERIFIED`)
- **Ticket:** `GP2-3798`, `GP2-3882`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:520-526`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:650-656`
- **Trích:**
  > `GP2-3798` (`520-521`, `525`): `- UC06 chỉ được set 2 trong 6 giá trị enum reconcileStatus: MATCHED ... hoặc DISCREPANCY ... 4 giá trị còn lại (PENDING, PROCESSED, SETTLED) không do UC06 set.` / `- Khi DISCREPANCY, phải gán đúng 1 trong 7 mã DIFF_* chuẩn...` / `- UC07 chỉ lấy các bản ghi có reconcileStatus = "Sai lệch", JOIN theo goopayTransId.`
- **Vì sao sai:** Tổng số enum liệt kê mới là `5` (thiếu 1 giá trị thứ 6), chỉ nêu 1/7 mã `DIFF_AMT` (thiếu 6 mã còn lại và thứ tự ưu tiên), câu lệnh `JOIN theo goopayTransId` sẽ bỏ sót giao dịch thừa phía đối tác (`EXTERNAL_ONLY` không có `goopayTransId`), và `GP2-3882` (`650-656`) tham chiếu mù `"Mục 2.2.2 của PRD"`.
- **Cần làm rõ / đề xuất:** Hỏi BA & Tech Lead (`OQ-06`): Bổ sung đủ 6 giá trị `reconcileStatus`, 7 mã `DIFF_*`, khoá lấy giao dịch `EXTERNAL_ONLY` cho `UC07` và danh sách cột file sFTP.

### [S1] F11 — B-BRD-40 — AC dùng liên từ `"hoặc"` giữa hai cơ chế xử lý lỗi trái ngược tại `GP2-3042` và chống trùng mở tại `GP2-2941` (`VERIFIED`)
- **Ticket:** `GP2-3042`, `GP2-2941`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:158-160`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:84-85`
- **Trích:**
  > `GP2-3042` (`159`): `- Khi import lỗi phải rollback transaction hoặc đánh dấu record lỗi.`
  > `GP2-2941` (`84`): `- Không thu thập trùng dữ liệu theo cơ chế kiểm tra (checksum, file name, transaction batch hoặc cấu hình).`
- **Vì sao sai:** `"rollback transaction"` (huỷ toàn bộ file) và `"đánh dấu record lỗi"` (lưu dòng hợp lệ, tách dòng lỗi) là 2 hành vi đối lập không thể cùng đúng trong 1 ca kiểm thử tự động.
- **Cần làm rõ / đề xuất:** Hỏi BA & Tech Lead (`OQ-07`): Chốt cơ chế xử lý lỗi dòng khi import `External` và khoá chống trùng bắt buộc.

### [S1] F12 — B-BRD-08 & B-BRD-34 — Scope drift sau khi rời `To Do`/`Done` và Description chưa đồng bộ với Comment/Commit thực tế (`VERIFIED`)
- **Ticket:** `GP2-2941`, `GP2-3083`, `GP2-4136`, `GP2-4135`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:122-127`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:405-407`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:902-903`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:930-930`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:822-822`
- **Trích:**
  > `GP2-3083` (`405-407`): `- [2026-11-20T09:13:33.760+0700] description: ...` sau khi `status: 'In Progress' -> 'Done'` ngày `2026-11-11`
  > `GP2-4136` (`930`): `Lê Hải Thanh: Bổ sung loại giao dịch, trạng thái giao dịch và điều kiện xuất dữ liệu, điểu kiện loại trừ (nếu có)`
  > `GP2-4135` (`822`): `[CMS] Remove bank inquiry action and refresh check-status from reconciliation screens`
- **Vì sao sai:** `GP2-2941` để sót mô tả cũ bị gạch bỏ (`68-69`); `GP2-3083` sửa Description 9 ngày sau khi đã `Done`; `GP2-4136` chưa bổ sung loại giao dịch theo comment review và để lẫn `Data Impact` của luồng đọc `Dibee out` (`903`); `GP2-4135` giữ AC bấm gọi lại trạng thái ngân hàng trên CMS (`745`) dù commit đã gỡ nút này.
- **Cần làm rõ / đề xuất:** Hỏi BA & Dev Lead (`OQ-07`, `OQ-09`, `OQ-12`, `OQ-13`): Đồng bộ lại Description cho khớp quyết định mới nhất.

### [S1] F13 — B-BRD-20 — Khuyết định nghĩa điều kiện `"ngày đã chốt"` (`GP2-5635`), lệch tiêu đề `"lưu dữ liệu vào DB"` (`GP2-3082`) và thiếu AC retrigger đơn lẻ (`GP2-3799`) (`VERIFIED`)
- **Ticket:** `GP2-5635`, `GP2-3082`, `GP2-3799`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:2353-2359`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:272-280`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:580-596`
- **Trích:**
  > `GP2-5635` (`2353`, `2359`): `3. Hệ thống lập Kỳ đối soát khi ngày đã chốt...` / `- Ngày chưa chốt → không lập kỳ, gửi Telegram cho OPS.`
  > `GP2-3082` (`272`): `## GP2-3082 — [UC03] Tạo file dữ liệu đối soát chuẩn hoá và lưu dữ liệu vào DB`
- **Vì sao sai:** Chưa định nghĩa sự kiện/mốc giờ đánh dấu `"ngày đã chốt"` (và khi ngày còn giao dịch `DISCREPANCY` có được lập kỳ không); tiêu đề `GP2-3082` yêu cầu lưu DB nhưng thân bài chỉ ghi xuất file; `GP2-3799` có 3 mục In Scope nhưng chỉ có 1 AC cho cảnh báo cutoff.
- **Cần làm rõ / đề xuất:** Hỏi BA & OPS Lead (`OQ-08`, `OQ-10`, `OQ-16`): Định nghĩa tường minh điều kiện `"ngày đã chốt"`, phạm vi lưu DB của `UC03` và AC retrigger của `GP2-3799`.

### [S1] F14 — B-BRD-21 — Thiếu giới hạn nhắc hạn email lặp lại, thiếu ràng buộc trạng thái bấm `Huỷ` kỳ và thiếu kiểm soát Maker-Checker (`VERIFIED`)
- **Ticket:** `GP2-5639`, `GP2-5635`, `GP2-4807`, `GP2-4532`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:2635-2637`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:2398-2399`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1299-1300`
- **Trích:**
  > `GP2-5639` (`2636`): `- Tự động xác nhận = Không → Kỳ đối soát chuyển Quá hạn, nhắc lặp lại, gửi Telegram cho OPS.`
  > `GP2-5635` (`2398`): `7. Kỳ không cần gửi đối tác: OPS bấm Huỷ kèm lý do → Kỳ đối soát chuyển Đã huỷ, giao dịch được nhả khoá.`
- **Vì sao sai:** Gửi email `"nhắc lặp lại"` không có trần số lần dừng; nút `Huỷ` không giới hạn trạng thái cho phép bấm và chưa có cờ ngăn cron job tự động gom lại các giao dịch vừa nhả khoá để lập lại kỳ mới; thao tác bật `LIVE` biểu phí và ghi nhận xác nhận thay đối tác chưa yêu cầu phê duyệt chéo (Maker-Checker).
- **Cần làm rõ / đề xuất:** Hỏi BA, OPS Lead & Kiểm soát nội bộ (`OQ-17`): Chốt số lần nhắc tối đa, ma trận trạng thái được `Huỷ` và quy tắc Maker-Checker.

### [S1] F15 — B-BRD-40 — AC xử lý dữ liệu Ngân hàng tại `GP2-4219` tham chiếu tới `"quy tắc đã định"` chưa được định nghĩa (`VERIFIED`)
- **Ticket:** `GP2-4219`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:974-980`
- **Trích:**
  > `- Given có bản ghi chứa giá trị null hoặc lệch định dạng, When truy vấn chạy qua bản ghi đó, Then hệ thống xử lý theo quy tắc đã định (không dừng toàn bộ batch vì 1 bản ghi lỗi)`
- **Vì sao sai:** Cụm `"xử lý theo quy tắc đã định"` không nêu hành vi đầu ra cụ thể (ghi bảng lỗi, bỏ qua hay gán mặc định), không thể viết kiểm thử tự động pass/fail duy nhất.
- **Cần làm rõ / đề xuất:** Hỏi PO/BA (`OQ-11`): Nêu rõ kết quả đầu ra mong đợi đối với bản ghi Bank bị `null` hoặc lệch định dạng.

### [S1] F16 — B-BRD-33 — Đảo ngược trạng thái phụ thuộc (`PROD-266` đã `Done` dù `is blocked by GP2-4219` đang `UAT`) và bị chặn bởi ticket ngoài Epic (`VERIFIED`)
- **Ticket:** `PROD-266`, `GP2-4219`, `GP2-4807`, `GP2-4532`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:2794-2797`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:961-964`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1237-1240`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1185-1185`
- **Trích:**
  > `PROD-266` (`2795-2797`): `- type: story | status: Done ...` / `- links: is blocked by GP2-4219; is blocked by GP2-4135; is blocked by GP2-4136`
  > `GP2-4219` (`962`): `- type: story | status: UAT ...`
  > `GP2-4807` (`1240`): `- links: is blocked by GP2-4641`
- **Vì sao sai:** Quan hệ `blocks` trên Jira bị dùng ngược chiều giữa ticket PRD và Story triển khai; đồng thời `GP2-4807` bị chặn bởi `GP2-4641` và `GP2-4532` chờ `GP2-4676` (`1185`) nằm ngoài Epic.
- **Cần làm rõ / đề xuất:** Hỏi PO/PM (`OQ-11`, `OQ-18`): Chuẩn hoá lại chiều link phụ thuộc và xác nhận tiến độ của `GP2-4641`, `GP2-4676`.

### [S2] F17 — B-BRD-05 — AC của `GP2-3083` không có cấu trúc kiểm thử và bỏ lửng danh sách trường bằng dấu `…` (`VERIFIED`)
- **Ticket:** `GP2-3083`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:364-379`
- **Trích:** > `- Transaction Status` / `- …` / `- Validate các trường dữ liệu bắt buộc trước khi chuẩn hóa.`
- **Vì sao sai:** Danh sách trường schema chuẩn kết thúc bằng dấu `…` và không chỉ định trường nào là bắt buộc.
- **Cần làm rõ / đề xuất:** Hỏi BA (`OQ-09`): Liệt kê đầy đủ danh sách trường schema chuẩn và trường bắt buộc.

### [S2] F18 — B-BRD-03 — Dùng tính từ mơ hồ không có ngưỡng đo (`"tối ưu"`, `"ổn định"`) (`VERIFIED`)
- **Ticket:** `GP2-4219`, `GP2-4807`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:970-971`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1447-1447`
- **Trích:** > `tối ưu hiệu năng và xử lý dữ liệu thiếu/bất thường` (`GP2-4219:971`) / `- Pipeline đối soát UC01–UC09 phải sinh trạng thái MATCHED ổn định.` (`GP2-4807:1447`)
- **Vì sao sai:** Không có chỉ tiêu thời gian xử lý hay tỷ lệ thành công để nghiệm thu.
- **Cần làm rõ / đề xuất:** Hỏi PO/Tech Lead (`OQ-11`, `OQ-18`): Xác định SLA thời gian chạy hoặc bỏ tính từ cảm tính.

### [S2] F19 — B-BRD-10 — Liên kết chính thức tới 5 ticket hạ tầng/phụ thuộc ngoài tập review (`HYPOTHESIS`)
- **Ticket:** `GP2-2141`, `GP2-2482`, `GP2-4807`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1-4`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:19-22`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1237-1240`
- **Trích:** > `- links: blocks SRE-1478; blocks SRE-1480; blocks SRE-1481` (`GP2-2141:4`) / `- links: blocks SRE-1183` (`GP2-2482:22`) / `- links: is blocked by GP2-4641` (`GP2-4807:1240`)
- **Vì sao sai:** Các ticket `SRE-*` và `GP2-4641` nằm ngoài Epic nên chưa kiểm chứng được rủi ro chặn môi trường triển khai.
- **Cần làm rõ / đề xuất:** Hỏi SRE & PM (`OQ-18`): Kiểm tra trạng thái sẵn sàng của 5 ticket trên.

### [S2] F20 — B-BRD-12 — Nhắc mã Jira ticket phụ thuộc trong nội dung nhưng thiếu `issuelinks` chính thức (`HYPOTHESIS`)
- **Ticket:** `GP2-4532`, `GP2-5193`, `GP2-5194`, `GP2-5195`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1185-1185`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1678-1679`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1996-1996`
- **Trích:** > `- Quy trình phê duyệt (approval-service, GP2-2588, GP2-3721); System task schedule.` (`1679`) / `- GP2-4537 Fields thay thế...` (`1996`) / `pending https://goopay.atlassian.net/browse/GP2-4676` (`1185`)
- **Vì sao sai:** Không gắn `issuelinks` làm đứt truy vết phụ thuộc tự động trên Jira khi lập kế hoạch release.
- **Cần làm rõ / đề xuất:** Hỏi PM/BA (`OQ-18`): Bổ sung liên kết chính thức và xác nhận trạng thái của `GP2-2588`, `GP2-3721`, `GP2-4537`, `GP2-4676`.

### [S2] F21 — B-BRD-22 — Khuyết NFR về dung lượng đính kèm SMTP, SLA xử lý lô lớn, bảo mật credential sFTP & lưu trữ chứng từ (`VERIFIED`)
- **Ticket:** `GP2-2941`, `GP2-4807`, `GP2-5635`, `GP2-5639`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:82-85`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:2376-2381`
- **Trích:** > `8. File đính kèm .xlsx: - Sheet Bảng kê và sheet Data (danh sách giao dịch đối soát).` (`GP2-5635:2376-2378`)
- **Vì sao sai:** Khi đối tác có sản lượng giao dịch lớn, sheet `Data` đính kèm trực tiếp qua Email có nguy cơ vượt trần dung lượng SMTP (~10–25MB); đồng thời chưa có yêu cầu mã hoá secret sFTP và thời hạn lưu trữ chứng từ kế toán.
- **Cần làm rõ / đề xuất:** Hỏi Tech Lead, Security & Kế toán (`OQ-18`): Chốt phương án fallback khi file `.xlsx` lớn, chuẩn quản lý secret sFTP và thời hạn retention.

### [S2] F22 — B-BRD-23 — Thiếu chuẩn làm tròn `rounding`, cắt 4 số cuối MST chi nhánh 13 số, danh sách cột mask PII & múi giờ cắt kỳ (`VERIFIED`)
- **Ticket:** `GP2-3082`, `GP2-3083`, `GP2-4807`, `GP2-5635`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1288-1288`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:2380-2381`
- **Trích:** > `- Mật khẩu mở file là 4 số cuối mã số thuế của đối tác. / - Che thông tin cá nhân của người mua.` (`GP2-5635:2380-2381`)
- **Vì sao sai:** Chưa quy định cách lấy 4 số cuối khi MST có hậu tố chi nhánh `-001` hoặc trống, chưa liệt kê cột PII cần che trong sheet `Data`, chưa định nghĩa enum `rounding` của `RECON_FEE_CONFIG` và encoding/delimiter CSV (`GP2-3082:284`).
- **Cần làm rõ / đề xuất:** Hỏi BA & Security (`OQ-18`): Chuẩn hoá quy tắc cắt MST, danh sách trường PII, enum `rounding` và chuẩn CSV/múi giờ.

### [S2] F23 — B-BRD-41 — Thiếu điều kiện biên `0 giao dịch` trong kỳ đối với các job xuất file sFTP và gửi mail đối soát (`VERIFIED`)
- **Ticket:** `GP2-3882`, `GP2-4136`, `GP2-4532`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:650-652`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:894-896`
- **Trích:** > `- Given đã đến lịch kỳ đối soát đã cấu hình, When job xuất dữ liệu chạy, Then hệ thống xuất toàn bộ giao dịch ở trạng thái cuối của kỳ đó lên thư mục Goopay out` (`GP2-4136:894`)
- **Vì sao sai:** Chưa quy định khi kỳ đối soát có `0` giao dịch (hoặc `0` giao dịch sai lệch) thì tạo file chỉ có header hay bỏ qua không xuất file/không gửi mail.
- **Cần làm rõ / đề xuất:** Hỏi BA (`OQ-16`): Xác nhận hành vi biên khi số lượng bản ghi bằng `0`.

### [S2] F24 — B-BRD-41 — Khuyết AC kiểm thử biên trần `max` phí, ranh giới bậc `2 tỷ`, Bảng kê âm (`Hoàn tiền > Thu hộ`) và nhánh lỗi `SPF/DKIM` (`VERIFIED`)
- **Ticket:** `GP2-4807`, `GP2-5635`, `GP2-5639`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:1348-1360`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:2415-2417`, `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:2622-2627`
- **Trích:** > `- AC3: Given trong ngày có Thu hộ 10.000.000 và Hoàn tiền 200.000 -> TỔNG CỘNG [A] là 9.800.000` (`GP2-5635:2415-2417`)
- **Vì sao sai:** Chưa có AC cho trường hợp Hoàn tiền lớn hơn Thu hộ làm `[A] − [B] < 0`, chạm trần `max = 50.000đ`, đúng ngưỡng `2.000.000.000đ`, email chứa cả 2 từ khoá `"xác nhận"` & `"sai lệch"`, và email trượt `SPF/DKIM`.
- **Cần làm rõ / đề xuất:** Hỏi BA & QC Lead (`OQ-16`): Bổ sung kỳ vọng hiển thị khi `[A] − [B] < 0` và các ca kiểm thử biên còn thiếu.

### [S2] F25 — B-BRD-42 — AC đầu tiên của `GP2-4219` mô tả thao tác truy vấn của Dev thay vì hành vi quan sát được của hệ thống (`VERIFIED`)
- **Ticket:** `GP2-4219`
- **REF:** `/Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md:978-978`
- **Trích:** > `- Given bảng mapping PO đã cung cấp, When Dev truy vấn dữ liệu theo mapping đó, Then kết quả trả về đúng bảng/trường/điều kiện đã định nghĩa`
- **Vì sao sai:** Viết AC theo thao tác lập trình của Dev thay vì đầu ra nghiệp vụ của hệ thống đối soát.
- **Cần làm rõ / đề xuất:** Viết lại theo hành vi hệ thống (đã chuẩn hoá tại `AC-006.1` trong `brd_systematized_gp2_2141.md`).

---

## 4. Audit chéo (B2) — Mâu thuẫn, Chồng chéo & Scope Drift
| Loại | Ticket A | Ticket B / Nguồn đối chiếu | Mô tả đối soát chéo | REF A / REF B (`brd_source_gp2_2141.md`) |
| :--- | :--- | :--- | :--- | :--- |
| **Mâu thuẫn công thức tiền/thuế VAT (`S0`)** | `GP2-4807` (`In Progress`) | `GP2-5635` (`In Progress`) & Comment BA ở `GP2-5194` | `GP2-4807` tính gộp VAT ngay trên từng giao dịch hằng ngày (`công thức → min/max → VAT → làm tròn`); `GP2-5635` quy định kỳ ngày không tính VAT (DIBEE 29/10 lệch `84.915.000đ` vs `84.906.500đ`); comment BA chốt chỉ tính VAT tổng khi đến kỳ quyết toán. | `1307-1311`, `1380-1382` / `2366-2369`, `2075` |
| **Ticket `Won't Do` chặn story sống & hổng Kỳ Tháng (`S0`)** | `GP2-5194`, `GP2-5195` (`Done` / `Won't Do`) | `GP2-5635`, `GP2-5639`, `GP2-5193` | Đóng với `resolution: "Won't Do"` nhưng `status: Done`, giữ link `blocks GP2-5635`/`5639`, có commit merge mang mã `GP2-5194` và làm mất luồng lập Kỳ quyết toán Tháng dù `GP2-5193` vẫn cấu hình kỳ `Tháng`. | `2091-2094`, `2311-2314` / `1561-1565`, `2332`, `2581` |
| **Deadlock vòng đời khoá giao dịch (`S1`)** | `GP2-5635` | `GP2-5639` | `GP2-5635` khoá giao dịch khi vào kỳ và chỉ mở khoá khi `Bị từ chối` hoặc `Đã huỷ`; `GP2-5639` yêu cầu OPS sửa giao dịch gốc khi `Đối tác báo sai lệch` / `Phản hồi trễ` nhưng chưa có bước mở khoá. | `2356`, `2391`, `2398` / `2641`, `2645` |
| **Mâu thuẫn SLA & đọc nội dung Email (`S1`)** | `GP2-4532` (`UAT`) | `GP2-4135` (`Done`) & `GP2-5639` (`To Do`) | `GP2-4532` không đọc nội dung mail và đếm giờ liên tục 24/7; `GP2-4135` đếm `8 giờ làm việc` cho CTT; `GP2-5639` đọc dòng đầu (`"xác nhận"`/`"sai lệch"`) và chỉ đếm giờ làm việc trừ cuối tuần/lễ. | `1067`, `1157` / `742`, `2621`, `2631` |
| **Mâu thuẫn nội tại phạm vi & hành vi (`S1`)** | `GP2-4807`, `GP2-4532` | Chính `AC` trong cùng ticket | `GP2-4807` đưa `Import công nợ` vào `In Scope` nhưng tiêu đề `AC17` ghi `(OutOfScope)`; `GP2-4532` dòng `1082` bật Popup khi `Reload` nhưng AC dòng `1106` không bật Popup. | `1274` vs `1406`; `1082` vs `1106` |
| ** Rơi yêu cầu khi huỷ ticket cũ (`S1`)** | `GP2-3081` (`Done` / `Won't Do`) | `GP2-3436` (`Done`) | `GP2-3081` quy định chi tiết đồng bộ Internal (`Incremental/Full`, idempotent rerun) bị đánh `"Won't Do"` khi gộp sang `GP2-3436`, nhưng `GP2-3436` để trống 100% AC. | `212-230`, `255` / `434-450` |
| **Scope drift & lệch code thực tế (`S1`)** | `GP2-2941`, `GP2-3083`, `GP2-4135` | Changelog & Commit history | `GP2-2941` đổi Task → Story sau 9 ngày In Progress để sót chữ gạch bỏ; `GP2-3083` sửa Description 9 ngày sau khi `Done`; `GP2-4135` giữ AC nút inquiry Bank trên CMS dù commit đã gỡ nút này. | `68-69, 122-125`; `405-407`; `745` vs `822` |
| **Đảo ngược chiều phụ thuộc (`S1`)** | `PROD-266` (`Done`) | `GP2-4219` (`UAT`) | `PROD-266` khai báo `is blocked by GP2-4219` nhưng đã đóng `Done` từ tháng 09/2026 trong khi `GP2-4219` vẫn đang `UAT`. | `2795-2797` / `961-964` |

---

## 5. Dropped (Các báo động giả từ B1 Lint & B5 Gate đã kiểm chứng vật lý và loại bỏ)
- **`B-BRD-01` (Báo thiếu AC nhầm do tiêu đề đánh số hoặc đặt dưới nhãn `Mô tả`):** `GP2-4807` (có 19 AC tại `1314-1423`), `GP2-4532` (có 18 AC tại `1085-1110`), `GP2-3798` (có 6 AC tại `528-536`), `GP2-3799` (có `1. Acceptance Criteria` tại `594-595`), `GP2-3882` (có 3 câu `when/then` dưới nhãn `Mô tả` tại `650-652`), và 3 ticket phi chức năng đã đưa vào `Excluded` (`GP2-2482` Spike Research, `GP2-4445` Task QC, `PROD-266` Ticket Grooming BA).
- **`B-BRD-04` (Bắt nhầm thuật ngữ trạng thái nghiệp vụ & placeholder thiết kế kỹ thuật):** `"Kỳ chưa chốt"` (`GP2-5194:1844`), `"Ngày chưa chốt"` (`GP2-5635:2359`), `"Khi cần xác nhận"` (`GP2-5639:2591, 2614`), và dòng mẫu `Technical Design: TBD – Dev/Tech to define.` ở `GP2-5193:1680`, `GP2-5194:1986`, `GP2-5195:2247`, `GP2-5635:2474`, `GP2-5639:2714`.
- **`B-BRD-09` (Bắt nhầm auto-comment từ GitLab webhook):** `GP2-4807` (`1476`: từ `"thêm"` trong commit message) và `GP2-5193` (`1744`: từ `"instead"` trong commit message refactor).
- **`B-BRD-12` (Bắt nhầm 12 mã quy tắc/ví dụ nội bộ theo regex Jira key):** `CF-0101` (`GP2-4807:1348`), `RK-18` (`GP2-5193:1605`), `RK-01, RK-02, RK-03, RK-06, RK-08, RK-14` (`GP2-5194`), `RK-13` (`GP2-5195:2165`), `ST-3` (`GP2-5194:1822`), `ST-2` (`GP2-5195:2179`), `DIBEE-20261103` (`GP2-5194:1910`, `GP2-5635:2352`).
- **`B-BRD-08` & `B-BRD-03` ngữ cảnh phi yêu cầu:** `GP2-4445:1024` (QC điền link testcase 49s sau khi bấm In Progress), `PROD-266:2825` (BA cập nhật tiến độ trong buổi Grooming PRD), `"nhanh"` ở vế lợi ích User Story (`GP2-3798:506`), `"khi cần"` ở mục `Out of Scope` (`GP2-4135:724`), `"phù hợp"` đã có quy tắc chọn ngay dòng trên (`GP2-5194:1891`, `GP2-5635:2361`), `"khi cần"` trong `"Khi cần xác nhận"` (`GP2-5639:2614`).
- **Finding bị loại tại B5 (`laya_gate`):** `none` — ở lần chạy đầu `06_laya_summary_dg3_20261125T104545.json`, `F03` bị `BLOCK` và `F01/F04/F06/F07/F14` bị `FLAG` do đoạn trích thiếu 2 dòng tiêu đề `## GP2-xxxx`; sau 1 lần bổ sung dòng tiêu đề ticket vào `REF` theo đúng quy tắc `SKILL.md:54` (`claims_dg3_gp2_2141_v2.json`), cả `16/16` finding `S0/S1` đều đạt `ACCEPT` (`gate=PASS`).

---

## 6. Bằng chứng
- **B0 Intake (`fetch_jira.py`):** `EV-20261125T101425-44dc` (`exit=0`, `23` tickets, `0` email thô lộ lọt).
- **B1 Lint (`lint.py`):** `EV-20261125T101443-e85a` (`exit=0`, `lint_gp2_2141.json`).
- **B4 Traceability Check (`trace_check.py`):** `EV-20261125T103933-2b89` (`exit=0`, `requirements=22`, `tickets=23`, `covered=16`, `excluded=7`, `errors=[]`).
- **B5 Decision Gate (`laya_gate.py`):** `06_laya_summary_dg3_20261125T104756.json` (`gate=PASS`, `16/16` claims `ACCEPT`), `06_laya_summary_dg3review_20261125T104811.json` (`gate=PASS`, Propose-Only 0 source diff); lịch sử đầy đủ gồm `06_laya_summary_dg0_20261125T100337.json` (`PASS`), `06_laya_summary_dg1_20261125T100522.json` (`PASS`), `06_laya_summary_dg3_20261125T104545.json` (`BLOCK` trước khi gắn dòng tiêu đề ticket vào `REF`), `06_laya_summary_dg3review_20261125T104143.json` (`BLOCK` do truyền `--repo agent` quét nhầm working tree chưa commit ngoài phạm vi task).

---

## 7. Danh sách Open Questions cần User / BA / PO chốt (Ưu tiên từ `S0` → `S2`)
1. **`OQ-01` [S0 — BA & Kế toán]:** Thống nhất quy tắc VAT giữa `GP2-4807` và `GP2-5635`: bỏ nhân VAT trên từng giao dịch hằng ngày ở `GP2-4807` hay tách lưu 2 cột `fee_ex_vat`/`fee_vat`? Công nợ hoàn bậc phí cuối tháng (`fee-recalc-monthly`) ghi trước VAT hay sau VAT?
2. **`OQ-02` [S0 — PO / BA]:** Xử lý dứt điểm `GP2-5194` & `GP2-5195` (`status: Done`, `resolution: "Won't Do"`, đang `blocks GP2-5635`/`5639`): gỡ link `blocks` và xác nhận luồng lập **Kỳ quyết toán Tháng (có tính VAT)** cùng bước chuyển sang `Chờ quyết toán` nằm ở ticket nào?
3. **`OQ-03` [S1 — BA & Kế toán]:** Bổ sung trường chính sách phí hoàn tiền vào JSON `RECON_FEE_CONFIG`, công thức Tổng quyết toán cho chiều `PAYABLE`/`GROSS`, cách tính `TIERED` (All-units vs Progressive) và cú pháp `EXPRESSION`.
4. **`OQ-04` [S1 — BA & OPS Lead]:** Thống nhất cách đếm hạn phản hồi (giờ làm việc vs liên tục 24/7) và đọc nội dung email giữa `GP2-4135` (CTT), `GP2-4532` (Kênh Mail) và `GP2-5639` (Bảng kê); cách lọc auto-reply/bounce mail ở `GP2-4532`.
5. **`OQ-05` [S1 — PO / BA]:** Phê duyệt bộ AC cho `GP2-3436` (`UC05`), xuất bản link PRD draft, chốt `Matching Key`, điều kiện `"đủ dữ liệu 2 bên"` và kế thừa yêu cầu `Incremental/Full` từ `GP2-3081`.
6. **`OQ-06` [S1 — BA & Tech Lead]:** Cung cấp đủ 6 giá trị `reconcileStatus`, 7 mã `DIFF_*` kèm thứ tự ưu tiên (`GP2-3798`), danh sách cột file sFTP (`GP2-3882`) và khoá lấy giao dịch `EXTERNAL_ONLY` (`goopayTransId = NULL`).
7. **`OQ-07` [S1 — BA & Tech Lead]:** Chốt lỗi dòng ở `GP2-3042` là rollback cả file hay đánh dấu dòng lỗi; chốt khoá chống trùng cố định ở `GP2-2941`/`GP2-3042`.
8. **`OQ-08` [S1 — Tech Lead & OPS]:** Chốt quyền chạy `scripts/generate-partner-workflows.mjs` và giao diện retrigger 1 đối tác ở `GP2-3799`.
9. **`OQ-09` [S1 — BA]:** Điền đầy đủ các trường thay cho dấu `…` và xác nhận nội dung sửa sau `Done` ngày `20/11/2026` ở `GP2-3083`.
10. **`OQ-10` [S1 — BA]:** Làm rõ cụm `"và lưu dữ liệu vào DB"` trên tiêu đề `GP2-3082`.
11. **`OQ-11` [S1 — PO / BA]:** Chốt quy tắc xử lý bản ghi Bank `null`/lệch định dạng, SLA hiệu năng ở `GP2-4219` và sửa chiều link ngược với `PROD-266`.
12. **`OQ-12` [S1 — BA & Tech Lead]:** Chốt thư mục, định dạng, quy ước đặt tên file và loại giao dịch xuất SFTP `Goopay out` cho Dibee ở `GP2-4136`.
13. **`OQ-13` [S1 — BA & Dev Lead]:** Xác nhận thiết kế hiện tại của `UC08` tra cứu trạng thái Bank sau khi commit `822` gỡ nút inquiry trên CMS (`GP2-4135`).
14. **`OQ-14` [S1 — BA]:** Điền vế `/ Then` bị cụt ở dòng `1090`, chốt giới hạn max batch update, bộ lọc tối thiểu và giải quyết mâu thuẫn có/không bật Popup khi bấm `Reload` ở `GP2-4532`.
15. **`OQ-15` [S1 — BA]:** Chốt `Import công nợ` (`AC17–AC19`) thuộc `GP2-4807` hay dời sang Sprint 53; cung cấp bảng mã lỗi chi tiết `FEE_00x`, `CN_00x`, `CFG_00x`, `SCF_00x` và tần suất `Job bù tính phí`.
16. **`OQ-16` [S1 — BA & OPS Lead]:** Định nghĩa sự kiện `"ngày đã chốt"`, hành vi khi kỳ có `0` giao dịch và cách hiển thị khi Hoàn tiền > Thu hộ (`[A] − [B] < 0`) trên `GP2-5635`.
17. **`OQ-17` [S1 — BA, OPS & Kiểm soát nội bộ]:** Quy tắc mở khoá giao dịch gốc khi `Đối tác báo sai lệch` / `Phản hồi trễ` (`GP2-5639`), trạng thái được phép bấm `Huỷ` kỳ (`GP2-5635`), số lần nhắc hạn email tối đa và quy tắc Maker-Checker.
18. **`OQ-18` [S2 — BA, Tech Lead, Security & SRE]:** Cắt 4 số cuối MST chi nhánh 13 số, cột mask PII, giới hạn đính kèm SMTP `.xlsx`, chính sách lưu trữ chứng từ (retention) và trạng thái các ticket phụ thuộc ngoài Epic (`GP2-4641`, `GP2-4676`, `GP2-4537`, `GP2-2588`, `GP2-3721`, `SRE-*`).
