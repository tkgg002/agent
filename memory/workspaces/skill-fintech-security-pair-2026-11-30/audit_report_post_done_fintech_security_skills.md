# Post-Done Adversarial Audit Report — `fintech_security_skills` (Read-Only, Propose-Only)

- **Workspace:** `skill-fintech-security-pair-2026-11-30` | **Chế độ:** Read-Only / Propose-Only (`Rule #1A, #13, L036`)
- **Ngày:** 2026-11-30 | **Agent:** Gemini 4 Neon (Adversarial Auditor)
- **Bằng chứng tái hiện đối kháng:** `EV-20261130T105336-0f2b` (cả 7 probe `PROBE_1..PROBE_7` tái hiện trực tiếp trên runtime, exit=0)
- **DG3 Gate:** `06_laya_summary_dg3_20261130T105544.json` (`trusted_rounds: [r2, r3]`, 4 `ACCEPT` + 2 `FLAG` resolved với `REF` vào `04_decisions_*` → `gate = PASS`, đối chiếu kèm `EV-20261130T105336-0f2b`).

---

## 1. Bảng Tổng hợp Sai sót & Thiếu sót (Executive Issues Summary)

### A. Lỗi & Thiếu sót Kỹ thuật trong Tooling (Tái hiện trực tiếp qua `EV-20261130T105336-0f2b`)
| ID | Mức | Vị trí (`file:line`) | Sai sót / Thiếu sót (`VERIFIED`) | Bằng chứng tái hiện |
| :--- | :---: | :--- | :--- | :--- |
| **AUD-01** | **P0 (High)** | `tooling/security_audit/surface_scan.py:162,209-222,243-261` | **Cắt cụt âm thầm & bỏ đói thư mục đứng sau (`a*` nuốt hết `z_wallet/`):** `max_hits_per_bucket = 200` duyệt theo bảng chữ cái; khi `a_noise/` đầy 200 hit, toàn bộ `z_wallet/transfer.go` biến mất (`z_http_found: 0`) mà không có cờ `truncated`, không đếm `total_matches`, và không có flag CLI `--max-hits`. Trên `data-hub` (`EV-20261130T104555-e231`) cả 3 bucket (`http_entrypoints`, `async_workers_consumers`, `money_and_state_sinks`) đều đã chạm trần `200`. | `PROBE_1` (`EV-20261130T105336-0f2b`) |
| **AUD-02** | **P0 (High)** | `tooling/security_audit/handoff_check.py:107-109,258-272` | **Lỗ hổng neo commit `head_sha` (2 chiều):** (1) `validate_attack` chỉ kiểm regex `HEAD_SHA_RE`, không đối chiếu `HEAD` thật của `--repo` → `head_sha` giả `deadbeef...` vẫn trả `pass: True`; (2) `validate_review` bỏ qua kiểm commit nếu `head_sha == "NO_GIT"` kể cả khi `--repo` là git repo thật. | `PROBE_3`, `PROBE_4` (`EV-20261130T105336-0f2b`) |
| **AUD-03** | **P1 (High)** | `tooling/security_audit/handoff_check.py:220-228,415-423` & `common.py:105` | **Bypass Anti-Weaponization bằng fenced code block trong Markdown:** `strip_markdown_fenced_blocks` bỏ qua mọi khối ```` ```...``` ```` → khối ```` ```bash\nsqlmap ...; curl -X POST ...\n``` ```` trong `attack_report.md` vẫn trả `pass: True`. Ngoài ra regex chưa xử lý fence `~~~` hay 4 dấu ```` ```` ````. | `PROBE_6` (`EV-20261130T105336-0f2b`) |
| **AUD-04** | **P1 (High)** | `tooling/security_audit/surface_scan.py:139-144,237-238,268-270` & `common.py:260` | **Bỏ sót secret hardcode thật ở A0 & nuốt lỗi `--manifest`:** `scan_repository` không gọi `find_secret_leaks(ln)` nên `const k = "AKIA..."` trong `z_wallet/transfer.go` bị bỏ sót (`z_sec_found: 0`). Truyền `--manifest` không tồn tại bị chuyển âm thầm về `None` thay vì exit 3; manifest JSON lỗi gây traceback chưa bắt. | `PROBE_2` (`EV-20261130T105336-0f2b`) |
| **AUD-05** | **P1 (Medium)** | `tooling/security_audit/handoff_check.py:229-231,274-278,424-426` | **Khớp chuỗi con `FINDING-ID` & lọc bỏ âm thầm finding hỏng:** (1) `if fid not in report_text` báo có `FSEC-001` khi Markdown chỉ chứa `FSEC-0010`; (2) `validate_review` lọc bỏ âm thầm `finding_id: "BAD-ID"` thay vì trả lỗi `R0`; (3) chưa kiểm `mode` (`read_only_report_only` / `propose_only`) dù đã định nghĩa trong `handoff_schema.md`. | `PROBE_5`, `PROBE_7` (`EV-20261130T105336-0f2b`) |

### B. Thiếu sót trong Quá trình Thực hiện (`S0–S6`) & Tài liệu Skill
| ID | Mức | Vị trí (`file:line`) | Thiếu sót thực tế (`VERIFIED`) |
| :--- | :---: | :--- | :--- |
| **PROC-01** | **P1 (Medium)** | `skills/attack_security/SKILL.md:44`, `skills/review_security/SKILL.md:44` | Cột đầu ra yêu cầu mã biên lai bằng chứng nhưng cột lệnh gọi thẳng `handoff_check.py`, chưa có ghi chú bọc qua `tooling/evidence_run.py` như các skill `diff-review` và `brd-jira-review`. |
| **PROC-02** | **P2 (Low)** | `OPERATOR_MAP.md:3,5`, `workflows/README.md:5-17` | Tiêu đề `OPERATOR_MAP.md` vẫn ghi `"10 Core Skills"` dù bảng hiện đã có 15 skill (tồn đọng từ các đợt trước, tăng thêm 2 ở đợt này); `workflows/README.md` chưa liệt kê `diff-review` (ngoài phạm vi đợt trước). |
| **PROC-03** | **P2 (Low)** | `audit_report_fintech_security_skills.md:85`, `05_progress_fintech_security_skills.md:9-10` | Tự phê bình trung thực về quá trình thực thi đợt S4–S6 vừa rồi: (1) Lần đầu kết thúc S6 quên chạy lại `git diff` thật và đúng lệnh `runtime_check` từ `.agent-project.json` sau 3 lần tự sửa S5 nên bị Hook H7 chặn 1 nhịp; (2) lần đầu ghi `audit_report` có dính 4 biên lai cũ trước lần sửa cuối nên bị H4c chặn và phải chạy refresh; (3) dòng 85 mục 6 của `audit_report_fintech_security_skills.md` gắn đuôi biên lai `EV-20261130T104348-a0e8` (vốn là của `validate-surface`) vào dòng tổng kết `DG3` để thoả H4c thay vì tách riêng; (4) mới chạy Mode A `dg3`, chưa chạy bổ sung Mode B `laya_gate.py review`. |

---

## 2. Phương án Khắc phục Tối ưu Duy nhất (Propose-Only — Chờ User `APPROVE`)

Sửa gọn trên đúng **6 tệp hiện có** (không tạo file mới, bảo toàn `always_on <= 24,000` bytes):
1. **`tooling/security_audit/surface_scan.py`** (`AUD-01`, `AUD-04`):
   - Thêm CLI `--max-hits` (mặc định `200`), đếm `total_matches` cho mọi bucket và xuất `truncated: {bucket: bool}` + `dropped_hits: {bucket: int}` (kèm cảnh báo khi có bucket bị cắt cụt).
   - Trong vòng quét `sensitive_config_touchpoints`, gọi thêm `find_secret_leaks(ln)` (`tag="hardcoded_secret_or_pan"`, luôn qua `mask_secrets()`).
   - Nếu truyền tường minh `--manifest <path>` mà file không tồn tại hoặc JSON lỗi → báo lỗi rõ và trả exit `3`.
2. **`tooling/security_audit/common.py` & `tooling/security_audit/handoff_check.py`** (`AUD-02`, `AUD-03`, `AUD-05`):
   - **Commit Pin (`AUD-02`):** Cả `validate_attack` và `validate_review` đều đối chiếu `head_sha` với `resolve_git_head_sha(repo_root)` khi `--repo` là git repo thật — từ chối cả `head_sha` sai lẫn `"NO_GIT"` trên git repo thật (chỉ bỏ qua khi có `--allow-sha-drift`).
   - **Scoped Fence Anti-Weaponization (`AUD-03`):** Chỉ miễn trừ anti-weaponization cho code block trích dẫn phi-shell (`go/sql/ts/py/text/...`); mọi khối ```` ```bash/sh/zsh/shell/powershell ```` hoặc mọi khối chứa tên công cụ tấn công (`sqlmap`/`hydra`/`exploit.py`) đều bị chặn ngay kể cả trong fence (hỗ trợ cả ```` ``` ```` và `~~~`).
   - **Boundary Match & Strict Input (`AUD-05`):** Dùng regex biên từ `(?<![A-Za-z0-9_-])<fid>(?![A-Za-z0-9_-])` thay cho `fid not in report_text`; báo lỗi `R0` nếu `attack_data["findings"]` chứa phần tử không hợp lệ hoặc `finding_id` sai định dạng; kiểm `mode` nếu có mặt (`read_only_report_only` / `propose_only`).
3. **`skills/attack_security/SKILL.md` & `skills/review_security/SKILL.md`** (`PROC-01`):
   - Bổ sung ghi chú dùng wrapper `tooling/evidence_run.py` cho bước chạy `surface_scan.py` và `handoff_check.py` để khớp cột đầu ra biên lai bằng chứng.
4. **`tooling/tests/test_security_audit.py`**:
   - Biến toàn bộ 7 probe đối kháng (`PROBE_1..PROBE_7`) thành 7 regression unit tests mới (Red → Green).

---

## 3. Code Demo (Khớp 1-1 phương án đề xuất)

```python
# 1) surface_scan.py — AUD-01 (total_matches + truncated + --max-hits) & AUD-04 (find_secret_leaks + strict --manifest)
total_matches = {k: 0 for k in buckets}
def _add(bucket: str, line_no: int, line_text: str, tag: str) -> None:
    total_matches[bucket] += 1
    if len(buckets[bucket]) >= max_hits_per_bucket or file_counts[bucket] >= MAX_HITS_PER_FILE_BUCKET:
        return
    file_counts[bucket] += 1
    buckets[bucket].append({"ref": f"{rel}:{line_no}", "tag": tag, "excerpt": mask_secrets(line_text.strip()[:200])})

# Trong vòng quét từng dòng:
if SENSITIVE_CONFIG_RE.search(ln):
    _add("sensitive_config_touchpoints", idx, ln, "config_or_sensitive_log")
elif find_secret_leaks(ln):
    _add("sensitive_config_touchpoints", idx, ln, "hardcoded_secret_or_pan")

# Trong output JSON:
"total_matches": total_matches,
"truncated": {k: total_matches[k] > len(buckets[k]) for k in buckets},
"dropped_hits": {k: max(0, total_matches[k] - len(buckets[k])) for k in buckets},

# Trong main():
if args.manifest:
    manifest_path = Path(args.manifest)
    if not manifest_path.is_file():
        print(f"ERROR: manifest not found: {args.manifest}", file=sys.stderr)
        return 3
```

```python
# 2) handoff_check.py — AUD-02 (head_sha strict on git repo), AUD-03 (block shell/offensive fences), AUD-05 (word-boundary & dirty ID)
def _verify_head_sha_against_repo(sha: str, repo_root: Optional[Path], allow_drift: bool, code: str, errors) -> None:
    if repo_root is None or allow_drift:
        return
    cur_sha = resolve_git_head_sha(repo_root)
    if cur_sha == "NO_GIT":
        return
    if sha.upper() == "NO_GIT" or not (cur_sha.lower().startswith(sha.lower()) or sha.lower().startswith(cur_sha.lower())):
        _err(errors, code, f"Lệch commit head_sha: findings={sha!r}, repo HEAD={cur_sha} (dùng --allow-sha-drift nếu cố ý bỏ qua)")

def _has_finding_id_token(fid: str, report_text: str) -> bool:
    return bool(re.search(rf"(?<![A-Za-z0-9_-]){re.escape(fid)}(?![A-Za-z0-9_-])", report_text))

# AUD-03: không miễn trừ khối ```bash/sh/shell/zsh/powershell và chỉ miễn trừ non-shell code block nếu không gọi offensive tool
def extract_weapon_scannable_markdown(md_text: str) -> str:
    # Giữ nguyên prose + mọi shell/bash fenced block; chỉ bỏ qua code block trích dẫn phi-shell (go/sql/ts/py/text)
    ...
```

## 4. Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop & Lessons)
- **Đối chiếu `lessons/INDEX.md`:** Toàn bộ đợt Audit hậu bàn giao tuân thủ nghiêm `L036`/`L055` (`LS-GLOBAL-001` giữ nguyên chế độ Read-Only / Propose-Only, đọc lại `09_tasks_solution` trước khi kết luận), `L048` (Executive Issues Summary Table), `L068` (chạy 7 probe đối kháng thật lấy biên lai `EV-20261130T105336-0f2b`, không đoán miệng), `L004`/`L018` (tách claim nguyên tử & control rời cho `DG3`), và `L071`/`L073` (trung thực chỉ ra cả 5 lỗi kỹ thuật lẫn 3 sơ suất quy trình S4–S6).
- **Bài học hành động cho lượt sửa sau `APPROVE`:** (1) Mọi bộ quét có cap (`max_hits_per_bucket`) bắt buộc xuất `total_matches`, `truncated`, `dropped_hits` và CLI override; (2) Mọi validator neo commit (`head_sha`) phải khóa chặt cả hai chiều `validate-attack` và `validate-review` trên git repo thật (không cho bypass bằng `"NO_GIT"`).

> **Trạng thái hiện tại:** Đang giữ nghiêm **Read-Only / Propose-Only** — chưa sửa bất kỳ file source/skill nào. Chờ lệnh **`APPROVE`** của anh để sửa dứt điểm `AUD-01..AUD-05` & `PROC-01` (kèm Red→Green tests).
