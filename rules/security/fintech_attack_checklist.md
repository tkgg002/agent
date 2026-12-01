# Fintech Adversarial Security Checklist (`FSEC-*`)

> **Kế thừa không nhân bản (ADR-07):** Checklist này chuyên biệt hóa cho kiểm toán đối kháng toàn repo của `/attack_security` bằng cách ánh xạ trực tiếp sang bộ luật hiện hữu tại `rules/review/base/security.md` (`B-SEC-*`), `rules/review/base/logic.md` (`B-LOG-*`), và `rules/review/packs/fintech.md` (`F-SEC-*`, `F-LOG-*`, `F-CON-*`).
> **Nguyên tắc Evidence-Driven:** Mọi mục chỉ thành `FINDING-ID` khi chỉ ra được `REF: <path>:<line|start-end>`, `call_flow`, và `attack_scenario` cụ thể trong code. Không đủ bằng chứng runtime → đánh `HYPOTHESIS` (cấm xếp `Critical`).

---

## Trụ cột 1: Toàn vẹn Giao dịch & Xử lý Đồng thời (`transaction_integrity`)
| Mã | Ánh xạ Luật gốc | Câu hỏi đối kháng (Attacker View) | Mức mặc định |
| :--- | :--- | :--- | :---: |
| **FSEC-TXN-01** | `F-LOG-04`, `B-LOG-09` | Có mẫu read-then-write kiểm tra số dư/hạn mức ngoài câu lệnh ghi nguyên tử (`UPDATE ... WHERE balance >= ?` / `SELECT ... FOR UPDATE` / OCC version) cho phép gửi đồng thời nhiều request gây chi tiêu kép không? | `Critical` |
| **FSEC-TXN-02** | `F-LOG-02`, `B-SEC-16` | Endpoint/consumer ghi tiền có thiếu `idempotency_key` bắt buộc hoặc thiếu ràng buộc `UNIQUE` tầng DB khiến retry từ client / redelivery từ Kafka/NATS ghi lặp giao dịch không? | `Critical` |
| **FSEC-TXN-03** | `F-LOG-03`, `B-LOG-14` | Trừ ví và ghi sổ cái (hoặc ghi DB + phát event thanh toán) có tách rời ngoài 1 transaction/outbox khiến lỗi giữa chừng hoặc timeout tạo trạng thái lệch sổ cái không? | `Critical` |
| **FSEC-TXN-04** | `F-LOG-01`, `F-LOG-06`, `B-LOG-05` | Luồng tính tiền/phí/tỷ giá có chấp nhận `amount <= 0`, số âm đảo chiều debit thành credit, tràn số (overflow), dùng `float`/`double`, hoặc trộn lẫn 2 loại `currency` khác nhau không? | `Critical` |
| **FSEC-TXN-05** | `F-LOG-05`, `B-LOG-10` | Máy trạng thái giao dịch (`PENDING → SUCCESS/FAILED/REVERSED`) có cho phép nhảy trạng thái trái phép (vd: hoàn tiền lặp trên đơn đã `REVERSED`, hoặc race giữa `cancel` và `capture`) không? | `High` |
| **FSEC-TXN-06** | `B-LOG-10`, `B-LOG-12`, `B-LOG-13` | Async consumer/cron/SQL trigger (Kafka, NATS JetStream, worker) có ack trước khi ghi bền, mất tính liên tục cursor/watermark, hoặc thiếu lock TTL/fencing giữa multi-worker gây xử lý trùng không? | `High` |

---

## Trụ cột 2: Xác thực, Phân quyền & Ranh giới Hệ thống (`authn_authz_boundary`)
| Mã | Ánh xạ Luật gốc | Câu hỏi đối kháng (Attacker View) | Mức mặc định |
| :--- | :--- | :--- | :---: |
| **FSEC-AUTH-01** | `B-SEC-11`, `F-SEC-03` | Truy cập/khởi tạo giao dịch theo `account_id` / `wallet_id` / `order_id` có kiểm tra quyền sở hữu (`owner_id` / `tenant_id`) ở tầng truy vấn không, hay attacker chỉ cần đổi ID trong body/path để thao tác ví người khác (IDOR/BOLA)? | `Critical` |
| **FSEC-AUTH-02** | `F-SEC-02`, `B-SEC-12` | Webhook/callback thanh toán từ đối tác (PSP, ngân hàng, ví) có thiếu xác thực chữ ký HMAC/RSA (dùng constant-time compare), thiếu kiểm tra cửa sổ `timestamp`, hoặc thiếu chống replay (`nonce`/`event_id`) cho phép giả mạo thông báo nạp/thanh toán thành công không? | `Critical` |
| **FSEC-AUTH-03** | `B-SEC-10`, `B-SEC-18` | Có endpoint nội bộ, admin, debug, đối soát thủ công, hoặc route hoàn tiền/chỉnh hạn mức bị gắn vào router public mà thiếu auth/RBAC middleware hay mTLS/IP allowlist không? | `Critical` |
| **FSEC-AUTH-04** | `F-SEC-03`, `B-SEC-13` | Thao tác rủi ro cao (chuyển tiền lớn, đổi tài khoản thụ hưởng, nâng hạn mức, đổi thông tin KYC) có cho phép vượt qua bước xác thực thứ hai (OTP/PIN/MFA) hoặc lạm dụng mass-assignment (client tự gửi `status=APPROVED`, `fee=0`, `role=admin`) không? | `High` |
| **FSEC-AUTH-05** | `B-SEC-05`, `B-SEC-06`, `B-SEC-09` | Input từ API/webhook/queue có chảy thẳng vào SQL/NoSQL/shell/template/file-path (traversal) hoặc SSRF (gọi callback URL do client cung cấp mà không allowlist host nội bộ) không? | `Critical` |
| **FSEC-AUTH-06** | `B-SEC-14`, `B-SEC-15`, `B-SEC-16` | Token/OTP/session có dùng PRNG yếu, thiếu giới hạn số lần thử sai (brute-force), thiếu thời gian hết hạn, hoặc chấp nhận hạ cấp thuật toán JWT (`alg=none`) không? | `High` |

---

## Trụ cột 3: Bảo vệ Dữ liệu Nhạy cảm & Bí mật Cấu hình (`sensitive_data_secrets`)
| Mã | Ánh xạ Luật gốc | Câu hỏi đối kháng (Attacker View) | Mức mặc định |
| :--- | :--- | :--- | :---: |
| **FSEC-DATA-01** | `B-SEC-01`, `F-SEC-04` | Khóa bí mật đối tác (HMAC secret, merchant private key, DB/Redis/Kafka URI có mật khẩu, API key) có bị hardcode trong source, file cấu hình commit, hoặc dùng giá trị mặc định yếu không? | `Critical` |
| **FSEC-DATA-02** | `F-SEC-01`, `B-SEC-02` | Dữ liệu thanh toán & định danh (PAN, CVV, OTP, PIN, số tài khoản, CCCD/CMND, session token) có bị ghi thô ra ứng dụng log, structured error log, HTTP response, hoặc đẩy thô lên message queue / luồng đồng bộ dữ liệu mà không mask/tokenize không? | `Critical` |
| **FSEC-DATA-03** | `B-SEC-03`, `B-SEC-04` | Thông báo lỗi trả về client hoặc URL/query string có làm lộ stack trace, câu SQL, cấu trúc bảng sổ cái, token xác thực, hoặc bí mật nội bộ không? | `High` |
| **FSEC-DATA-04** | `F-SEC-05`, `B-SEC-19` | Dữ liệu nhạy cảm lưu trữ tại DB/cache/object storage có thiếu mã hoá hoặc kiểm soát vòng đời (TTL file export/temp); audit trail thao tác tiền có bị ghi thiếu hoặc cho phép sửa/xoá không? | `High` |
| **FSEC-DATA-05** | `B-SEC-13`, `B-SEC-17` | Kết nối tới cổng thanh toán / ngân hàng / DB có tắt kiểm tra chứng chỉ TLS (`InsecureSkipVerify`, `rejectUnauthorized: false`), mở CORS `*` kèm credentials, hoặc phụ thuộc thư viện nhạy cảm chưa pin phiên bản không? | `Medium` |

---

## Giới hạn Tương tác & An toàn (Hard Guardrails)
- **KHÔNG** tạo mã khai thác thực thi, payload SQLi/XSS/RCE sống, lệnh `curl` bắn mục tiêu, hay hướng dẫn chạy công cụ tấn công tự động.
- Mọi trích dẫn mã nguồn có chứa bí mật/PII thật phải mask ngay (`***`) trước khi ghi vào `findings_<suffix>.json` hoặc `attack_report_<suffix>.md`.
