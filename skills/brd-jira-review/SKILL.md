---
name: brd-jira-review
description: >-
  Review, Audit and Systematize a BRD from Jira (Epic / JQL / ticket keys), Propose-Only.
  B0 intake via tooling/brd_review/fetch_jira.py (read-only, token from env), B1 lint with 0 LLM
  tokens (12 data-driven rules B-BRD-01..12), B2 cross-ticket audit (contradiction, duplicate,
  scope drift from changelog/comments), B3 systematize into a structured BRD (FR/NFR IDs, AC,
  traceability matrix, Excluded, Open Questions), B4 trace_check.py 0-token, B5 laya_gate
  (Mode B review + Mode A dg3). Findings require REF path:line; verdict BLOCK /
  REQUEST_CHANGES / APPROVE. Never writes back to Jira without explicit APPROVE.
---

# BRD-from-Jira Skill (Review · Audit · Systematize, Propose-Only)

> **Quy tắc cốt lõi:** Rule #1A Propose-Only (`GEMINI.md:19`), ADR-07 Agnostic Core, Rule #17 (không ghi đè memory), Rule #20 (secret/PII), S5/Decision Gate (`GEMINI.md:76-83`), No Shadow Files.
> **Nguyên tắc:** Jira là *nguồn dữ liệu*, không phải chân lý. Finding thiếu `REF: <path>:<start>-<end>` + trích → **không tính**. Không bịa yêu cầu: chỗ trống → `Open Question`.

## 1. Khi nào dùng & chọn chế độ
| Yêu cầu của User | Chế độ | Pipeline | Output chính |
| :--- | :--- | :--- | :--- |
| "review ticket/Epic X có đủ làm chưa" | **REVIEW** | B0 → B1 → B3.0(lens) → B5 → B6 | `review_report_<suffix>.md` |
| "audit BRD/Epic X: mâu thuẫn, trùng, drift" | **AUDIT** | B0 → B1 → B2 → B5 → B6 | `review_report_<suffix>.md` (mục 4 audit chéo) |
| "hệ thống hoá/chuẩn hoá BRD từ Jira" | **SYSTEMATIZE** | B0 → B1 → B2 → B3 → B4 → B5 → B6 | `brd_systematized_<suffix>.md` + traceability |
| "làm hết" (mặc định khi mơ hồ) | **FULL** | B0 → B6 | cả hai file trên |

Tier: chỉ đọc/báo cáo → `Audit` (workspace `brd-<scope>-<date>`); có sinh BRD để dev dùng → `T2`. Cấm trả lời chay trên chat (No Shadow Files).

## 2. Input
| Tham số | Bắt buộc | Ghi chú |
| :--- | :---: | :--- |
| Một trong `--jql` / `--keys A-1,A-2` / `--epic A-10` | ✔ | Epic: lấy epic + con (`parent` hoặc `Epic Link`) |
| env `JIRA_URL` + (`JIRA_EMAIL`+`JIRA_API_TOKEN`) hoặc `JIRA_PAT` | ✔ live | **Cấm** ghi token vào file/lệnh/log. Thiếu → báo `JIRA_AUTH_MISSING`, nhờ User cấp, không đoán |
| `--ac-field customfield_xxxxx` hoặc `<project>/.agent-project.json` khoá `brd.ac_field` | ✘ | Không có → AC tách theo heading trong description |
| `--manifest <project>/.agent-project.json` khoá `brd` | ✘ | `ac_field`, `extra_vague_terms`, `min_description_chars`, `duplicate_jaccard` |
| `--from-json <file>` | ✘ | Offline: raw search response hoặc snapshot (test / User gửi file export) |
| Workspace `<ws>` + `<suffix>` | ✔ | Nơi lưu mọi artifact |

> Đã có kết nối Jira trong `agent/.orchestrator/tracker_connections.json` (chỉ metadata, token đã mask) — **không** dùng file đó để lấy token; token luôn từ env.
> Có MCP Jira (`jira_get_issue`/search) thì dùng để lấy JSON rồi đưa qua `--from-json`; vẫn phải chạy B1 trở đi.

## 3. Pipeline B0 → B6
`T=/Users/trainguyen/Documents/work/agent/tooling`

| Bước | Ai | Token | Việc | Output |
| :--- | :--- | :---: | :--- | :--- |
| **B0 INTAKE** | `python3 $T/brd_review/fetch_jira.py --epic X --suffix <s> --out-dir <ws> [--manifest m]` | 0 | GET-only, expand changelog, ADF→text, mask email/secret/PAN, từ chối ghi đè | `snapshot_<s>.json`, `brd_source_<s>.md` (mỗi ticket 1 khối → REF) |
| **B1 LINT** | `python3 $T/brd_review/lint.py --snapshot <ws>/snapshot_<s>.json --brd-source <ws>/brd_source_<s>.md --suffix <s> --out-dir <ws>` | 0 | 12 luật `B-BRD-01..12` từ `rules/brd/lint_rules.json`, gộp theo `root_cause` | `lint_<s>.json` (findings có `ref`) |
| **B2 AUDIT CHÉO** | Brain / sub-agent | model | Đọc `brd_source` + `lint`. Lens `COMPLETENESS (B-BRD-20..)`, `CONSISTENCY (30..)`, `TESTABILITY (40..)` trong `rules/brd/base.md`. Bắt buộc: đối chiếu **comment & changelog** với description (đâu là bản mới nhất?) | bảng mục 4 của report, findings `B-BRD-2x/3x/4x` |
| **B3 SYSTEMATIZE** | Brain | model | Dựng BRD theo `tooling/brd_review/brd_template.md` (xem 3A) | `brd_systematized_<s>.md` |
| **B4 TRACE** | `python3 $T/brd_review/trace_check.py --brd <ws>/brd_systematized_<s>.md --snapshot <ws>/snapshot_<s>.json` | 0 | T1–T7: mọi ticket sống được phủ hoặc `Excluded`; Source tồn tại; AC; ID không trùng; có Open Questions. Exit≠0 → sửa B3, chạy lại | JSON pass/errors |
| **B5 GATE** | `laya_gate.py` | 0 | Mode B: `review --workspace <ws> --max-rounds 3 --objective "<...>"`. Mode A: `run --stage dg3` mỗi finding S0/S1 = 1 claim, `evidence: "REF: <abs>:<s>-<e>\n<quote>"` + `≥2 control_false` + `≥1 control_true` | `06_laya_summary_*.json` |
| **B6 REPORT** | Brain | model | Gộp theo `report_template.md`, khử trùng theo `root_cause`, tính verdict | `review_report_<s>.md` |

**Giới hạn vòng:** B2 chạy 1 lần (sub-agent song song theo lens nếu > 15 ticket). B3↔B4 lặp tối đa 3 lần. Finding bị `BLOCK` ở B5 → kiểm REF 1 lần, vẫn sai → loại, ghi mục "Dropped". Không lặp B1–B2.

### 3A. Quy tắc B3 SYSTEMATIZE (BRD chuẩn)
1. **Mỗi requirement = 1 khối `### FR-nnn` / `### NFR-nnn`** (ID ổn định, không đánh lại khi cập nhật) với dòng bắt buộc: `Source:` (Jira key + REF), `Priority:`, `Mô tả:`, `AC-nnn.k:` (Given/When/Then hoặc checklist đo được).
2. **Gộp trùng, tách gộp:** nhiều ticket cùng 1 yêu cầu → 1 FR với nhiều `Source`; 1 ticket chứa nhiều yêu cầu độc lập → nhiều FR cùng `Source`.
3. **Nguồn chân lý khi mâu thuẫn:** KHÔNG tự chọn. Ghi `Open Question` (ticket + hỏi ai + requirement bị chặn); requirement liên quan đánh `HYPOTHESIS` đến khi User/BA chốt. Chỉ khi comment có quyết định rõ của người có thẩm quyền *và* mới hơn description thì mới dùng, kèm REF comment, ghi rõ trong `Ghi chú`.
4. **Ticket Cancelled/Rejected/Duplicate:** không thành requirement active; ghi vào `## Excluded` kèm lý do. Ticket kỹ thuật thuần (refactor, infra) → `Excluded` hoặc `NFR` có lý do.
5. **NFR chỉ ghi ngưỡng có trong nguồn.** Thiếu ngưỡng → `Open Question`, cấm bịa con số.
6. **Ma trận truy vết (mục 6) sinh từ snapshot** (key → status → số AC), không gõ tay.
7. Giữ nguyên ngôn ngữ gốc khi trích AC; phần diễn giải tiếng Việt.

## 4. Severity & Verdict
| Mức | Ý nghĩa | Ví dụ |
| :--- | :--- | :--- |
| `S0 BLOCK` | Mâu thuẫn quy tắc liên quan tiền / pháp lý / bảo mật; yêu cầu bị huỷ vẫn được làm | `B-BRD-30` mức S0 |
| `S1 MUST-FIX` | Thiếu AC, điểm chưa chốt, trùng lặp, scope drift, quyết định trong comment chưa vào description | `B-BRD-01/04/07/08/11`, `B-BRD-2x/3x` |
| `S2 SHOULD` | Mơ hồ, mồ côi, thiếu NFR/biên | `B-BRD-03/05/06/10/12` |
| `S3 NIT` | Văn phong, định dạng | — |

**Verdict:** `BLOCK` nếu ≥1 S0; `REQUEST_CHANGES` nếu ≥1 S1; còn lại `APPROVE` ("đủ để dev bắt đầu"). Finding `HYPOTHESIS` không được kéo verdict lên S0; S1 từ `HYPOTHESIS` phải kèm câu hỏi xác nhận trong Open Questions.

## 5. Output & ghi sổ
- `memory/workspaces/<ws>/`: `snapshot_<s>.json`, `brd_source_<s>.md`, `lint_<s>.json`, `review_report_<s>.md`, `brd_systematized_<s>.md`, `claims_dg3_<s>.json`, `06_laya_summary_*.json`.
- Lệnh chạy để làm bằng chứng → `$T/evidence_run.py --workspace <ws> --kind unit|runtime -- <cmd>` lấy `EV-...`.
- Append `05_progress_<s>.md`: `START brd-review` trước B0, `DONE brd-review verdict=<...>` sau B6.
- Cuối report: liệt kê **Open Questions cần User/BA trả lời** — đây là đầu ra giá trị nhất.

## 6. Cấm
- **Ghi ngược Jira** (comment, transition, edit, tạo issue) khi chưa có `APPROVE` rõ ràng; kể cả khi được duyệt cũng phải hiển thị nội dung sẽ ghi trước.
- Ghi token/PAT/email thật vào bất kỳ file nào (`memory/`, snapshot, report, log) — chỉ env; snapshot đã mask nhưng vẫn rà `grep` trước khi kết thúc.
- Hardcode tên dự án / custom field / từ khoá nghiệp vụ vào `lint.py`, `rules/brd/base.md` (ADR-07) — chỉ `lint_rules.json` + manifest `brd`.
- Bịa yêu cầu/ngưỡng/giả định thành `VERIFIED`; tự chọn bên đúng khi 2 ticket mâu thuẫn.
- Báo `PASS`/`APPROVE` khi `trace_check.py` exit≠0 hoặc thiếu `06_laya_summary`/`EV-`.
- Tự chấm điểm ("bắt được N lỗi") trong report; mở đầu report bằng nit khi có S0/S1.
