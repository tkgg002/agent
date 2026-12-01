---
tier: T2
suffix: remove_fake_trackers
workspace: refactor-ai-orchestrator-2026-11-27
status: DONE
head_commit: 05a6066
dg3_summary: 06_laya_summary_dg3_20261201T090224.json
---

# 06 · Validation Evidence — `remove_fake_trackers`

- `git diff --stat 07f23cb..HEAD`: `exit=0` — **`EV-20261201T090007-8e70`**
- `go vet ./...`: `exit=0` — **`EV-20261201T090007-4f29`**
- `npm run typecheck` (`web/`): `exit=0` — **`EV-20261201T090008-4946`**
- `npm test` (`web/`, 4 passed): `exit=0` — **`EV-20261201T090011-1879`**
- `go run ./cmd/orchestrator daemon --once`: `exit=0` — **`EV-20261201T090014-5311`**
- `go build -o ./bin/orchestrator ./cmd/orchestrator`: `exit=0` — **`EV-20261201T090018-70f0`**
- `go test -count=1 ./...`: `exit=0` — **`EV-20261201T090019-1cf8`**
- `go test -race -count=1 ./internal/runner/... ./internal/webui/...`: `exit=0` — **`EV-20261201T090045-acf6`**
- Live sandbox check (`127.0.0.1:18099`): legacy `gpay-datahub.atlassian.net` auto-purged to `[]`; `POST /api/trackers/test` on `https://gpay-datahub.atlassian.net` returns real `HTTP 502` (`http_status: 404`, `"status": "error"`, đối chiếu `EV-20261201T090045-acf6`).
- `DG3`: `06_laya_summary_dg3_20261201T090224.json` — `"gate": "PASS"` (`trusted_rounds: ["r1", "r2", "r3"]`, 5 claims `ACCEPT`, đối chiếu `EV-20261201T090045-acf6`).
