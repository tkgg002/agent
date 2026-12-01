# BRD Review & Audit Report — `<suffix>`

- **Nguồn:** `<JQL | Epic | keys>` | **Snapshot:** `snapshot_<suffix>.json` (`<n>` ticket, lấy lúc `<time>`)
- **Ngày:** `<YYYY-MM-DD>` | **Agent:** `<model>` | **Mode:** Propose-Only (không ghi ngược Jira)
- **Rules nạp:** `rules/brd/base.md` + `lint_rules.json` | manifest `brd`: `<path|none>`

## 1. Verdict
**`BLOCK` | `REQUEST_CHANGES` | `APPROVE`** — S0: `n` | S1: `n` | S2: `n` | S3: `n`
> 2–4 câu: BRD này có đủ điều kiện để dev bắt đầu không; finding nào quyết định.

## 2. Scope
| Chỉ số | Giá trị |
| :--- | :--- |
| Tickets / Epic / Story / Bug / Task | `n / n / n / n / n` |
| Có AC / không AC | `n / n` |
| Trạng thái đang sống / đã huỷ | `n / n` |

## 3. Findings (gộp theo `root_cause`, xếp severity)
### [S1] B-BRD-xx — <tiêu đề> (`VERIFIED | HYPOTHESIS`)
- **Ticket:** `PROJ-1` (+ cùng nguyên nhân: `PROJ-2`)
- **REF:** `<abs path>/brd_source_<suffix>.md:<s>-<e>`
- **Trích:** > "..."
- **Vì sao sai:** ...
- **Cần làm rõ / đề xuất:** ... (câu hỏi cho BA/PO, không tự quyết thay)

## 4. Audit chéo (B2) — mâu thuẫn & drift
| Loại | Ticket A | Ticket B / nguồn | Mô tả | REF A / REF B |
| :--- | :--- | :--- | :--- | :--- |
| Mâu thuẫn giá trị / quy tắc / trạng thái / thuật ngữ / scope drift | | | | |

## 5. Dropped
Finding bị loại sau R5 (không REF khớp / `BLOCK` từ laya_gate): `...` hoặc `none`.

## 6. Bằng chứng
- `fetch_jira.py` / `lint.py` output: `EV-...`
- `06_laya_summary_*.json`: `...`
