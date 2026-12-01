# BRD — `<scope>` (`<suffix>`)

- **Nguồn:** Jira `<JQL | Epic | keys>` | snapshot `snapshot_<suffix>.json` @ `<ngày>`
- **Review/Audit:** `review_report_<suffix>.md` verdict `<...>`
- **Trạng thái:** DRAFT — chờ User/BA `APPROVE` (Propose-Only; không ghi ngược Jira)

## 1. Mục tiêu & Phạm vi
- **Mục tiêu nghiệp vụ:** ... `Source: <EPIC-KEY>`
- **In scope:** ...
- **Out of scope:** ...

## 2. Các bên liên quan & Thuật ngữ
| Vai trò / Thuật ngữ | Mô tả | Source |
| :--- | :--- | :--- |

## 3. Yêu cầu chức năng

### FR-001 — <tên ngắn>
- **Source:** `PROJ-1`, `PROJ-7` (REF: `brd_source_<suffix>.md:<s>-<e>`)
- **Priority:** Must | Should | Could
- **Mô tả:** 1–3 câu, chủ thể + hành vi + điều kiện.
- **AC-001.1:** Given ... When ... Then ...
- **AC-001.2:** ...
- **Ghi chú / Giả định:** `VERIFIED` | `HYPOTHESIS` (nếu từ comment/suy luận)

## 4. Yêu cầu phi chức năng
### NFR-001 — <hiệu năng | bảo mật | tuân thủ | khả dụng>
- **Source:** `PROJ-9`
- **Ngưỡng đo được:** `<số + đơn vị + điều kiện đo>`
- **AC-001.1:** ...

## 5. Ràng buộc, Phụ thuộc, Giả định
| ID | Loại | Nội dung | Source |
| :--- | :--- | :--- | :--- |

## 6. Ma trận truy vết (sinh từ tooling, không tự gõ tay)
| Req | Jira nguồn | Trạng thái Jira | AC | Ghi chú |
| :--- | :--- | :--- | :---: | :--- |

## Excluded
> Ticket có trong snapshot nhưng KHÔNG đưa vào BRD, kèm lý do (trùng/đã huỷ/kỹ thuật thuần/ngoài phạm vi).
| Jira | Lý do |
| :--- | :--- |

## Open Questions
> Mâu thuẫn, điểm mơ hồ, thiếu AC — mỗi dòng gắn ticket + người cần trả lời. Không có thì ghi `none`.
| # | Câu hỏi | Ticket | Hỏi ai | Chặn requirement |
| :--- | :--- | :--- | :--- | :--- |

## Changelog BRD
- `<ngày>` v0.1 — khởi tạo từ snapshot.
