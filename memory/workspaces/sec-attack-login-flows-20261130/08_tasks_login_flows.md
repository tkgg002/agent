# 08 — Task Checklist (`attack_security` — `login_flows`)

- [x] **A0 SURFACE:** Chạy `surface_scan.py` trên các repo lõi luồng đăng nhập (GooPay + Data-Hub/CDC), thu thập `head_sha` từng repo và hợp nhất bề mặt tấn công vào `surface_login_flows.json`.
- [x] **A1 BOUNDARY:** Lập bản đồ ranh giới tin cậy (External Mobile/Web API, Portal Gateways, Internal Moleculer NATS RPC, Redis/MongoDB/PostgreSQL Sinks) và tài sản Fintech mục tiêu (JWT Signing Key, Account/Wallet Session, 2FA/OTP State, Credentials/PII).
- [x] **A2 FLOW TRACE:** Đọc sâu mã nguồn thực tế theo từng luồng đăng nhập (`auth-service`, `mobile-auth-gateway`, `mobile-service`, `landing-page-gateway`, `admin-portal-gateway`, `merchant-portal-gateway`, `uaa-gateway`, `rule-gateway`, `customer-service`, `data-hub/cdc-auth-service`, `data-hub/cdc-cms-service`, `data-hub/cdc-cms-web`).
- [x] **A3 3-PILLAR AUDIT:** Đối chiếu checklist `FSEC-TXN-*`, `FSEC-AUTH-*`, `FSEC-DATA-*`; tổng hợp `findings_login_flows.json` & `attack_report_login_flows.md` kèm `REF`, `call_flow`, `attack_scenario`, Rule #20 masking.
- [x] **A4 HANDOFF CHECK:** Chạy `handoff_check.py validate-attack` qua `evidence_run.py` đạt `pass: true` (`EV-20261130T155739-059c`).
- [x] **A5 DECISION GATE (DG3):** Chạy `laya_gate.py run --stage dg3` thẩm định các finding `Critical`/`High` (kèm `>=2 control_false`, `>=1 control_true`), đạt `gate=PASS` (`06_laya_summary_dg3_20261130T155827.json`).
- [x] **A6 HANDOFF & CLOSE:** Hoàn tất báo cáo, append `DONE` vào `05_progress_login_flows.md`, chạy `verify_governance.py`.

## Phase 2 — `/review_security` (`login_flows_cdc` — Propose-Only)
- [x] **R0 INTAKE:** Chạy `handoff_check.py validate-attack` trên `findings_login_flows_cdc.json` (`pass: true`) và xác minh 0 commit drift trên 3 repo Data-Hub (`cdc-auth-service`, `cdc-cms-service`, `cdc-cms-web`).
- [x] **R1 TRIAGE:** Đối chiếu mã nguồn, unit tests và manifest Ingress/Deployment on-premise cho đủ 4 finding (`FSEC-001`..`FSEC-004` — 4/4 `Confirmed`, 0 `False Positive`).
- [x] **R2 & R3 REMEDIATION & BLAST RADIUS:** Lập `remediation_login_flows_cdc.json` và `security_review_login_flows_cdc.md` với bản vá gốc rễ tối giản, đánh giá 5 trục Blast Radius và kịch bản Verification Gate.
- [x] **R4 HANDOFF CHECK:** Chạy `handoff_check.py validate-review` qua `evidence_run.py` đạt `pass: true` (`EV-20261130T165128-4d66`).
- [x] **R5 DECISION GATE (`dg12`):** Chạy `laya_gate.py run --stage dg12` + `resolve` đạt `gate=PASS` (`06_laya_summary_dg1_20261130T165243.json` & `06_laya_summary_dg2_20261130T165243.json`), cập nhật biên lai vào `security_review_login_flows_cdc.md` và chạy lại `handoff_check.py`.
- [x] **R6 REPORT & WAIT APPROVE:** Trình báo cáo + Code Demo + cảnh báo tương thích ngược cho User và DỪNG chờ `APPROVE` (Propose-Only, 0 chỉnh sửa source code).
