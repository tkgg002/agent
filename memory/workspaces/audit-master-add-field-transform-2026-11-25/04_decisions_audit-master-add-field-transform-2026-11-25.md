# 04 — Decisions (Append ONLY)

- [2026-11-25T17:23:50+07:00] [Agent:laya_gate] DG3 A-F4 FLAG resolved: Verified verbatim at REF: /Users/trainguyen/Documents/work/data-hub/centralized-data-service/internal/service/master/transmuter.go:1647-1661 — isFullSync branch executes ON CONFLICT (%s) DO UPDATE SET %s without WHERE clause, while else branch enforces WHERE COALESCE(EXCLUDED._source_ts, 0) >= COALESCE(%s._source_ts, 0) - 2000.
