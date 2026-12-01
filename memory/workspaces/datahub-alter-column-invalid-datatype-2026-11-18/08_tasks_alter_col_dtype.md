# 08 Tasks — alter_col_dtype
- [x] T1 S2: truy vết error string → `centralized-data-service/internal/handler/shadow/schema_ddl_handler.go:694-697`
- [x] T2 S2: reproduce whitelist mismatch (20/44 UI types bị reject)
- [x] T3 S4 (sau APPROVE): thay guard `base.IsSafeType` → `shadowservice.IsTypeWhitelisted` tại schema_ddl_handler.go:695 (+ :209 pkType)
- [x] T4 S4: unit test table-driven cho handler guard (VARCHAR, VARCHAR[], _INT8, BOOLEAN[], injection `TEXT; DROP` → reject)
- DoD: `go test ./internal/handler/shadow/... ./internal/service/shadow/...` PASS; retry approve rule trên env lỗi → activity `alter-column` success.
