# T1 SUMMARY: Governance, Brain/Muscle, Workspace & Process Discipline (Part 3/3 | L082–L153)
> **19** bài học, mỗi dòng 1 bài. Đọc file này TRƯỚC; chỉ mở bài đầy đủ khi cần:
> `grep -A12 'ID: L0xx' memory/global/lessons/topics/01_governance_and_workflow.md`

| ID | Bài học | Khi nào trúng (Global Pattern) | Tags |
| :--- | :--- | :--- | :--- |
| `L082` | Single-Responsibility Module Split & Line-Budget Guard | Khi bổ sung tính năng hoặc sửa lỗi trên một codebase [A] đã có kiến trúc phân tầng rõ ràng [B], nếu Agent tiệ… | #governance #workspace #audit-phase #single-res… |
| `L083` | Full Real-LLM Wiring & Single Session Reuse | Trong hệ thống điều phối AI [A], nếu cài điều kiện chặn gọi LLM (if actionMode != "discuss"), dùng hàm ghép c… | #governance #brain #muscle #no-speculation #ful… |
| `L084` | Strict Model Pinning & End-to-End Model Override | Khi người dùng chỉ định một mô hình AI cụ thể [A] hoặc cấu hình định tuyến model động theo độ phức tạp cho từ… | #governance #brain #muscle #strict-model-pinnin… |
| `L085` | Pre-Plan Adversarial Critique Wave DG0 | Khi nhận yêu cầu đầu vào [A] có chứa ví dụ giả định sai thực tế, gọi tên model/bảng không tồn tại trên máy, h… | #governance #pre-flight #no-speculation #09_tas… |
| `L086` | Cross-Model Auditing & Anti-Tautology Gate | Trong pipeline kiểm định chất lượng [A], nếu tất cả các vai trò (BRAIN, MUSCLE, QA, Gate) đều dùng chung một… | #governance #audit-phase #no-speculation #cross… |
| `L087` | Fractal Sub-Task Lifecycle & Wave Barrier | Khi một Task cha [A] được phân rã thành $N$ Sub-Tasks qua các Wave 0..K [B], nếu hệ thống: (1) chỉ đẻ ra các… | #governance #workspace #brain #muscle #approve… |
| `L088` | Persistent Self-Healing Loop & Circuit Breaker | Khi bước kiểm định S5 [A] phát hiện lỗi biên dịch/test/audit [B], nếu hệ thống: (1) dừng ngang sau 3 vòng dù… | #governance #audit-phase #approve #persistent-u… |
| `L089` | Clean-Room Rebuild Isolation Protocol | Khi áp dụng quy trình xây dựng lại phòng sạch (Clean-Room Rebuild — *"Model thấy code gốc thì không viết code… | #governance #propose-only #approve #clean-room-… |
| `L090` | 3-Way Tree Merge & Grader-Free Blind Selector | Khi tối ưu hóa cấu hình đệ quy theo 2 trục trực giao (t_inv và t_dom cùng xuất phát từ base_tree) [A] trong đ… | #governance #workspace #overwrite #three-way-tr… |
| `L091` | Targeted Lookup, Lesson Enforcement & Deep Reference Reuse | Khi bắt đầu phiên làm việc [A] hoặc đánh giá một repository tham chiếu do người dùng cung cấp [B], nếu Agent:… | #governance #workspace #lessons.md #pre-flight… |
| `L092` | Zero-Mockup Evidence & Real Runtime Trace Verification | Khi kiểm chứng các thay đổi chạm vào Database, Message Broker, Telemetry Span hoặc luồng điều phối [A] trên h… | #governance #audit-phase #no-speculation #no-gu… |
| `L093` | Mutation Testing Integrity & Bytecode Cache Invalidation | Khi vận hành công cụ kiểm thử đột biến (mutation_gate.py) kết hợp Hook kiểm soát tài liệu (H4a) [A] trên hệ t… | #governance #audit-phase #mutation-testing-pyc-… |
| `L094` | End-to-End Callchain Tracing & Writer Normalization | Khi thêm tính năng hoặc sửa lỗi đi qua nhiều tầng (Frontend < | #governance #audit-phase #no-speculation #e2e-c… |
| `L095` | Honest Process State, Environment Lock & Physical Metrics | Khi kiểm tra sự cố hoặc đóng phiên bàn giao [A] trên hệ thống [B], nếu Agent: (1) điều tra sự cố trên Docker… | #governance #workspace #05_progress #audit-phas… |
| `L096` | Direct-Answer Summary First, Macro Topology & 1-to-1 Findin… | Khi người dùng đặt câu hỏi, yêu cầu thiết kế hệ thống mới hoặc yêu cầu báo cáo kết quả thực thi [A] trên khun… | #governance #09_tasks_solution #direct-answer-s… |
| `L097` | Strict Scope Focus, Respectful Tone & Zero Defensive Ration… | Trong quá trình làm việc với người dùng [A] trên các bài toán kỹ thuật khắt khe [B], nếu Agent: (1) bắt chước… | #governance #no-speculation #no-guessing #alway… |
| `L141` | No Legacy Data Salvage Band-Aids & Pure Forward Core Fix | Khi xử lý lỗi chuyển đổi lược đồ hoặc định dạng dữ liệu trên hệ thống đồng bộ [A] mà nguyên nhân xuất phát từ… | #governance #brain #architecture #simplicity-fi… |
| `L142` | Full-Stack Live Telemetry Grounding Before Resource Audit T… | Khi người dùng yêu cầu kiểm toán sự cố cạn kiệt bộ nhớ và độ phủ chỉ số giám sát [A] trên môi trường thực tế… | #governance #audit-phase #no-speculation #live-… |
| `L153` | Propagate Errors From Write-Guard Metadata Readers, Sanitiz… | Khi viết hoặc vá bổ sung các luồng đồng bộ lược đồ, thăm dò kết nối và báo cáo kiểm toán cho hệ thống đa dịch… | #governance #error-handling #silent-failure #er… |
