# 08 Tasks — vega_collect
- [ ] T1 vega_collect.py (dry-run mặc định) 4 nguồn: control claims mới, FLAG resolved, user APPROVE/REQUEST_CHANGES, first-dg1-BLOCK.
- [ ] T2 Lấy mẫu 20 dòng/nguồn cho User kiểm tay nhãn; chỉ bật nguồn nào đạt.
- [ ] T3 Gold mới: holdout theo thời gian (20% claim mới nhất, không bao giờ fit) + 30 dòng User kiểm tay.
- [ ] T4 collect.sh + launchd 12:15 (collect -> POST /fit nếu >=30 dòng mới). DoD: dry-run, apply, health sau fit, EV-.
