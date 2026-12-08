# Review Report — `review_report_<repo>_<mr>_<round>.md`

- **Repo:** `<repo>` | **Range:** `<base>..<head>` (`<base_sha>..<head_sha>`)
- **Ngày:** `<YYYY-MM-DD>` | **Agent:** `<model>` | **Mode:** Propose-Only
- **Rules nạp:** L1 base(4) | L2 packs: `<...|none>` | L3 profile: `<path|none>`
- **Scope file:** `scope_<suffix>.json` (R0, 0 token)

- **Trạng thái head:** `fetch lúc <time>` | head `<sha>` | `còn mới / đã đổi / PR đã merge vào <base>`

## 0. Design Verdict (R3.0, đứng đầu, bắt buộc)
**`ON-PATTERN` | `OFF-PATTERN` | `NO-TEMPLATE`** — khuôn: `<tên> @ <sha trên base>` (tìm bằng: `<lệnh>`)
| Lớp | Khuôn dùng | Diff dùng | Lệch? | REF khuôn / REF diff |
| :--- | :--- | :--- | :---: | :--- |
| nguồn dữ liệu / truy vấn / làm giàu / validate / xuất / đăng ký / test | ... | ... | ✔/✘ | `path:l` / `path:l` |
- Số đo: file mới theo lớp `diff n / khuôn n` | LOC `diff n / khuôn n` (`x lần`) | điểm mở rộng có sẵn bị bỏ qua: `<liệt kê hoặc none>`
- Nếu `OFF-PATTERN`: nói 1–2 câu "PR cần viết lại theo khuôn nào". Lỗi vi mô sẽ mất khi viết lại → gộp ở mục 3A, không đếm severity.

## 1. Verdict
**`BLOCK` | `REQUEST_CHANGES` | `APPROVE`** — S0: `n` | S1: `n` | S2: `n` | S3: `n`
> 2–4 câu: vì sao ra verdict này, finding nào quyết định.

## 2. Scope (từ `scope.py`)
| Chỉ số | Giá trị |
| :--- | :--- |
| Files changed / added / deleted | `n / n / n` |
| LOC +/- | `+n / -n` |
| Layers touched | `handler, service, ...` |
| `chokepoints_touched` | `CP-1, CP-4` hoặc `none` |
| `god_files` (> `god_file_loc`) | `path (before→after, pre_existing=true\|false)` hoặc `none` |
| `money_path` files | `n` |
| `layer_violations` | `n` |
| Skipped test files (mặc định) | `n` (`skip_tests=true\|false`) |
| Coverage (`coverage_check.py`) | `FULL/INCOMPLETE — n/n reviewable main-code files, n chunks, skipped_tests=n, tier3_noise=n` |

## 3. Findings (xếp theo severity, mỗi finding 1 khối)
### [S0] `<rule-id>` — <tiêu đề ngắn>
- **REF:** `<abs_path>:<start>-<end>`
- **Quote:**
  ```
  <đúng dòng code trích từ head>
  ```
- **Vì sao:** <1–3 câu, nối với rule>
- **Blast-radius:** <callers/consumers bị ảnh hưởng, `file:line`>
- **Gợi ý sửa:** <1–2 câu, không viết code vào repo>
- **Gate:** `laya dg3 = PASS|FLAG|UNVALIDATED` | `EV-...` (nếu có test chứng minh)

### [S1] ...

### 3A. Lỗi vi mô mất khi viết lại theo khuôn (chỉ khi `OFF-PATTERN`, tối đa 5 dòng, không đếm severity)
- `<gốc chung>`: `<ngắn gọn>` — `REF`

> Mỗi finding ở mục 3 khai `root_cause`; cùng `root_cause` = **1** finding. Không có mục tự chấm điểm / đếm hit-rate.

## 4. Blast-radius tổng hợp
| Chokepoint / Contract | Thay đổi trong diff | Callers/Consumers phải kiểm | Trạng thái |
| :--- | :--- | :--- | :--- |
| `CP-x` | ... | `file:line`, ... | OK / RISK |

## 5. Gate (R5)
- R4.5 Calibration (hạ bậc / loại bỏ trước R5): `<id: Sx→Sy|DROP — lý do + REF>` hoặc `none`.
- Mode B `laya_gate.py review`: `06_laya_summary_review_<ts>.json` → `gate=<...>`, rounds `<n>/3`.
- Mode A `laya_gate.py run --stage dg3`: `06_laya_summary_dg3_<ts>.json` → `gate=<...>`; controls: `true=n`, `false=n`.
- Dropped (BLOCK ở R5, REF sai sau 1 lần kiểm lại): `<rule-id> — lý do>` hoặc `none`.

## 6. Evidence
| EV | Kind | Lệnh | exit |
| :--- | :--- | :--- | :---: |
| `EV-...` | unit | `...` | 0 |

## 7. Không-finding đáng ghi (đã kiểm, OK)
- `<rule-id>`: đã kiểm `file:line`, không vi phạm.

## 8. Structured Findings JSON (bắt buộc cho Round N ≥ 2 Parity & Blind Pass-2 Cross-Check)
```json
{
  "head_sha": "<head_sha>",
  "verdict": "BLOCK | REQUEST_CHANGES | APPROVE",
  "coverage_status": "FULL | INCOMPLETE",
  "findings": [
    {
      "id": "B-LOG-01",
      "severity": "S0",
      "title": "<tiêu đề ngắn>",
      "ref": "<path>:<start>-<end>",
      "refs": ["<path>:<start>-<end>"],
      "root_cause": "<nguyên nhân gốc>",
      "fix_hint": "<gợi ý sửa tối giản>",
      "scope": "prod | test_only",
      "evidence_basis": "verified | hypothesis",
      "active_false_green": false
    }
  ]
}
```
*(Nếu không có finding nào, ghi `"findings": []`; đồng thời lưu nguyên khối JSON này ra `findings_<suffix>.json` để `coverage_check.py --prev-findings` đọc ở Round sau.)*
