---
tier: T2
project: data-hub
---
# 01 Requirements — System Health "Network Error" trên testing
- Triệu chứng: trang `/system-health` (cdc-cms-web) trên testing hiển thị "Không tải được System Health — Network Error".
- Môi trường: FE https://testing-cdc-cms.goopay.vn → BE https://testing-cdc-cms-api.goopay.vn (goopay-testing/data-hub/onpremise-fpt/cdc-cms-web.yaml).
- Yêu cầu: tìm root cause có bằng chứng, đề xuất 1 phương án tối ưu (Propose-Only, chờ APPROVE).
## Technical Constraints (lessons)
- G2 Propose-Only; G4 runtime exercise (verify bằng curl thật trên testing sau deploy).
