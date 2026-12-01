# 09. Tasks Solution — `/brd-jira-review --epic GP2-2141` (Stage S3 — Chờ mở khoá B0)

## 1. Bức tranh Tổng quan Vận hành Vật lý (Macro Runtime Topology)
- **Pipeline mục tiêu:** `B0 (fetch_jira.py) → B1 (lint.py) → B2 (Cross-Ticket Audit 3 Lenses) → B3 (brd_systematized_gp2_2141.md) → B4 (trace_check.py) → B5 (laya_gate.py DG3) → B6 (review_report_gp2_2141.md)` theo chuẩn [SKILL.md](file:///Users/trainguyen/Documents/work/agent/skills/brd-jira-review/SKILL.md#L41-L52).
- **Trạng thái hiện tại (VERIFIED):** Bị chặn tại cửa vào **B0 INTAKE** (biên lai `EV-20261125T100428-9d04`, `exit=1`: `JIRA_URL_MISSING: truyền --base-url hoặc env JIRA_URL`). Cả 4 biến môi trường `JIRA_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN`, `JIRA_PAT` đều `UNSET`, chưa có file JSON export `GP2-2141` trên đĩa và chưa kết nối plugin/MCP Jira.

## 2. Phát hiện tiền kiểm tra (Findings)
- **F1 (`JIRA_URL_MISSING` / `JIRA_AUTH_MISSING` — VERIFIED):**
  - `tooling/brd_review/fetch_jira.py:176-184` kiểm tra `a.base_url` (mặc định từ `os.environ.get("JIRA_URL")`) và dừng với `SystemExit("JIRA_URL_MISSING: ...")` khi rỗng.
  - `tooling/brd_review/fetch_jira.py:39-48` đọc `JIRA_PAT` hoặc `JIRA_EMAIL` + `JIRA_API_TOKEN` từ `os.environ` và dừng với `SystemExit("JIRA_AUTH_MISSING: ...")` khi thiếu.
  - `agent/.orchestrator/tracker_connections.json:1-14` chỉ lưu metadata dự án `DH` với token đã mask (`ata***9x`), bị cấm dùng để suy đoán cấu hình `GP2` theo `skills/brd-jira-review/SKILL.md:38`.

## 3. Giải pháp Thực thi Duy nhất (Ánh xạ 1-1 cho F1)
- **Giải pháp cho F1 (Cổng nạp dữ liệu B0 an toàn theo Rule #20, không sửa source code):**
  1. Giữ nguyên chế độ *Propose-Only* (không chỉnh sửa mã nguồn của `agent/` hay `data-hub/`).
  2. Sau khi User mở khoá B0 bằng biến môi trường (`JIRA_URL` + `JIRA_EMAIL`/`JIRA_API_TOKEN` hoặc `JIRA_PAT`), hoặc truyền đường dẫn `--from-json <export.json>`, hoặc cài plugin Atlassian (`antigravity-plugins-partners/plugin/atlassian-twg-cli`) để xuất JSON:
     - Chạy **B0** qua `evidence_run.py` lấy `snapshot_gp2_2141.json` và `brd_source_gp2_2141.md`.
     - Chạy **B1** (`tooling/brd_review/lint.py:134-151`) sinh `lint_gp2_2141.json` (12 luật `B-BRD-01..12`, 0 LLM token).
     - Thực hiện **B2** đối soát chéo các ticket thuộc Epic `GP2-2141` theo 3 lens (`COMPLETENESS`, `CONSISTENCY`, `TESTABILITY`), đối chiếu `comments` & `changelog` với `description`.
     - Dựng **B3** `brd_systematized_gp2_2141.md` và kiểm tra bằng **B4** (`tooling/brd_review/trace_check.py:92-102`) đạt `exit=0`.
     - Chạy **B5** (`laya_gate.py` `dg3` + `review`) và xuất **B6** `review_report_gp2_2141.md` + `audit_report_gp2_2141.md`.

## 4. Code Demo / Lệnh Thực thi Chuẩn (Sau khi User cấp nguồn Jira)
```bash
# B0: Thu thập Epic GP2-2141 (từ env JIRA_* hoặc --from-json <path>)
python3 /Users/trainguyen/Documents/work/agent/tooling/evidence_run.py \
  --workspace brd-gp2-2141-2026-11-25 --kind runtime -- \
  python3 /Users/trainguyen/Documents/work/agent/tooling/brd_review/fetch_jira.py \
  --epic GP2-2141 --suffix gp2_2141 \
  --out-dir /Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25

# B1: Lint 0-LLM-token (12 luật B-BRD-01..12)
python3 /Users/trainguyen/Documents/work/agent/tooling/evidence_run.py \
  --workspace brd-gp2-2141-2026-11-25 --kind runtime -- \
  python3 /Users/trainguyen/Documents/work/agent/tooling/brd_review/lint.py \
  --snapshot /Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/snapshot_gp2_2141.json \
  --brd-source /Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_source_gp2_2141.md \
  --suffix gp2_2141 \
  --out-dir /Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25

# B4: Kiểm tra ma trận truy vết BRD chuẩn hoá (T1..T7)
python3 /Users/trainguyen/Documents/work/agent/tooling/evidence_run.py \
  --workspace brd-gp2-2141-2026-11-25 --kind runtime -- \
  python3 /Users/trainguyen/Documents/work/agent/tooling/brd_review/trace_check.py \
  --brd /Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/brd_systematized_gp2_2141.md \
  --snapshot /Users/trainguyen/Documents/work/agent/memory/workspaces/brd-gp2-2141-2026-11-25/snapshot_gp2_2141.json
```

## 5. Cập nhật Thực thi B0 & B1 (Sau khi nạp cấu hình Jira từ env tiến trình)
- **B0 INTAKE (`EV-20261125T101425-44dc`, `exit=0`):** Thu thập 23 tickets thuộc Epic `GP2-2141` (`1 Epic`, `20 Stories`, `2 Tasks`), xuất `snapshot_gp2_2141.json` và `brd_source_gp2_2141.md` (`2,834` dòng vật lý, `0` email thô lộ lọt).
- **B1 LINT (`EV-20261125T101443-e85a`, `exit=0`):** Xuất `lint_gp2_2141.json` (`S0=0`, `S1=25`, `S2=28`, `S3=0`). Phát hiện `md_index` của `fetch_jira.py` đếm theo phần tử mảng thay vì dòng newline vật lý và `extract_ac` bỏ sót heading đánh số (`## 4. Acceptance Criteria` của `GP2-4807` tại dòng vật lý `1314-1423`) → B2/B3/B5 sử dụng 100% chỉ số dòng vật lý thật (`1..2834`) trên `brd_source_gp2_2141.md`.
- **B2 CROSS-TICKET AUDIT:** Đã phân tách 3 `research` sub-agents song song kiểm định toàn bộ 23 tickets (`>15 tickets` theo `SKILL.md:54`).
