---
tier: T2
mode: audit
project: data-hub
---
# 01 Requirements — Audit: snapshot gây out-of-memory & mức theo dõi trên /system-health
- Câu hỏi 1: Snapshot bị OOM là do "cache trong RAM bị nhồi nhanh hơn tốc độ xả" (không phải do tiêu thụ RAM chung) — có đúng không?
- Câu hỏi 2: /system-health đã có chỉ số theo dõi việc này chưa?
- Phạm vi: centralized-data-service (worker: BatchBuffer, SnapshotRunner, KafkaConsumer), cdc-cms-service (collector + probes), cdc-cms-web (SystemHealth.tsx), helm testing.
- Audit Propose-Only: KHÔNG sửa code.
## Technical Constraints (lessons)
- L091 (watermark/verify-before-commit), L021 (drain buffer), G4 runtime evidence; chưa có log pod OOMKilled (kubectl không có context) → mọi kết luận về nguyên nhân OOM thực tế phải ghi HYPOTHESIS.
