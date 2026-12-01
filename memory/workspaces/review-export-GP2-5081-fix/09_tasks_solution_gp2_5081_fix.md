# 09. Tasks Solution — gp2_5081_fix (Propose-Only, không sửa source)

tier: T2

## Phát hiện → đề xuất 1-1
| # | Phát hiện | Mức | Đề xuất cho chủ PR (không áp dụng bởi reviewer) |
| :-- | :-- | :-: | :-- |
| F1 | Cột cũ dịch +2 vị trí (`partner-collection-trans-export.pure.ts:154-172`); consumer đọc theo chỉ số ngoài repo chưa xác minh | S2 | Xác nhận template UC02 có STT + Mã giao dịch ở đầu và không có bên đọc file theo chỉ số; không đổi code |
| F2 | `expect(r1[1]).toBeTruthy()` (`partner-collection-trans-export.integration.test.ts:304`) | S3 | So với transId thật của bản ghi đầu |

## Code Demo (chỉ minh hoạ cho F2)
```ts
// dòng 304
expect(r1[1]).toBe(result.data[0].transId);
```
Ghi chú: ở test SAGA, `result` được khai báo ở bài test khác; chủ PR cần lấy transId từ dữ liệu seed của chính bài test đó.

## Verdict: `APPROVE` (S0=0, S1=0, S2=1, S3=1). Chờ chủ PR trả lời F1.
