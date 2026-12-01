tier: T2
mode: propose-only-audit

# 01. Requirements — Diff Review `feature/GP2-5603-ops-order-trans -> testing-1.12.0` (`admin-portal-gateway`)

## 1. Mục tiêu
- Review độc lập (Propose-Only) 4 lăng kính (Security / Logic / Design / Contract), L1 Base + L2 Pack fintech, không có L3 profile (repo chưa có `.agent-project.json`).

## 2. Phạm vi
- Repo: `/Users/trainguyen/Documents/work/admin-portal-gateway`
- Base: `origin/testing-1.12.0` (`b72979e3`) | Head: `origin/feature/GP2-5603-ops-order-trans` (`8997c6a9`), merge-base = base (1 commit, 3 file).
- Phía contract bên kia: `core-trans-proxy-history-service-v2` nhánh `origin/feature/GP2-5603-ops-order-trans` (`2a2c24d`).

## 3. Ràng buộc
- TC-01: không sửa source, không checkout, không push. TC-02: finding phải có REF + trích dẫn. TC-03: B-CON-18 kiểm cả hai đầu.
