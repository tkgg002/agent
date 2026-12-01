---
tier: T2
project: ai-orchestrator
repo_path: /Users/trainguyen/Documents/work/ai-orchestrator
mode: propose-only
version: v2-unified
created_at: 2026-11-27T16:08:00+07:00
---

# 01 (v2 Unified). Requirements — Kế hoạch Refactor Tổng thể `ai-orchestrator` (Đáp ứng 8/8 Checklist `REQUEST_CHANGES`)

## 1. Mục tiêu Hợp nhất (v2)
- Viết lại **1 bản thiết kế hợp nhất duy nhất** (không khâu vá từ bản nháp cũ) giải quyết triệt để 5 mâu thuẫn nội tại (`C1..C5`), 6 lỗ hổng kỹ thuật sâu (`2.1..2.6`), lỗi ẩn `scout.go:21` (URI password chứa `@`), và cấu trúc lại lộ trình thành **3 Đợt · 6 Pha sạch (`P0 → P5`)** loại bỏ Big-Bang tại `P1`.
- **Phạm vi lượt này:** `PROPOSE-ONLY` — hoàn thiện bản v2, chạy kiểm định `DG1+DG2` mới, và dừng chờ User `APPROVE` từng Đợt.

## 2. Yêu cầu Chốt Cứng Từ Review (`8/8 Checklist`)
1. **1 Schema SQLite duy nhất (11 bảng)** + Migration `v001→v002` (`VACUUM INTO` backup + backfill từ disk/dotfiles, bảo toàn `68` dòng `autopilot_rounds` thật).
2. **Xóa sạch Split-Brain:** Archive `git tag archive/tui-20261127` và **xóa `internal/tui` (`16.5K` LOC) ở P0**; File-by-File Disposition xóa dứt điểm `internal/orchestrator/*` (`2.9K` LOC), legacy `internal/agent/*` (`~4K` LOC) và `internal/beads/*` ở P1.
3. **Local-First Concurrency:** Xóa Lease 30s/Heartbeat 10s; dùng `flock` `.orchestrator/daemon.lock` + `owner_pid`/`boot_id` startup recovery + `executil.CommandContext` có `Setpgid: true` & `syscall.Kill(-pid, SIGKILL)`; tách SQLite **Write Pool (`MaxOpenConns=1`, `BEGIN IMMEDIATE`)** và **Read Pool (`mode=ro`, `MaxOpenConns=4`)**.
4. **Git Worktree, Merge Conflict & Multi-Repo Saga Policy:** Khóa Task-to-Task cùng repo ở Story Wave; Wave Barrier 2 pha + rollback `git reset --hard <PreWaveSHA>` + `git clean -fd` trên worktree nhánh task cô lập + `git worktree prune`; conflict `<<<<<<<` dừng & escalate cho User.
5. **Bảo mật Cục bộ 4 Lớp:** Strict `Host` check (chống DNS-rebinding), chặn `Sec-Fetch-Site: cross-site` + ép `Content-Type: application/json` + chặn missing `Origin` (trừ `X-Orch-Request: 1`/Bearer), Slot C mặc định **Closed Presets** (`--enable-shell` opt-in), `SecretStore` dùng **ENV → macOS Keychain**, và sửa `scout.go:21` dùng `strings.LastIndex(..., "@")`.
6. **1 Outbox SQLite duy nhất (`outbox_events`):** Migrate 1 lần từ `pending.jsonl` rồi xóa file; **bỏ `When` DSL & Graph Editor**, chốt **3 Canonical Lifecycles (`Story`, `Task`, `SubTask`)** + Step Toggles (`enabled`, `extents`) + Single-Step Re-run + `pinned_lifecycle_ver`.
7. **Capability Matrix `internal/runner` + Guardrails + Contracts:** Vá `claude.go:83` (`ctx`), gắn `Setpgid` cho 8/8 runner, `TraceLedgerDecorator` thay `runTracedAntigravityComplete`, Global LLM Semaphore + Cumulative Cost Cap, `SEARCH/REPLACE` Patch-First (`180s/300s` + 1 repair + fallback `<400 LOC`), và Python `/brd_review` bridge (venv, stdout JSON, timeout, `MaskSecrets` trên stderr).
8. **Lộ trình 3 Đợt · 6 Pha sạch:** Đợt 1 (`P0` Hygiene/Security/Xóa TUI + `P1` Pure Strangler 0 tính năng mới) → Đợt 2 (`P2` 3-Tier Engine + Queue/Wave + Patch-First + `Wave-Extents`) → Đợt 3 (`P3` CQRS API/Fast Tests + `P4` Light-First Bright CMS 1 bộ token duy nhất `cms-tokens.css` + `P5` Cutover/CI).
