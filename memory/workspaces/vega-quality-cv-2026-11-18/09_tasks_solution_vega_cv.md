tier: T2
# 09. Solution (PROPOSE-ONLY phần sửa sidecar/tách; chờ APPROVE vị trí) — vega_cv

## F1 CV tách theo claim (ĐÃ CHẠY, chỉ đọc + file mới)
- random 5-fold 0.8697; claim-grouped 0.8396; majority train 0.6742 => head có học tín hiệu thật trên phân phối train (hơn baseline ~17 điểm), rò rỉ theo claim nhỏ (~3 điểm).
- Nhưng train->gold 0.5833 (gold majority 0.4167): dịch chuyển phân phối train/gold. Train 269/122/8 (INCORRECT/CORRECT/UNSUPPORTED) vs gold 20/20/8.
- Prior-corrected (trừ log prior) 0.7083 trên gold (cần xác nhận trên holdout mới).

## F2 Bỏ replay trùng khi fit => dùng fc.unique_examples (đã có) trong run_ttt_fit_sync; loại state trùng + state trùng nhãn mâu thuẫn.
## F3 Fit tăng dần => feature cache theo sha1(state|question|backbone); fit = đọc cache + TTTHead.fit (giây), chỉ tính feature cho state mới. Tự viết fit từ cache thay vì vegaml.fit(): head = TTTHead(label_ids).fit(X,y); đăng ký vega_model.heads[qid]=(head,cv); cv = cross_val_accuracy.
## F4 Guard: đổi min_acc cứng 0.75 -> "TTT >= engine + 10 điểm VÀ >= majority gold"; thêm hiệu chỉnh prior; mở rộng gold.
## F5 HUMAN_GATE: thêm nguồn thu thập chạy tự động (resolve FLAG, audit verdict, 04_decisions) + replay định kỳ; sửa mirror/queue khi sidecar down.
## F6 Tách Vega: vegaml-service độc lập (repo/thư mục riêng, venv/data/HF riêng, API HTTP /health /v1/predict /v1/systemone/*), ai-orchestrator chỉ là client HTTP (Go agentgate/vega_sidecar.go) + biến VEGA_URL.
