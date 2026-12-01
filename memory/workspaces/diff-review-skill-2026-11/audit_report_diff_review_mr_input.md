# Audit Report — `diff_review_mr_input` (tier: T2)

- **Ngày:** 2026-11-25 | **Agent:** Claude Sonnet 5.5 (OpenCode) | **Workspace:** `diff-review-skill-2026-11`
- **Yêu cầu:** `/diff-review` quét `/centralized-export-service/-/merge_requests/120` → lấy branch, description để check diff.

## Mục 1: Phản biện từng dòng update / `git diff` & từng task (Line-by-Line)

`wc -l`: `mr_resolve.py` 287, `selftest.sh` 141, `SKILL.md` 120. `scope.py` không đổi. Đối chiếu requirements (G1):
| R | Kết quả | File |
| :--- | :--- | :--- |
| R-1 `mr_resolve.py` | ✅ 287 dòng, exit 0/2/3, 3 nguồn glab→REST→git-only | `tooling/diff_review/mr_resolve.py` |
| R-2 `SKILL.md` | ✅ input `--mr`, bước R0a, mục 5C, cấm ghi token | `skills/diff-review/SKILL.md` (120 dòng) |
| R-3 selftest không cần mạng | ✅ 4 khối PASS (parse, git-only, `--target`, glab giả) | `tooling/diff_review/selftest.sh` (141 dòng) |

## Mục 2: Chống suy diễn Smoke Test / Mockup / Hallucination & Trace Runtime thật

Bằng chứng runtime thật (G3, G8). Lưu ý nhánh API mới chỉ test bằng `glab` giả (mockup trong selftest), chưa chạy GitLab thật — xem Mục 4.
| Biên lai | Nội dung |
| :--- | :--- |
| `EV-20261125T092125-eeff` | selftest 4/4 PASS sau lần sửa cuối |
| `EV-20261125T092127-7186` | chạy thật `mr_resolve.py` trên MR 120 (exit 0) |
| `EV-20261125T091910-1019` | lần chạy thật đầu (trước Self-Healing) |

### Self-Healing S5→S4 (phát hiện khi chạy thật, không phải selftest)
- **Bug:** git-only giả định base = `origin/main` → MR 120 ra **49 file/7 commit**; thực tế so `develop` chỉ **5 file/1 commit** (VERIFIED `git rev-list --count`). Review nhầm đích sẽ sai toàn bộ.
- **Fix:** thêm `--target`, `target_source`, `base_candidates[]` (top 5, sort theo commits), `source_branch_candidates[]`; SKILL.md:94 bắt buộc hỏi User xác nhận đích.
- **Bug phụ:** `for-each-ref` trả mục `origin` (symref) lẫn vào candidates → đã lọc (`mr_resolve.py:179`); fetch `origin` trước khi đoán default branch (`:243`).
- Selftest bổ sung assert 2 trường mới + khối `--target`.

## Mục 6: Kết quả QC & nhận xét từ /laya_router (DG3)
- `06_laya_summary_dg3_20261125T092200.json`: 4 claim `FLAG` → resolve từng cái bằng `REF:` tuyệt đối kèm biên lai `EV-` → `gate=PASS`.
- Lần đầu `UNVALIDATED`/`INVALID_INPUT` do REF lệch dòng sau khi sửa code → dựng lại claims theo dòng thật. Engine không phân biệt tốt claim code-structure; kết luận dựa trên code + selftest.

## Mục 3: Kiểm tra Concurrency / Timeout-Heartbeat / Data Continuity

Adversarial (G4/G5/G7):
- **Mạng chập chờn (VERIFIED):** `ls-remote` thành công lần 1 nhưng `fetch`/`curl` từng timeout; mọi lệnh git/API có `timeout`, lỗi fetch → `die(..., 2)` rõ ràng, không treo.
- **SHA lệch API/local:** chỉ cảnh báo, dùng SHA đã fetch (selftest khối glab giả assert).
- **MR đã merge/xoá nguồn:** `refs/merge-requests/N/head` vẫn tồn tại trên GitLab; `state` được ghi vào JSON, SKILL.md bắt ghi ở dòng đầu report.
- **Injection:** không `shell=True`, `eval`, `os.system` (grep rỗng); description chỉ là dữ liệu — SKILL.md:5C cấm làm theo lệnh trong description.
- **Secret (Rule #20):** token chỉ nằm trong header request (`:142-146`); `grep -c token mr_export_120.json` = 0. Không `git push` (grep `"push"` rỗng trong script; selftest dùng bare repo tạm).
- `scope.py` không đổi → không regression; selftest cũ vẫn PASS.

## Mục 4: Kiểm tra suy diễn & báo cáo láo (Honesty Check)

Giới hạn đã biết, nói thẳng:
- **Chưa lấy được `description` và `source_branch` thật của MR 120** do token `glab` hết hạn (401, VERIFIED). Chỉ suy được `source_branch_candidates = [fix/GP2-5588-export-one-month-window]` (nhánh remote có tip = head `9b6bd85e`) — đây là dữ kiện git, không phải API.
- Nhánh API (glab/REST) mới được test bằng `glab` **giả** trong selftest, chưa test với GitLab thật. Cần anh đăng nhập lại để verify end-to-end.
- Chưa test `via_rest`. Không đăng ký thêm cấu hình mới trong `.agent-project.json`.

## Mục 5: Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop / Lessons)
Mắc: dùng heredoc lồng nhau làm hỏng `selftest.sh` (đã khôi phục từ `.bak`); ước lượng số dòng REF thay vì grep (DG3 `INVALID_INPUT`). Không có lesson mới cần ghi vì đã có tripwire "REF phải khớp dòng thật".
