---
tier: T2
project: cdc-cms-service
repo_path: /Users/trainguyen/Documents/work/data-hub/cdc-cms-service
mode: propose-only
created_at: 2026-11-25T13:33:00+07:00
---

# 01. Requirements — Kế hoạch Refactor Tổng thể `data-hub/cdc-cms-service`

## 1. Mục tiêu (User Request)
- Lập kế hoạch refactor tổng thể, thực tế và có bằng chứng (`file:line`) cho repository `/Users/trainguyen/Documents/work/data-hub/cdc-cms-service`.
- Phạm vi lượt này: **Propose-Only (S0 → S3 + DG0 + DG1/DG2)** — chỉ khảo sát read-only, phản biện giả định, xây dựng phương án refactor chia pha an toàn kèm Code Demo và dừng chờ User `APPROVE` trước khi chạm vào bất kỳ dòng source code nào.

## 2. Ràng buộc Thực thi (Technical Constraints từ GEMINI.md, Lessons & Review Profile)
1. **Live Production Baseline (`INV-1` — S0):** Hệ thống `cdc-cms-service` đang chạy production ổn định cùng `centralized-data-service` và `cdc-cms-web`. Cấm breaking change đường dẫn HTTP API, contract JSON/GORM struct, NATS subjects (`cdc.cmd.*`, `cdc.job.result`, `cdc.activity.log`), hoặc write-ownership trên schema `cdc_system.*`.
2. **Open-Closed & Giữ cây thư mục chuẩn (`INV-2`, `INV-3`):** Duy trì kiến trúc **Hexagonal + CQRS + Screaming Architecture** (`internal/api/<group>` → `internal/app/commands|queries/<group>` → `internal/domain/<group>` & `internal/app/ports` ← `internal/infra/{persistence,messaging,http}`) trên 7 nhóm chức năng (`source`, `shadow`, `master`, `governance`, `recon`, `scheduler`, `system`). Không đập tên cây thư mục chuẩn; ưu tiên chuẩn hóa ranh giới layer, tách God-file (`>600 LOC` theo `.agent-project.json`), dọn tầng trùng lặp/legacy và cải thiện khả năng kiểm thử.
3. **Không đánh đồng lỗi môi trường / archive (`INV-5`):** Không coi thiếu DB/NATS local hay thư mục `scratch/`, `docs/*_bk*` là lỗi production; phân biệt rõ artifact thừa/tracked rác với lỗi nghiệp vụ.
4. **Golang Concurrency & Shutdown Discipline (`L072`, `L073`, `L074`, `L075`, `L077`, `L078`):**
   - Không giữ `sync.Mutex` qua network I/O (`L072`).
   - Đồng bộ graceful shutdown qua `sync.WaitGroup` cho mọi goroutine nền trước khi đóng DB/Redis/NATS (`L075`).
   - Không làm lộ secret/PII (`password`, `sensitive_fields`, `pending_fields`, `options_json`, URI credentials) trong log/audit/DTO (`L077`).
   - Fail-fast config validation, không hardcode localhost fallback, giữ toàn vẹn chữ ký interface (`L078`).
5. **Working-Tree Hygiene (Git Reality):** Cập nhật live tại `HEAD 931fe1f` (`recon-heal`, working tree sạch sau khi commit `update pause transmute` / `dlq_v2`); mọi bước thực thi refactor phải tạo nhánh mới từ `HEAD 931fe1f` và tạo local git restore-point sau từng chặng (KHÔNG `git push`).
6. **Build & Test Gates (`.agent-project.json`):** Mỗi pha refactor phải pass `go build ./...`, `go vet ./...`, `go test ./... -count=1 -short` (unit tests cô lập không chạm DB/NATS thật) và chạy verification thực tế + `arch_test.go` ratchet + `router_snapshot_test.go`.

## 3. Tiêu chí Hoàn thành của Pha Kế hoạch (Planning DoD — Chốt Theo v3 / L1–L8)
- Khảo sát đầy đủ kiến trúc thực tế của `cdc-cms-service` (cập nhật tại `HEAD 931fe1f`: 317 prod Go / 44,697 LOC, 93 test Go / 14,416 LOC) và đối chiếu chéo `centralized-data-service` bằng `file:line` thật (không suy diễn).
- **Trục trọng tâm v3 (đã vá sạch L1–L8):** Tái cấu trúc mở rộng thực thụ theo **5 trục ISP** (`internal/platform/{datastore,capture,pipeline,target,capability}`) tách bạch **Pure Spec** vs **DI Runtime Adapter** (khởi tạo tường minh tại `internal/server/server_engines.go`, **0 `init()` cho Stateful I/O**), khóa ranh giới secret (`ConnectionSpec` vs `ResolvedCredentials` + `SecretResolver` + `CanonicalNetworkIdentity` khóa TLS), khóa precedence cột quan hệ > `options_json`, giữ `Shadow = PostgreSQL` làm platform invariant, tháo sạch SQL hardcoded (`WHERE so.sync_engine = 'debezium'` & `CASE WHEN mc.engine_type`), và vá triệt để các chỗ DDL cứng/dead code ở Master & Governance.
- **Lộ trình đầy đủ không cắt xén:** Chi tiết hóa file-by-file toàn bộ **Track A (`P0 → P5` trên `cdc-cms-service`, 0 DDL breaking)** kèm bảng trần Ratchet 8 chỉ số, danh sách đầy đủ từng file cần tạo/sửa/tách/xóa, tách 6 God-files (`>600 LOC`), hợp nhất 16 `internal/model/*` → `internal/domain/*`, xóa 5 mutable `Set*` setters, phủ test vùng 0% — **VÀ** gắn kết minh bạch lộ trình **Track B (`B1 → B4`, ADR đã chốt tại `04_decisions_track_b_data_plane_and_schema.md`)** để không mất tầm nhìn tổng thể.
- Qua cổng kiểm định `DG0`, `DG1 + DG2` (v3-Full), `DG3` (`laya_gate.py`), `verify_governance.py`, hiển thị đầy đủ kế hoạch + Code Demo trên chat và DỪNG chờ User `APPROVE P0`.
