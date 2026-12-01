# 04. Architecture & Gate Decisions — `gp2_4633_v3`

## ADR-GP2-4633-V3-01: Giải quyết các mục `FLAG` của Laya Gate (`DG1` & `DG3` Mode A) bằng bằng chứng vật lý `REF:` và biên lai runtime `EV-20261119T140653-904a`

- **Thời điểm:** `2026-11-19T14:11:35+07:00`
- **Bối cảnh:** Trong phiên `/diff-review` v3 cho `origin/develop(10dfef8)..origin/feat/GP2-4633(8dfc47c)`, Laya Engine (`http://127.0.0.1:8200/v1/predict`, `trusted_rounds: ["r2", "r3"]`) trả về `FLAG` (bất đồng giữa `r2` và `r3`, không phải `BLOCK`) cho `S-RC-01` (DG1) và `DG3-F1-FLOG01`, `DG3-F3-BLOG05`, `DG3-F8-BLOG20` (DG3).
- **Quyết định & Bằng chứng Vật lý (`REF:`):**
  1. **`S-RC-01` & `DG3-F1-FLOG01` (`[S0] F-LOG-01`):**
     - `REF: /Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-v3-2026-11-19/scratch/head_8dfc47c/logics/export/trans-his/partner-user-reserve-export.pure.ts:103-125`
     - Xác thực trực tiếp trên mã nguồn dòng `104` (`Object.values(value as object)[0]`), dòng `108` (`Number(normalized)`), dòng `124` (`release ? before - amount : before + amount`) và thực chứng runtime `EV-20261119T140653-904a` (`Long("9007199254740993") + Long("1") -> before=9007199254740992, after=9007199254740992`; `Decimal128("10.1") + Decimal128("0.2") -> 10.299999999999999`; `{ unexpectedKey: "999" } -> 999`; `new Date("2026-11-19T00:00:00.000Z") -> 1795046400000`).
  2. **`DG3-F3-BLOG05` (`[S1] B-LOG-05`):**
     - `REF: /Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-v3-2026-11-19/scratch/head_8dfc47c/models/trans-his-pg/trans-his-pg.query.ts:305-314`
     - Xác thực trực tiếp dòng `305` gọi `candidates(\`payload.${column}\`, segments, bind)` đẩy `$1` vào mảng `values` trước khi dòng `311-312` trả `"FALSE"` cho `$in: []`, cùng thực chứng runtime `EV-20261119T140653-904a` (`sql: "FALSE\n\t\tAND core.trans_id = $2"`, `valuesCount: 2`).
  3. **`DG3-F8-BLOG20` (`[S2] B-LOG-20`):**
     - `REF: /Users/trainguyen/Documents/work/agent/memory/workspaces/review-central-export-gp2-4633-v3-2026-11-19/scratch/head_8dfc47c/test/integration/partner-user-reserve-export.integration.test.ts:51-62`
     - Xác thực trực tiếp `MainProcess` trong integration test chỉ khởi tạo `{ TransHisModel, MerchantModel }` mà không có `TransHisPgModel` hay `TRANS_HIS_EXPORT_SOURCE=postgres`.
