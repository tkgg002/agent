# BRD Base Rules (`B-BRD-*`) — dùng cho skill `brd-jira-review`

> Luật project-agnostic (ADR-07). Tên field custom, từ khoá riêng của dự án đặt ở `<project>/.agent-project.json` khoá `brd` (`ac_field`, `extra_vague_terms`, `min_description_chars`, `duplicate_jaccard`).
> Finding phải có `REF: <brd_source_*.md>:<start>-<end>` + trích. Suy luận từ comment/changelog/Jaccard = `HYPOTHESIS`, không được xếp S0.

## A. Lint 0-token (`tooling/brd_review/lint.py`)
| Mã | Sev | Kiểm | Ghi chú |
| :--- | :---: | :--- | :--- |
| B-BRD-01 | S1 | Thiếu Acceptance Criteria (trừ Epic) | AC lấy từ custom field `ac_field` hoặc khối heading AC trong description |
| B-BRD-02 | S1 | Description < `min_description_chars` | |
| B-BRD-03 | S2 | Từ mơ hồ không đo được (`fast`, `user-friendly`, `etc`...) | danh sách ở `lint_rules.json` |
| B-BRD-04 | S1 | Điểm chưa chốt (`TBD`, `???`, `chưa rõ`) còn trong ticket | |
| B-BRD-05 | S2 | AC không có cấu trúc kiểm thử (Given/When/Then, checklist) và không có số/ngưỡng | |
| B-BRD-06 | S2 | Ticket mồ côi: không parent/Epic, không link | |
| B-BRD-07 | S1 | Nghi trùng lặp (Jaccard ≥ ngưỡng) mà không có link Duplicate | `HYPOTHESIS` |
| B-BRD-08 | S1 | Description/AC bị sửa sau khi ticket rời trạng thái khởi tạo (scope drift) | từ changelog |
| B-BRD-09 | S1 | Comment sau lần sửa description cuối mang tín hiệu đổi yêu cầu nhưng description chưa cập nhật | `HYPOTHESIS` |
| B-BRD-10 | S2 | Link tới ticket ngoài tập đang review | `HYPOTHESIS` |
| B-BRD-11 | S1 | Ticket sống liên kết tới ticket đã Cancelled/Rejected/Duplicate | |
| B-BRD-12 | S2 | Description nhắc key khác nhưng không có link chính thức | `HYPOTHESIS` |

## B. Lens LLM (B2/B3 — chỉ model làm được)
### Lens COMPLETENESS (`B-BRD-20..`)
- **B-BRD-20 (S1)** — Mỗi luồng chính có đủ: actor, trigger, tiền điều kiện, kết quả, hậu điều kiện?
- **B-BRD-21 (S1)** — Có **luồng lỗi/ngoại lệ** (input sai, timeout, không đủ quyền, trùng lặp, huỷ giữa chừng) cho mỗi luồng chính?
- **B-BRD-22 (S2)** — Có NFR (hiệu năng, bảo mật, audit log, tuân thủ, khả dụng) khi nghiệp vụ chạm tiền/PII/dữ liệu nhạy cảm? Chỉ hỏi, không tự bịa ngưỡng.
- **B-BRD-23 (S2)** — Có tiêu chí dữ liệu: nguồn, định dạng, đơn vị, múi giờ, làm tròn, retention?
### Lens CONSISTENCY (`B-BRD-30..`)
- **B-BRD-30 (S0/S1)** — Hai ticket quy định **giá trị/quy tắc khác nhau** cho cùng một đối tượng (hạn mức, phí, trạng thái, TTL)? S0 nếu liên quan tiền/pháp lý/bảo mật.
- **B-BRD-31 (S1)** — Cùng một thuật ngữ dùng với nghĩa khác nhau, hoặc nhiều thuật ngữ cho cùng khái niệm giữa các ticket?
- **B-BRD-32 (S1)** — Vòng đời/trạng thái được mô tả mâu thuẫn (A nói đi từ X→Y, B nói X→Z)?
- **B-BRD-33 (S1)** — Thứ tự/phụ thuộc giữa ticket đảo ngược so với link (blocks/depends)?
- **B-BRD-34 (S1)** — Quyết định cuối cùng nằm trong comment nhưng description còn bản cũ — lấy đâu làm nguồn chân lý? (ghi Open Question, không tự chọn)
### Lens TESTABILITY (`B-BRD-40..`)
- **B-BRD-40 (S1)** — Mỗi AC có thể chuyển thành test pass/fail duy nhất không (không còn tính từ chủ quan)?
- **B-BRD-41 (S2)** — AC có bao phủ điều kiện biên (0, rỗng, tối đa, trùng) tương ứng với luồng?
- **B-BRD-42 (S2)** — AC mô tả **hành vi quan sát được**, không mô tả cách cài đặt?

## C. Kỷ luật
- Không bịa yêu cầu: chỗ trống → `Open Question` (ghi ticket + hỏi ai), không điền giả định thành `VERIFIED`.
- Gộp finding cùng `root_cause` thành 1; cấm tự chấm điểm "bắt được bao nhiêu lỗi".
- Ngôn ngữ giữ nguyên nguồn Jira khi trích; phần phân tích tiếng Việt.
- Verdict: `BLOCK` nếu ≥1 S0; `REQUEST_CHANGES` nếu ≥1 S1; còn lại `APPROVE`.
