TÀI LIỆU KỸ THUẬTTÍCH HỢP THANH TOÁN CPQR
SỬ DỤNG CHO ĐỐI TÁCTÍCH HỢP VỚI GOOPAY
THÔNG TIN THAY ĐỔI
| Phiên bản | Thời gian | Người thực hiện | Nội dung thay đổi |
| 1.0 | 25-11-2026 | Lê Minh Tú (<masked-email>) | Khởi tạo tài liệu |
MỤC LỤC
THÔNG TIN CHUNG
MỤC ĐÍCH, ĐỐI TƯỢNG, PHẠM VI
Mục đích:
Tài liệu mô tả các thông tin kỹ thuật, sử dụng để hệ thống của đối tác kết nối với GooPay, thu tiền bằng mã QR do khách hàng xuất trình trên ứng dụng ví GooPay (CPQR).
Đối tượng:
Tài liệu này được cung cấp cho bộ phận phụ trách kỹ thuật của đối tác sử dụng trong quá trình xây dựng kết nối giữa hai hệ thống.
Phạm vi:
Mô tả luồng thanh toán CPQR do thiết bị chấp nhận thanh toán (POS / máy quét) của đối tác khởi tạo.
Mô hình kết nối giữa các hệ thống.
Thông tin cần thiết trước khi kết nối, cách xác thực và ký dữ liệu.
04 API GooPay cung cấp: Resolve Identity, Charge, Cancel-or-Refund, Transaction Query.
Ngoài phạm vi: luồng liên kết ví (theo tài liệu riêng); cách đối tác tính giá trị đơn hàng. Trong luồng này GooPay không gọi API nghiệp vụ nào của đối tác.
THUẬT NGỮ VÀ VIẾT TẮT
| STT | Từ | Diễn giải |
| 1 | BE | Backend |
| 2 | BE GooPay | Hệ thống Backend của GooPay. |
| 3 | Ví GooPay | Ứng dụng di động ví GooPay được sử dụng bởi khách hàng. |
| 4 | BE đối tác | Hệ thống Backend của đối tác. |
| 5 | API | Application Programming Interface – giao diện giao tiếp ứng dụng. |
| 6 | CPQR | Customer-Presented QR – mã QR do khách hàng xuất trình.  Khách hàng mở mã QR thanh toán trên ví GooPay, thiết bị của đối tác (POS / máy quét) quét mã đó để trừ tiền ví (giống quẹt thẻ: khách đưa, người bán quét).  Mã CPQR là chuỗi ngẫu nhiên, hết hạn sau 60 giây, chỉ dùng một lần, không chứa tên, số điện thoại hay số ví; chỉ GooPay tra ra được tài khoản từ mã.  Mã được dùng (hết hiệu lực) ngay khi GooPay nhận Charge; sau đó mã có hết hạn trong lúc GooPay đang xử lý cũng không ảnh hưởng đến kết quả. Mã đã được Resolve trước khi hết hạn được dùng cho Charge thêm tối đa 10 giây sau thời điểm hết hạn (tính theo giờ GooPay nhận Charge). Mã chưa từng Resolve không có khoảng thêm này. Đối tác nên gọi Resolve rồi Charge liền nhau. |
| 7 | POS | Thiết bị / ứng dụng chấp nhận thanh toán của đối tác, dùng để quét mã CPQR. |
| 8 | Merchant | Đơn vị nhận tiền của giao dịch, được GooPay cấp merchantId. |
| 9 | API key / Secret key | Khóa GooPay cấp cho đối tác: API key gửi trong header để xác định đối tác, Secret key dùng để tạo chữ ký GP-SIGN (không gửi đi). |
| 10 | bodySign | Chữ ký RSA trên nội dung body. Đối tác ký request bằng private key của mình; GooPay ký dữ liệu phản hồi bằng private key GooPay. |
| 11 | partnerUserId | Mã định danh cố định GooPay cấp cho một tài khoản ví GooPay khi làm việc với một đối tác; không chứa tên, số điện thoại, số ví. |
| 12 | orderId | Mã lệnh thanh toán do đối tác tạo, không trùng nhau. Gửi lại cùng orderId thì GooPay không trừ tiền lần nữa. Dùng để đối soát. |
| 13 | Hủy / hoàn tiền | Dùng API Cancel-or-Refund cho một lệnh Charge không hoàn tất được đơn hàng: chưa trừ tiền thì GooPay hủy lệnh, đã trừ tiền thì GooPay hoàn đủ. |
| 14 | Đối soát T+1 | Ngày hôm sau đối chiếu giao dịch giữa đối tác, GooPay và merchant. |
LUỒNG THANH TOÁN
Luồng thanh toán CPQR tại điểm bán của đối tác:
Bước 1: Khách hàng mở mã CPQR trên ví GooPay.
Bước 2: POS của đối tác quét mã, gửi yêu cầu thanh toán về BE đối tác.
Bước 3 (tùy chọn): BE đối tác gọi Resolve Identity để nhận diện khách hàng (partnerUserId), ví dụ để áp ưu đãi. Resolve lỗi, timeout hoặc mã không hợp lệ: không thanh toán.
Bước 4: Đối tác xác định số tiền cần thanh toán. Đơn hàng có số tiền bằng 0 vẫn gọi Charge để GooPay ghi nhận giao dịch.
Bước 5: BE đối tác tạo orderId duy nhất trên toàn bộ GP-MERCHANT-CODE (không theo từng merchantId) và gọi Charge.
Bước 6: transactionStatus = SUCCESS: hoàn tất đơn hàng. FAILED: không hoàn tất đơn hàng. PROCESSING, UNKNOWN hoặc chưa rõ kết quả (xem mục 1.8): không hoàn tất đơn hàng, không tạo lệnh mới, gọi Cancel-or-Refund trên chính orderId gốc. SUCCESS nhưng đối tác không hoàn tất được đơn hàng: gọi Cancel-or-Refund. Đơn hàng 0đ chưa rõ kết quả: gọi lại Charge cùng orderId hoặc dùng Query (đơn 0đ không hủy được).
Bước 7: compensationStatus = CANCELED / REFUNDED: kết thúc. PROCESSING: gọi lại cùng originalOrderId hoặc dùng Transaction Query. FAILED: chuyển đối soát / xử lý thủ công.
Bước 8: Ngày hôm sau, đối tác dùng Transaction Query để đối soát T+1.
MÔ HÌNH KẾT NỐI
Hệ thống BE đối tác kết nối với BE GooPay thông qua Internet (HTTPS/TLS), sử dụng RESTful API để làm phương thức giao tiếp và JSON (UTF-8) để mô tả dữ liệu.
Để gọi đến được hệ thống BE GooPay, đối tác cần cung cấp cho GooPay danh sách IP public mà đối tác sử dụng để chúng tôi whitelist, riêng cho từng môi trường.
Mỗi request gồm hai lớp bảo vệ: chữ ký GP-SIGN trong header (HMAC bằng Secret key) và chữ ký bodySign trong body (RSA bằng private key của đối tác). Mọi phản hồi thành công đều kèm bodySign do GooPay ký để đối tác kiểm tra tính toàn vẹn.
THÔNG TIN MÔI TRƯỜNG
Đối tác khi bắt đầu tích hợp với GooPay sẽ nhận được thông tin tích hợp từ bộ phận vận hành, bao gồm các thông tin sau.
Merchant Code: mã định danh của đối tác trên hệ thống GooPay.
API key: khóa API, đính kèm trong mọi request đến hệ thống GooPay.
Secret key: khóa bí mật, dùng để tạo chữ ký GP-SIGN; không gửi đi trong request.
Public key GooPay: dùng để kiểm tra bodySign trong phản hồi của GooPay.
Danh sách merchantId (đơn vị nhận tiền) đối tác được phép dùng.
Đối tác gửi cho GooPay public key RSA của mình qua kênh an toàn; GooPay dùng key này để kiểm tra bodySign của request. Mỗi môi trường dùng bộ khóa riêng. Các thông tin này cần được bảo mật, đối tác chỉ giao cho những nhân sự phụ trách.
Thông tin đường dẫn API khi gọi đến các môi trường
| STT | Môi trường | Đường dẫn |
| 1 | Tích hợp (Sandbox) | https://openapi-testing.goopay.vn/pg |
| 2 | Thực tế (Production) | Cung cấp sau khi nghiệm thu |
{{baseUrl}} trong các ví dụ CURL ở mục 2 là đường dẫn ở bảng trên, ví dụ Sandbox: https://openapi-testing.goopay.vn/pg/api/v1/cpqr/charge.
PHƯƠNG PHÁP XÁC THỰC
Tất cả API gọi đến BE GooPay bắt buộc phải có các trường thông tin được mô tả bên dưới tại request header để xác thực.
Content-Type: application/json
GP-MERCHANT-CODE: Merchant Code của đối tác (xem thông tin tại mục 1.5).
GP-API-KEY: API key (xem thông tin tại mục 1.5).
GP-TIMESTAMP: thời điểm gọi request, epoch timestamp đến mili giây (13 chữ số, ví dụ: 1795575605000). Lệch quá 5 phút so với giờ GooPay thì request bị từ chối.
GP-SIGN: chữ ký tạo bằng Secret key, xem các bước tạo chữ ký bên dưới.
Thiếu header, sai API key, sai GP-SIGN hoặc GP-TIMESTAMP lệch quá 5 phút: từ chối với mã 401 ERR_AUTH (HTTP 401). Sai bodySign: từ chối với mã 3028 (xem mục 4).
PHƯƠNG PHÁP TẠO CHỮ KÝ
Mỗi request được ký theo hai bước: ký body (bodySign) rồi ký header (GP-SIGN).
Bước 1: Tạo bodySign (RSA)
Lấy body JSON sẽ gửi, bỏ trường bodySign, sắp xếp tên trường theo thứ tự a → z ở mọi cấp, rồi chuyển thành chuỗi JSON không có khoảng trắng:
[Chuỗi ký body] = JSON.stringify(sắp xếp key a → z của body, không gồm bodySign)
Ký chuỗi trên bằng thuật toán SHA256withRSA với private key của đối tác, mã hóa kết quả bằng base64, rồi gán vào trường bodySign của body. Khóa RSA tối thiểu 2048-bit, padding PKCS#1 v1.5; public key trao đổi dạng PEM X.509/SPKI (dòng đầu -----BEGIN PUBLIC KEY-----). Code mẫu Java dùng HexFormat yêu cầu JDK 17 trở lên.
Bước 2: Tạo GP-SIGN (HMAC)
Nối liền các giá trị sau, không có dấu phân cách; mỗi API dùng danh sách trường riêng, ghi ở dòng "Chuỗi ký GP-SIGN" của API đó (mục 2):
[pre-sign data] = GP-MERCHANT-CODE + GP-API-KEY + GP-TIMESTAMP + <các trường ở dòng "Chuỗi ký GP-SIGN" của API, theo đúng thứ tự>
Danh sách trường của mỗi API đã gồm bodySign ở cuối; không nối thêm bodySign lần nữa.
Trường số được chuyển thành chuỗi (ví dụ 6000 thành "6000"); trường không gửi được tính là chuỗi rỗng. Dùng thuật toán HMAC-SHA256 với Secret key để mã hóa chuỗi trên, lấy kết quả dạng hex (64 ký tự, chữ thường) gán vào header GP-SIGN.
Ví dụ: bên dưới là đoạn code ví dụ cho cả hai bước ở một vài ngôn ngữ lập trình thông dụng.
JavaScript
const crypto = require("crypto");
function sortKeys(value) {
if (Array.isArray(value)) return value.map(sortKeys);
if (value !== null && typeof value === "object") {
return Object.keys(value).sort().reduce((sorted, key) => {
sorted[key] = sortKeys(value[key]);
return sorted;
}, {});
}
return value;
}
function createBodySign(body, partnerPrivateKeyPem) {
const { bodySign, ...unsigned } = body;
const content = JSON.stringify(sortKeys(unsigned));
return crypto.sign("sha256", Buffer.from(content, "utf8"), partnerPrivateKeyPem).toString("base64");
}
function createGpSign(merchantCode, apiKey, timestamp, body, signFields, secretKey) {
const fieldValues = signFields.map(field => (body[field] === undefined || body[field] === null ? "" : String(body[field])));
const preSign = merchantCode + apiKey + timestamp + fieldValues.join("");
return crypto.createHmac("sha256", secretKey).update(preSign).digest("hex");
}
const body = { orderId: "ORD_20261125_000123", amount: 6000 /* ... */ };
body.bodySign = createBodySign(body, partnerPrivateKeyPem);
const timestamp = String(Date.now());
const gpSign = createGpSign(merchantCode, apiKey, timestamp, body,
["orderId", "amount", "merchantId", "requestId", "bodySign"], secretKey);
Java
ObjectMapper mapper = new ObjectMapper()
.configure(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS, true);
Map<String, Object> unsigned = new HashMap<>(body);
unsigned.remove("bodySign");
String content = mapper.writeValueAsString(mapper.convertValue(unsigned, TreeMap.class));
Signature signer = Signature.getInstance("SHA256withRSA");
signer.initSign(partnerPrivateKey);
signer.update(content.getBytes(StandardCharsets.UTF_8));
String bodySign = Base64.getEncoder().encodeToString(signer.sign());
String preSign = merchantCode + apiKey + timestamp + orderId + amount + merchantId + requestId + bodySign;
Mac mac = Mac.getInstance("HmacSHA256");
mac.init(new SecretKeySpec(secretKey.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
String gpSign = HexFormat.of().formatHex(mac.doFinal(preSign.getBytes(StandardCharsets.UTF_8)));
CHỮ KÝ PHẢN HỒI
Phản hồi thành công (code = 1) có trường data.bodySign do GooPay ký trên phần data theo đúng cách ở Bước 1 (bỏ bodySign, sắp xếp key a → z, ký SHA256withRSA, base64) bằng private key GooPay. Phản hồi bị từ chối (code ≠ 1) không có bodySign.
Đối tác kiểm tra data.bodySign bằng public key GooPay trước khi sử dụng dữ liệu phản hồi.
Lưu ý: với Charge và Cancel-or-Refund, các trường hợp sau phải coi là chưa rõ kết quả (UNKNOWN): mã 1108, mã 2, HTTP 5xx, timeout, hoặc code = 1 nhưng thiếu / sai data.bodySign. Khi đó đối tác không hoàn tất đơn hàng, không tạo lệnh mới, gọi Cancel-or-Refund trên orderId gốc (riêng đơn 0đ: gọi lại Charge cùng orderId hoặc dùng Query vì không hủy được). Không được coi là thất bại.
Lưu ý kỹ thuật khi tích hợp:
Xác minh data.bodySign PHẢI thực hiện trên raw JSON (Map/AST), không map vào DTO tĩnh bỏ qua trường null; sắp key theo code-point a→z ở mọi cấp, chuyển về JSON không khoảng trắng và không escape thêm (Go: SetEscapeHTML(false) + sort key; Python: json.dumps(separators=(',',':'), ensure_ascii=False, sort_keys=True); PHP: JSON_UNESCAPED_SLASHES|JSON_UNESCAPED_UNICODE; Java: Jackson ObjectMapper/JsonNode giữ nguyên kiểu số nguyên, tránh Gson.fromJson(raw, Map.class) vì Gson ép amount 6000 thành 6000.0). Verify sai do serializer khác nhau sẽ khiến đối tác tự động hoàn tiền hàng loạt các đơn đã trừ tiền thành công.
Luôn đọc trường code trong body để phân nhánh xử lý; KHÔNG bắt lỗi theo HTTP status. Mọi lỗi nghiệp vụ đều trả HTTP 417 — cấu hình HTTP client sao cho không ném exception ở mã 4xx.
paymentArtefact: truyền nguyên chuỗi máy quét đọc được (String, tối đa 1024 ký tự); KHÔNG hardcode regex 29 ký tự để không gãy tương thích khi GooPay nâng phiên bản QR.
Nullability trong data phản hồi: các trường có thể nhận giá trị null tùy API gồm — Charge: partnerTransactionId, reasonCode, reasonMessage; Cancel-or-Refund: reasonCode, reasonMessage; Query: partnerTransactionId, compensationStatus, compensationTime (Query KHÔNG có reasonCode/reasonMessage). Tất cả các trường còn lại trong bảng Response của từng API luôn có giá trị (không null). Với transactionStatus = NOT_FOUND ở Query: xem chi tiết ở bảng Response Mục 2.5 (compensationStatus/compensationTime phản ánh lệnh Cancel đã ghi nhận, không null).
Ví dụ Response khi code ≠ 1 (lỗi nghiệp vụ, HTTP 417): {"code": 1602, "message": "QR đã hết hạn hoặc đã dùng", "data": null}
orderId: duy nhất trên toàn bộ GP-MERCHANT-CODE (không theo từng merchantId), tối đa 64 ký tự; nên dùng chữ, số, dấu '-' và '_'; không chứa khoảng trắng.
Khi lệnh hoàn tiền trả PROCESSING, đối tác polling lại bằng Query với chu kỳ giãn dần (gợi ý 2–5 giây, có ngưỡng dừng). Tần suất gọi API bị giới hạn (vượt sẽ trả HTTP 429); thời hạn tối đa gọi Cancel-or-Refund sau khi Charge SUCCESS và thời gian hỗ trợ truy vấn Query sẽ được thông báo khi cấp thông tin tích hợp.
JavaScript
function verifyResponseData(data, gooPayPublicKeyPem) {
if (!data || typeof data.bodySign !== "string") return false;
const { bodySign, ...unsigned } = data;
const content = JSON.stringify(sortKeys(unsigned));
return crypto.verify("sha256", Buffer.from(content, "utf8"), gooPayPublicKeyPem,
Buffer.from(bodySign, "base64"));
}
THÔNG TIN API
QUY TẮC API RESPONSE
Khi đối tác nhận được response, để xác định request có thành công hay không cần kiểm tra theo thứ tự bên dưới:
(1) Kiểm tra code trong response body:
code = 1 (HTTP 200): GooPay đã xử lý yêu cầu. code ≠ 1: yêu cầu bị từ chối, GooPay chưa xử lý, trừ mã 1108 và 2 là chưa rõ kết quả, phải xử lý như mục 1.8 (HTTP 417; riêng lỗi xác thực là HTTP 401, lỗi định dạng dữ liệu là HTTP 422, vượt giới hạn tần suất là HTTP 429). Tham chiếu bảng [Mã kết quả] mục 4.
(2) Với code = 1, kiểm tra data.bodySign (mục 1.8).
(3) Với Charge và Cancel-or-Refund, kiểm tra kết quả nghiệp vụ:
data.transactionStatus / data.compensationStatus. code = 1 không có nghĩa là đã thu được tiền: thiếu số dư, ví khóa cũng trả code = 1 với transactionStatus = FAILED và lý do ở reasonCode (ví dụ ERR_INSUFFICIENT_BALANCE). Chỉ transactionStatus = SUCCESS mới được hoàn tất đơn hàng.
Dữ liệu trả về luôn có dạng:
| Thuộc tính | Vị trí | Kiểu | Bắt buộc | Rỗng | Null | Diễn giải |
| code | Body | Number | Có | Không | Không | mã kết quả.  1 = GooPay đã xử lý yêu cầu.  <>1 = yêu cầu bị từ chối.  Tham chiếu bảng [Mã kết quả] mục 4. |
| message | Body | String | Có | Có | Không | mô tả mã kết quả. |
| data | Body | Object | Có | Có | Có | dữ liệu tương ứng với kết quả.  khác nhau với từng API (định nghĩa riêng); có bodySign khi code = 1; null khi bị từ chối. |
Mọi thời điểm trong data là Unix epoch giây (UTC).
Thời gian xử lý: GooPay trả Resolve trong 1,5 giây; Charge, Cancel-or-Refund, Query trong 6 giây. Đối tác nên đặt thời gian chờ tối thiểu 2 giây cho Resolve và 8 giây cho các API còn lại.
API RESOLVE IDENTITY
Được sử dụng để nhận diện khách hàng từ mã CPQR quét được (trả về partnerUserId).
Không trừ tiền, không làm mã hết hiệu lực. Cùng một tài khoản ví GooPay luôn trả cùng partnerUserId.
Chuỗi ký GP-SIGN: GP-MERCHANT-CODE + GP-API-KEY + GP-TIMESTAMP + paymentArtefact + requestId + bodySign
Request
| Method | URL |
| POST | /api/v1/cpqr/resolve |
| Content-Type | application/json; charset=UTF-8 |
| Tham số | Kiểu | Bắt buộc | Rỗng | Null | Diễn giải |
| [Body]  paymentArtefact | String [1024] | Có | Không | Không | Chuỗi mã CPQR nguyên bản máy POS quét được, dạng GOOPAY:1:<20 ký tự A–Z, 0–9>.  Mã có hiệu lực 60 giây và chỉ dùng được một lần. |
| [Body]  requestId | String [64] | Có | Không | Không | ID truy vết từng lần gọi. |
| [Body]  bodySign | String | Có | Không | Không | Chữ ký RSA của body (mục 1.7, Bước 1). |
Response
| Tham số | Kiểu | Diễn giải |
| partnerUserId | String | Mã định danh khách hàng: cùng một tài khoản ví luôn ra cùng mã; không chứa thông tin cá nhân. |
| expiresAt | Number | Thời điểm mã CPQR hết hạn (epoch giây). |
| bodySign | String | Chữ ký RSA của GooPay trên data (mục 1.8). |
Mã lỗi:
| Mã | Thông báo lỗi | Khuyến nghị xử lý lỗi |
| 1601 | Mã QR không hợp lệ (HTTP 417) | Mã sai định dạng hoặc không tồn tại. Không thanh toán. |
| 1602 | Mã QR đã hết hạn (HTTP 417) | Mã đã hết hạn hoặc đã được dùng. Khách hàng mở mã mới. |
| 3030 | Ví đang bị khóa hoặc tạm ngưng (HTTP 417) | Tài khoản / ví không hoạt động. Không thanh toán. |
Lỗi chung 401, 422, 429, 3028, 1108, 2: xem mục 4.
Sample
{
"code": 1,
"message": "SUCCESS",
"data": {
"partnerUserId": "gpy_5f4e3d2c1b0a",
"expiresAt": 1795575660,
"bodySign": "<base64>"
}
}
CURL:
curl --location '{{baseUrl}}/api/v1/cpqr/resolve' \
--header 'Content-Type: application/json' \
--header 'GP-MERCHANT-CODE: {{merchantCode}}' \
--header 'GP-API-KEY: {{apiKey}}' \
--header 'GP-TIMESTAMP: {{timestamp}}' \
--header 'GP-SIGN: {{sign}}' \
--data-raw '{"paymentArtefact":"GOOPAY:1:K7Q4M2X9P3T8W6R1Z5N0","requestId":"req_3c4d5e6f7a8b9c0d","bodySign":"<base64>"}'
API CHARGE
Được sử dụng để trừ tiền từ ví GooPay của khách hàng theo số tiền đối tác gửi; tiền ghi nhận cho merchant theo merchantId.
Số tiền lớn hơn hoặc bằng 0. Không yêu cầu PIN / OTP.
Đơn hàng 0đ: GooPay không trừ tiền, không kiểm tra số dư hay hạn mức, ghi nhận giao dịch 0đ và trả transactionStatus = SUCCESS kèm partnerTransactionId. Đơn hàng 0đ không hủy được: Cancel-or-Refund bị từ chối với mã 3001. Nếu Charge 0đ chưa rõ kết quả, đối tác gọi lại Charge cùng orderId và cùng dữ liệu, hoặc dùng Query.
Hạn mức thanh toán mỗi lần và mỗi ngày do GooPay cấu hình; vượt hạn mức → code = 1, transactionStatus = FAILED, reasonCode = TRANSFER_AMOUNT_EXCEEDED.
Mỗi orderId bị trừ tiền tối đa một lần, kể cả khi gọi lặp, gọi song song hay gọi lại sau timeout.
Trong trường hợp chưa rõ kết quả (mục 1.8), đối tác không tạo orderId mới mà gọi Cancel-or-Refund trên orderId gốc (xem mục 3).
Chuỗi ký GP-SIGN: GP-MERCHANT-CODE + GP-API-KEY + GP-TIMESTAMP + orderId + amount + merchantId + requestId + bodySign
Request
| Method | URL |
| POST | /api/v1/cpqr/charge |
| Content-Type | application/json; charset=UTF-8 |
| Tham số | Kiểu | Bắt buộc | Rỗng | Null | Diễn giải |
| [Body]  orderId | String [64] | Có | Không | Không | Mã lệnh của đối tác, không trùng nhau.  Gửi lại cùng orderId thì không bị trừ tiền lần nữa. Dùng để đối soát. |
| [Body]  paymentArtefact | String [1024] | Có | Không | Không | Chuỗi mã CPQR nguyên bản máy POS quét được, dạng GOOPAY:1:<20 ký tự A–Z, 0–9>.  Mã có hiệu lực 60 giây và chỉ dùng được một lần. Mã đã được Resolve trước khi hết hạn được nhận thêm tối đa 10 giây sau thời điểm hết hạn. |
| [Body]  amount | Number | Có | Không | Không | Số tiền VND, số nguyên lớn hơn hoặc bằng 0.  Không chấp nhận số âm hay số thập phân. |
| [Body]  currency | String [3] | Có | Không | Không | Giá trị cố định VND. |
| [Body]  description | String [255] | Có | Không | Không | Mô tả thanh toán. |
| [Body]  merchantId | String [64] | Có | Không | Không | Merchant nhận tiền; phải nằm trong danh sách merchant GooPay cấp cho đối tác. |
| [Body]  storeId | String [64] | Không | Có | Có | Chi nhánh / depot / điểm bán. |
| [Body]  terminalId | String [64] | Không | Có | Có | Thiết bị POS / quầy thu ngân. |
| [Body]  requestId | String [64] | Có | Không | Không | ID truy vết từng lần gọi (GooPay chống trùng theo orderId, không theo requestId). |
| [Body]  bodySign | String | Có | Không | Không | Chữ ký RSA của body (mục 1.7, Bước 1). |
Response
| Tham số | Kiểu | Diễn giải |
| orderId | String | Mã lệnh của đối tác. |
| partnerTransactionId | String | Mã giao dịch tương ứng trên hệ thống BE GooPay; null khi chưa có.  Đối tác nên lưu lại để thực hiện đối soát. |
| transactionStatus | String | Trạng thái trừ tiền: SUCCESS, FAILED, PROCESSING, UNKNOWN.  Tham chiếu bảng [Trạng thái Charge] ở mục 4. |
| amount | Number | Số tiền xử lý (VND). |
| currency | String | VND. |
| transactionTime | Number | Thời điểm giao dịch (epoch giây). |
| reasonCode | String | Tên lý do khi không thành công (ví dụ ERR_INSUFFICIENT_BALANCE, WALLET_LOCKED_OR_SUSPENDED, TRANSFER_AMOUNT_EXCEEDED, AMOUNT_BELOW_MINIMUM, VIOLATION_OF_GOOPAY_POLICY_CUSTOMIZE); null khi thành công. |
| reasonMessage | String | Thông báo an toàn để hiển thị. |
| bodySign | String | Chữ ký RSA của GooPay trên data (mục 1.8). |
Mã lỗi:
| Mã | Thông báo lỗi | Khuyến nghị xử lý lỗi |
| 101 | Mã định danh merchant không thuộc nhóm cho phép (HTTP 417) | merchantId không được cấp cho đối tác. Liên hệ đội vận hành GooPay. |
| 1601 | Mã QR không hợp lệ (HTTP 417) | Mã CPQR sai định dạng hoặc không tồn tại. Không hoàn tất đơn hàng. |
| 1602 | Mã QR đã hết hạn (HTTP 417) | Mã CPQR hết hạn (quá 60 giây; hoặc quá 70 giây với mã đã được Resolve trước khi hết hạn) hoặc đã dùng cho lệnh khác. Khách hàng mở mã mới, đối tác tạo lệnh mới. |
| 19 | Mã giao dịch bị trùng (HTTP 417) | Cùng orderId nhưng khác amount, paymentArtefact hoặc merchantId. Không thử lại; đối soát. |
| 114 | Đơn hàng đang được xử lý bởi yêu cầu khác (HTTP 417) | Một request khác cùng orderId đang được xử lý. Không hoàn tất đơn hàng; Query hoặc gọi lại sau (nếu đã hết thời gian chờ thanh toán thì gọi Cancel-or-Refund). |
| 3001 | Trạng thái giao dịch không hợp lệ (HTTP 417) | Lệnh đã bị Cancel-or-Refund trước đó. Không hoàn tất đơn hàng. |
Lỗi chung 401, 422, 429, 3028, 1108, 2: xem mục 4.
Gọi lại cùng orderId và cùng dữ liệu (kể cả khi mã CPQR đã hết hạn): GooPay trả lại kết quả đã lưu, không trừ thêm. Nếu lần trước chưa có kết quả cuối, GooPay trả trạng thái mới nhất.
Sample
Thành công:
{
"code": 1,
"message": "SUCCESS",
"data": {
"orderId": "ORD_20261125_000123",
"partnerTransactionId": "gpy_txn_8a7b6c5d4e",
"transactionStatus": "SUCCESS",
"amount": 6000,
"currency": "VND",
"transactionTime": 1795575605,
"reasonCode": null,
"reasonMessage": null,
"bodySign": "<base64>"
}
}
Đơn hàng 0đ:
{
"code": 1,
"message": "SUCCESS",
"data": {
"orderId": "ORD_20261125_000124",
"partnerTransactionId": "gpy_txn_0f1e2d3c4b",
"transactionStatus": "SUCCESS",
"amount": 0,
"currency": "VND",
"transactionTime": 1795575610,
"reasonCode": null,
"reasonMessage": null,
"bodySign": "<base64>"
}
}
Chưa rõ kết quả:
{
"code": 1,
"message": "SUCCESS",
"data": {
"orderId": "ORD_20261125_000123",
"partnerTransactionId": null,
"transactionStatus": "UNKNOWN",
"amount": 6000,
"currency": "VND",
"transactionTime": 1795575605,
"reasonCode": "PAYMENT_RESULT_UNKNOWN",
"reasonMessage": "Payment result is not confirmed yet",
"bodySign": "<base64>"
}
}
Số dư không đủ:
{
"code": 1,
"message": "SUCCESS",
"data": {
"orderId": "ORD_20261125_000123",
"partnerTransactionId": null,
"transactionStatus": "FAILED",
"amount": 6000,
"currency": "VND",
"transactionTime": 1795575605,
"reasonCode": "ERR_INSUFFICIENT_BALANCE",
"reasonMessage": "Insufficient balance",
"bodySign": "<base64>"
}
}
CURL:
curl --location '{{baseUrl}}/api/v1/cpqr/charge' \
--header 'Content-Type: application/json' \
--header 'GP-MERCHANT-CODE: {{merchantCode}}' \
--header 'GP-API-KEY: {{apiKey}}' \
--header 'GP-TIMESTAMP: {{timestamp}}' \
--header 'GP-SIGN: {{sign}}' \
--data-raw '{"orderId":"ORD_20261125_000123","paymentArtefact":"GOOPAY:1:K7Q4M2X9P3T8W6R1Z5N0","amount":6000,"currency":"VND","description":"Thanh toan don hang","merchantId":"MERCHANT_001","storeId":"STORE_001","terminalId":"POS_000123","requestId":"req_b1c2d3e4f5a6","bodySign":"<base64>"}'
API CANCEL-OR-REFUND
Được sử dụng để hủy hoặc hoàn tiền một lệnh Charge theo originalOrderId: chưa trừ tiền thì hủy và chặn lệnh (CANCELED); đã trừ tiền thì hoàn đủ (REFUNDED). Không hoàn một phần, không bao giờ trừ thêm tiền.
Sử dụng khi Charge chưa rõ kết quả (PROCESSING, UNKNOWN hoặc các trường hợp ở mục 1.8), hoặc khi Charge thành công nhưng đối tác không hoàn tất được đơn hàng.
Hoàn tiền chạy bất đồng bộ: với lệnh đã trừ tiền, lần gọi đầu trả code = 1 với compensationStatus = PROCESSING; khi hoàn xong, lần gọi lại hoặc Query trả REFUNDED.
Lệnh 0đ (Charge gốc có amount = 0) hoặc request có amount = 0: GooPay từ chối với mã 3001, thông báo "Không thể huỷ đơn hàng có giá trị <= 0đ"; giao dịch 0đ giữ trạng thái thành công, không có hủy / hoàn.
Chuỗi ký GP-SIGN: GP-MERCHANT-CODE + GP-API-KEY + GP-TIMESTAMP + originalOrderId + amount + requestId + bodySign
Request
| Method | URL |
| POST | /api/v1/cpqr/cancel |
| Content-Type | application/json; charset=UTF-8 |
| Tham số | Kiểu | Bắt buộc | Rỗng | Null | Diễn giải |
| [Body]  originalOrderId | String [64] | Có | Không | Không | orderId của lệnh Charge cần hủy / hoàn.  Gửi lại nhiều lần không bị hoàn tiền trùng. |
| [Body]  partnerTransactionId | String [64] | Không | Có | Có | Mã giao dịch GooPay nếu đối tác đã nhận được. Không bắt buộc: GooPay tra bằng originalOrderId. |
| [Body]  amount | Number | Có | Không | Không | Toàn bộ số tiền của Charge gốc (VND). |
| [Body]  reason | String [255] | Có | Không | Không | Lý do hủy / hoàn. Gọi lại cùng originalOrderId phải giữ nguyên reason của lần đầu; đổi reason sẽ bị từ chối với mã 19. |
| [Body]  requestId | String [64] | Có | Không | Không | ID truy vết từng lần gọi (GooPay chống trùng theo originalOrderId, không theo requestId). |
| [Body]  bodySign | String | Có | Không | Không | Chữ ký RSA của body (mục 1.7, Bước 1). |
Response
| Tham số | Kiểu | Diễn giải |
| originalOrderId | String | Mã lệnh gốc. |
| compensationStatus | String | Trạng thái hủy / hoàn: CANCELED, REFUNDED, PROCESSING, FAILED.  Tham chiếu bảng [Trạng thái hủy / hoàn] ở mục 4. |
| amount | Number | Số tiền đã / đang hủy hoặc hoàn (VND). |
| transactionTime | Number | Thời điểm (epoch giây). |
| reasonCode | String | Tên lý do khi chưa hoàn tất / thất bại. |
| reasonMessage | String | Thông báo. |
| bodySign | String | Chữ ký RSA của GooPay trên data (mục 1.8). |
Kết quả theo trạng thái lệnh gốc (đều trả code = 1):
| Trạng thái lệnh gốc | GooPay xử lý | compensationStatus |
| GooPay chưa nhận Charge nào với orderId này | Ghi lệnh đã hủy; Charge đến sau cùng orderId bị từ chối (3001) | CANCELED |
| Charge FAILED | Không có giao dịch tiền | CANCELED |
| Charge PROCESSING / UNKNOWN | Chưa trừ: hủy lệnh; đã trừ: hoàn đủ; chưa rõ: chờ có kết quả | CANCELED / PROCESSING |
| Charge SUCCESS (amount > 0) | Hoàn đủ về ví khách hàng | PROCESSING, sau đó REFUNDED |
| Charge cùng orderId đang được xử lý | Chờ Charge xong | PROCESSING |
| Không hủy / hoàn tự động được | Chuyển xử lý thủ công | FAILED |
Mã lỗi:
| Mã | Thông báo lỗi | Khuyến nghị xử lý lỗi |
| 19 | Mã giao dịch bị trùng (HTTP 417) | Cùng originalOrderId nhưng khác amount / reason so với lần đầu, hoặc amount khác số tiền Charge gốc. Không thử lại; đối soát. |
| 3001 | Không thể huỷ đơn hàng có giá trị <= 0đ (HTTP 417) | Lệnh gốc là đơn hàng 0đ hoặc amount = 0. Không hủy / hoàn; đơn hàng 0đ giữ trạng thái thành công. |
Lỗi chung 401, 422, 429, 3028, 1108, 2: xem mục 4.
Sample
Đang xử lý:
{
"code": 1,
"message": "SUCCESS",
"data": {
"originalOrderId": "ORD_20261125_000123",
"compensationStatus": "PROCESSING",
"amount": 6000,
"transactionTime": 1795575665,
"reasonCode": "COMPENSATION_PROCESSING",
"reasonMessage": null,
"bodySign": "<base64>"
}
}
Đã hoàn:
{
"code": 1,
"message": "SUCCESS",
"data": {
"originalOrderId": "ORD_20261125_000123",
"compensationStatus": "REFUNDED",
"amount": 6000,
"transactionTime": 1795575665,
"reasonCode": null,
"reasonMessage": null,
"bodySign": "<base64>"
}
}
CURL:
curl --location '{{baseUrl}}/api/v1/cpqr/cancel' \
--header 'Content-Type: application/json' \
--header 'GP-MERCHANT-CODE: {{merchantCode}}' \
--header 'GP-API-KEY: {{apiKey}}' \
--header 'GP-TIMESTAMP: {{timestamp}}' \
--header 'GP-SIGN: {{sign}}' \
--data-raw '{"originalOrderId":"ORD_20261125_000123","partnerTransactionId":null,"amount":6000,"reason":"CHARGE_RESULT_UNKNOWN","requestId":"req_d3e4f5a6b7c8","bodySign":"<base64>"}'
API TRANSACTION QUERY
Được sử dụng để truy vấn trạng thái mới nhất của lệnh gốc và trạng thái hủy / hoàn tiền (nếu có) theo orderId, dùng để theo dõi và đối soát T+1.
Chỉ đọc: không bao giờ tạo trừ tiền, hoàn tiền hay Charge mới. Query không thay thế việc phải gọi Cancel-or-Refund khi chưa rõ kết quả Charge.
Tra được mọi lệnh trong thời gian lưu giao dịch của ví GooPay, kể cả khi chưa có partnerTransactionId (tra theo orderId).
Chuỗi ký GP-SIGN: GP-MERCHANT-CODE + GP-API-KEY + GP-TIMESTAMP + orderId + requestId + bodySign
Request
| Method | URL |
| POST | /api/v1/cpqr/query |
| Content-Type | application/json; charset=UTF-8 |
| Tham số | Kiểu | Bắt buộc | Rỗng | Null | Diễn giải |
| [Body]  orderId | String [64] | Có | Không | Không | orderId của Charge gốc. |
| [Body]  partnerTransactionId | String [64] | Không | Có | Có | Mã giao dịch GooPay nếu đã biết; nếu gửi mà không khớp lệnh thì trả 2404. |
| [Body]  requestId | String [64] | Có | Không | Không | ID truy vết. |
| [Body]  bodySign | String | Có | Không | Không | Chữ ký RSA của body (mục 1.7, Bước 1). |
Response
| Tham số | Kiểu | Diễn giải |
| orderId | String | Mã lệnh gốc. |
| partnerTransactionId | String | Mã giao dịch GooPay; null nếu chưa có. |
| transactionStatus | String | SUCCESS, FAILED, PROCESSING, UNKNOWN, NOT_FOUND.  NOT_FOUND: lệnh chỉ có Cancel-or-Refund, GooPay chưa từng nhận Charge. Khi NOT_FOUND: partnerTransactionId = null; amount = số tiền của lệnh Cancel-or-Refund và currency = VND; transactionTime = epoch giây thời điểm GooPay nhận lệnh; compensationStatus = CANCELED và compensationTime = epoch giây (phản ánh lệnh hủy đã ghi nhận, không null). Bảng Response của Query KHÔNG có reasonCode / reasonMessage. |
| amount | Number | Số tiền (VND). |
| currency | String | VND. |
| transactionTime | Number | Thời điểm giao dịch (epoch giây). |
| compensationStatus | String | CANCELED, REFUNDED, PROCESSING, FAILED; null nếu chưa hủy / hoàn. |
| compensationTime | Number | Thời điểm hủy / hoàn (epoch giây); null nếu chưa hủy / hoàn. |
| bodySign | String | Chữ ký RSA của GooPay trên data (mục 1.8). |
Mã lỗi:
| Mã | Thông báo lỗi | Khuyến nghị xử lý lỗi |
| 2404 | Mã giao dịch đối tác không tồn tại (HTTP 417) | orderId chưa từng có ở GooPay (không có Charge, không có Cancel-or-Refund), hoặc partnerTransactionId không khớp. Đối soát. |
Lỗi chung 401, 422, 429, 3028, 1108, 2: xem mục 4.
Sample
{
"code": 1,
"message": "SUCCESS",
"data": {
"orderId": "ORD_20261125_000123",
"partnerTransactionId": "gpy_txn_8a7b6c5d4e",
"transactionStatus": "SUCCESS",
"amount": 6000,
"currency": "VND",
"transactionTime": 1795575605,
"compensationStatus": "REFUNDED",
"compensationTime": 1795575665,
"bodySign": "<base64>"
}
}
CURL:
curl --location '{{baseUrl}}/api/v1/cpqr/query' \
--header 'Content-Type: application/json' \
--header 'GP-MERCHANT-CODE: {{merchantCode}}' \
--header 'GP-API-KEY: {{apiKey}}' \
--header 'GP-TIMESTAMP: {{timestamp}}' \
--header 'GP-SIGN: {{sign}}' \
--data-raw '{"orderId":"ORD_20261125_000123","partnerTransactionId":null,"requestId":"req_c2d3e4f5a6b7","bodySign":"<base64>"}'
GỌI LẠI, KẾT QUẢ CHƯA RÕ VÀ ĐỐI SOÁT
Gọi lại Charge cùng orderId không bị trừ tiền lần hai. Cùng orderId + cùng dữ liệu: trả kết quả đã lưu (hoặc trạng thái mới nhất nếu lần trước chưa xong). Khác dữ liệu: 19.
Không tạo lệnh mới khi chưa rõ kết quả. transactionStatus PROCESSING / UNKNOWN, mã 1108, mã 2, HTTP 5xx, timeout, hoặc code = 1 mà thiếu / sai data.bodySign: đối tác lưu trạng thái, không hoàn tất đơn hàng, không tạo orderId / Charge mới, và gọi Cancel-or-Refund trên orderId gốc (riêng đơn 0đ: gọi lại Charge cùng orderId hoặc dùng Query, vì đơn 0đ không hủy được).
Chỉ tạo lệnh mới khi Charge thất bại rõ ràng: transactionStatus FAILED, hoặc bị từ chối với mã 101, 1601, 1602. Bị từ chối với 401, 422, 429, 3028: request chưa được xử lý, sửa lỗi (nếu có) rồi gọi lại với cùng orderId.
Gọi lại Cancel-or-Refund cùng originalOrderId không bị hoàn tiền lần hai, kể cả khi không gửi partnerTransactionId. Gọi lại với cùng amount và reason trả cùng kết quả; khác amount / reason: 19.
Cancel-or-Refund trả PROCESSING hoặc timeout: đối tác gọi lại cùng originalOrderId và cùng dữ liệu, hoặc dùng Query, cho đến khi có kết quả cuối cùng.
Cancel-or-Refund đến trước Charge: GooPay trả CANCELED và chặn lệnh; Charge cùng orderId đến sau bị từ chối với 3001, không trừ tiền.
Cùng orderId đang được xử lý: request trùng thời điểm bị từ chối với 114; đối tác dùng Query hoặc gọi lại sau.
requestId chỉ dùng để tra log từng lần gọi; GooPay chống trùng theo orderId, không theo requestId.
GooPay tự cập nhật giao dịch chưa rõ kết quả: lệnh Charge còn chưa rõ kết quả sau một khoảng thời gian sẽ được GooPay tự tra lại và cập nhật trạng thái cuối; đối tác thấy kết quả qua Query. Việc này không thay thế việc đối tác gọi Cancel-or-Refund.
Đối soát T+1: đối tác dùng Query theo orderId. Thời gian hỗ trợ truy vấn do GooPay thông báo khi cấp thông tin tích hợp.
ĐỊNH NGHĨA CÁC TRƯỜNG DỮ LIỆU
Mã kết quả
| Mã | Thông báo lỗi | Khuyến nghị xử lý lỗi |
| 1 | Thành công (HTTP 200) | GooPay đã xử lý yêu cầu. Đọc kết quả nghiệp vụ trong data (transactionStatus / compensationStatus). |
| 401 | ERR_AUTH – Xác thực thất bại (HTTP 401) | Sai API key, sai GP-SIGN, thiếu header hoặc GP-TIMESTAMP lệch quá 5 phút. Kiểm tra key / đồng hồ; không gửi lại nguyên request. |
| 422 | VALIDATION_ERROR – Dữ liệu không hợp lệ (HTTP 422) | Thiếu trường bắt buộc, sai kiểu, vượt độ dài, amount âm hoặc currency khác VND. Sửa request. |
| 429 | Vượt giới hạn tần suất gọi (HTTP 429) | Gọi quá số request cho phép trong một khoảng thời gian. Request chưa được xử lý; thử lại sau với cùng orderId và cùng dữ liệu. |
| 3028 | Chữ ký không hợp lệ (HTTP 417) | bodySign không khớp public key đã đăng ký. Kiểm tra cách tạo bodySign (mục 1.7). |
| 101 | Mã định danh merchant không thuộc nhóm cho phép (HTTP 417) | merchantId không được cấp cho đối tác. Liên hệ đội vận hành GooPay. |
| 1601 | Mã QR không hợp lệ (HTTP 417) | Mã CPQR sai định dạng hoặc không tồn tại. Không thanh toán. |
| 1602 | Mã QR đã hết hạn (HTTP 417) | Quá 60 giây (Charge: tối đa 70 giây với mã đã Resolve) hoặc đã dùng. Khách hàng mở mã mới. |
| 3030 | Ví đang bị khóa hoặc tạm ngưng (HTTP 417) | Chỉ trả ở Resolve: tài khoản / ví không hoạt động, không thanh toán. Ở Charge, ví khóa trả code = 1, transactionStatus = FAILED, reasonCode = WALLET_LOCKED_OR_SUSPENDED. |
| 19 | Mã giao dịch bị trùng (HTTP 417) | Cùng orderId / originalOrderId nhưng khác dữ liệu nghiệp vụ. Không thử lại; đối soát. |
| 114 | Đơn hàng đang được xử lý bởi yêu cầu khác (HTTP 417) | Cùng orderId đang được xử lý. Query hoặc gọi lại sau. |
| 3001 | Trạng thái giao dịch không hợp lệ (HTTP 417) | Charge đến sau khi lệnh đã bị Cancel-or-Refund: không hoàn tất đơn hàng.  Cancel-or-Refund đơn hàng 0đ (thông báo "Không thể huỷ đơn hàng có giá trị <= 0đ"): không hủy được, đơn hàng 0đ giữ trạng thái thành công. |
| 2404 | Mã giao dịch đối tác không tồn tại (HTTP 417) | Query orderId chưa từng có. Đối soát. |
| 1108 | Chưa xác định được kết quả xử lý (HTTP 417) | Charge (>0đ): coi là chưa rõ kết quả, gọi Cancel-or-Refund cùng orderId. Charge (0đ) hoặc Cancel-or-Refund: gọi lại hoặc dùng Query. API khác: thử lại. |
| 2 | Thất bại (HTTP 417) | Charge (>0đ): coi là chưa rõ kết quả, gọi Cancel-or-Refund cùng orderId. Charge (0đ) hoặc Cancel-or-Refund: gọi lại hoặc dùng Query. API khác: thử lại 01 lần. |
| – | HTTP 5xx / timeout | Charge (>0đ): coi là chưa rõ kết quả, gọi Cancel-or-Refund cùng orderId. Charge (0đ) hoặc Cancel-or-Refund: gọi lại hoặc dùng Query. API khác: thử lại. |
Giá trị reasonCode trong data là tên lý do, không phải mã số. Charge (transactionStatus = FAILED): ERR_INSUFFICIENT_BALANCE – số dư ví không đủ, WALLET_LOCKED_OR_SUSPENDED – ví bị khóa, TRANSFER_AMOUNT_EXCEEDED – vượt hạn mức thanh toán mỗi lần hoặc mỗi ngày, AMOUNT_BELOW_MINIMUM – số tiền thấp hơn mức tối thiểu cho phép của merchant (mặc định 2.000đ), VIOLATION_OF_GOOPAY_POLICY_CUSTOMIZE – vi phạm chính sách, ORDER_CANCELED – lệnh đã bị hủy trước khi trừ tiền (Cancel-or-Refund đến khi Charge chưa có kết quả). Charge (transactionStatus = UNKNOWN): PAYMENT_RESULT_UNKNOWN – chưa xác định được kết quả. Cancel-or-Refund: COMPENSATION_PROCESSING – đang hủy / hoàn (compensationStatus = PROCESSING), REFUND_FAILED – không hoàn tự động được (compensationStatus = FAILED).
Trạng thái Charge
| Giá trị | Mô tả |
| SUCCESS | Đã trừ tiền.  Trạng thái cuối. Đối tác ghi nhận thanh toán, hoàn tất đơn hàng. |
| FAILED | Bị từ chối, chưa trừ tiền; lý do ở reasonCode.  Trạng thái cuối. Không hoàn tất đơn hàng. |
| PROCESSING | GooPay đã nhận nhưng chưa có kết quả cuối.  Không hoàn tất đơn hàng; gọi Cancel-or-Refund. |
| UNKNOWN | Chưa biết đã trừ tiền hay chưa.  Không hoàn tất đơn hàng; gọi Cancel-or-Refund. |
| NOT_FOUND | Chỉ có ở Query: lệnh chỉ có Cancel-or-Refund, GooPay chưa từng nhận Charge.  Không tạo lệnh mới với cùng orderId. |
Trạng thái hủy / hoàn
| Giá trị | Mô tả |
| CANCELED | Chưa trừ tiền, lệnh đã bị chặn / hủy.  Trạng thái cuối. Kết thúc, đơn hàng không hoàn tất. |
| REFUNDED | Đã trừ và đã hoàn đủ.  Trạng thái cuối. Kết thúc, đơn hàng không hoàn tất. |
| PROCESSING | GooPay đang hủy / hoàn.  Gọi lại / Query cùng originalOrderId. |
| FAILED | Không hủy / hoàn tự động được. Không được coi là chưa trừ tiền.  Đối soát, xử lý thủ công. |
