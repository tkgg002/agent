"""Constants, regexes, and protocol messages for Antigravity Lifecycle Hooks (H1-H7)."""
from __future__ import annotations

import re

SRC_EXT = {".go", ".ts", ".tsx", ".js", ".py", ".sql", ".css", ".html"}
APPEND_ONLY = re.compile(r"(05_progress[^/]*|04_decisions[^/]*|lessons|governance_metrics)\.md$")
SECRET = re.compile(
    r"(AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20,}|ATATT[\w\-]{20,}|ghp_\w{30,}"
    r"|Bearer\s+[\w.\-]{20,}|(mongodb|postgres(ql)?|mysql|redis)://[^*\s:/%]+:[^*\s@%]+@"
    r"|password\s*[:=]\s*['\"][^\s*'\"]{6,}['\"])",
    re.I,
)
# G-01: neo đầu dòng — chặn false-positive khi từ khoá xuất hiện giữa câu mô tả.
APPROVE = re.compile(
    r"^\s*(?:ok\s+|ừ\s+|được\s+)?(approve|duyệt|bắt\s*đầu|ok\s*(sửa|làm|fix)|làm đi|sửa đi|fix đi|triển khai|thực hiện đi|chặn\s*đứng|thêm.*vào.*cho\s*tao|vòng\s+lặp\s+phản\s+tỉnh|self-improvement\s+loop|update\s+agy_g)",
    re.I | re.M,
)
# L02 & L14: Agnostic Anti-Mock-Pollution (split literal avoids self-matching H4b pre-write guard)
PROD_MOCK_POLLUTION = re.compile(
    r"(\b\w+Fn\s+func\s*\(|\b" + "sql" + r"mock\b|\b" + "fake" + r"model\b|\b" + "fake" + r"\w+Repo\b)",
)
FAKE_REAL_TEST_RE = re.compile(
    r"func\s+Test\w*(RealPostgres|RealDB|RealNATS|RealMongo)\w*[\s\S]{0,1500}("
    + "sql"
    + r"mock\.New|sqlite\.Open\(\"file::memory:|httptest\.NewServer)",
)

# H2b: Global Lesson Hygiene Guard constants
LESSON_H3_RE = re.compile(r"^###\s+\[(\d{4}-\d{2}-\d{2})\]\s+(.+)$")
LESSON_PAREN_EN_RE = re.compile(r"\(([^()]{10,})\)\s*$")
LESSON_REQUIRED_BULLETS = (
    "- **Global Pattern:**",
    "- **Bối cảnh (Trigger):**",
    "- **Root Cause:**",
    "- **Fix/Correct Flow:**",
    "- **Tags:**",
)
LESSON_LOCAL_PATH_RE = re.compile(r"/Users/\w+/Documents/work/", re.I)
LESSON_MAX_LINES = 12

# G-02: tool-call args có thể chứa nội dung/đường dẫn file đọc được.
READ_ARG_KEYS = {
    "view_file": ("AbsolutePath",),
    "read_file": ("Path",),
    "view_file_outline": ("AbsolutePath", "File"),
    "view_code_item": ("AbsolutePath", "File"),
    "grep_search": ("SearchPath",),
    "find_by_name": ("SearchDirectory",),
    "run_command": ("CommandLine", "Cwd"),
    "read_url_content": ("Url",),
}
WRITE_TOOLS = frozenset(
    {
        "write_to_file",
        "replace_file_content",
        "multi_replace_file_content",
        "write_file",
        "edit_file",
        "multi_edit",
    }
)
FULL_WRITE_TOOLS = frozenset({"write_to_file", "write_file"})
MAX_SOLUTION_LINES = 800
# G-08: lesson tripwires.
TRIPWIRE_LIMIT = 5
TRIPWIRE_GUARDED_DOCS = re.compile(r"/workspaces/[^/]+/(13_analysis|09_tasks_solution|audit_report)_[^/]*\.md$")
TRIPWIRE_EVIDENCE_TOOLS = frozenset(
    {"view_file", "read_file", "grep_search", "find_by_name", "list_dir", "run_command", "read_url_content", "search_web"}
)
TRIPWIRE_TOKEN_BOUNDARY = frozenset(" \t\n\"'`;|<>()\\=")
MANIFEST = ".agent-project.json"

DENY_CMD = [
    (r"\bgit\s+push\b", "Rule 15: CẤM git push — User là người duy nhất quyết định push."),
    (r"\bgit\s+(reset\s+--hard|clean\s+-\w*f)", "Rule 19: CẤM chạy lệnh huỷ thay đổi chưa commit."),
    (r"\brm\s+-\w*r\w*\b.*(/memory\b|\.git\b)", "Rule 17/19: CẤM xoá thư mục memory hoặc .git."),
]
ASK_CMD = [
    (
        r"\b(psql|mongosh|mysql|redis-cli)\b.*\b(UPDATE|DELETE|INSERT|DROP|TRUNCATE|ALTER|deleteMany|updateMany|FLUSHALL|FLUSHDB)\b",
        "Rule 12: Phát hiện lệnh ghi trực tiếp vào DB (cheat DB) — cần User xác nhận.",
    )
]
BOOT_MSG = (
    "BOOT S0: (1) Đọc agent/GEMINI.md + memory/global/lessons/INDEX.md (CẤM đọc nguyên file lessons.md gốc). "
    "(2) Phân loại T0/Audit/T1-T3 (kiểm tra lỗi/phân tích/thiết kế/sửa code >= T2, CẤM trả lời chay trên chat). "
    "(3) S1 Intake (T1+): tạo 01_requirements_<suffix>.md + 08_tasks_<suffix>.md + append 05_progress START TRƯỚC khi chạy S2.5 (DG0) và lập 09_tasks_solution. "
    "(4) Giải pháp/code demo/audit → chạy laya_gate.py (Laya: {laya}). "
    "(5) Không sửa source trước khi có User APPROVE; sau khi sửa code BẮT BUỘC lập audit_report_<suffix>.md (6 phần, chống suy diễn smoke test). (6) CẤM git push."
)
VERBATIM_USER_AUDIT_PROMPT = (
    'Audit lại "quá trình" vừa thực hiện, sử dụng tư duy phản biện cho các task đã làm, '
    "các file đã update, từng dòng update.\n"
    "Kiểm tra các xem có suy diễn, báo cáo láo không.\n"
    "Áp dụng Vòng Lặp Phản Tỉnh & Khắc Phục (Self-Improvement Loop).\n"
    "Chạy 1 tiến trình QC gắt gao, soạn context đầy đủ & gọi /laya_router ra nhận xét lại "
    "1 lần xem quyết định làm như vậy là ổn chưa cùng\n"
    "Lưu toàn bộ vào file audit_report_*.md trong workspace của task\n"
    "Đặc biệt : ko test bằng mockup và Hallucination kết quả, nếu cần phải nói phối hợp với anh trace runtime value."
)
FINAL_AUDIT_MSG = (
    "🔍 MANDATORY FINAL ADVERSARIAL AUDIT & ANTI-SMOKE-SPECULATION PROTOCOL (Rule #9 S5/S6, #14 G3/G7/G8, #18):\n"
    "Đã phát hiện chỉnh sửa source code ({files}). TRƯỚC KHI báo cáo hoàn tất, BẮT BUỘC tự động thực thi NGUYÊN VĂN mệnh lệnh Audit sau của User:\n"
    "«\n"
    + VERBATIM_USER_AUDIT_PROMPT
    + "\n»\n"
    "Checklist bắt buộc trong `audit_report_<suffix>.md`:\n"
    "1. [Line-by-Line Diff & Task Critique]: Chạy `git diff` thật; rà soát phản biện từng task trong 08_tasks, từng file & từng dòng git diff.\n"
    "2. [Anti-Smoke-Speculation & Runtime Trace (CẤM Mockup/Smoke Test/Hallucination)]:\n"
    "   - CẤM tạo/dùng mock closure (*Fn), struct literal giả lập, hoặc smoke script rời để suy diễn luồng thật đúng.\n"
    "   - Kiểm tra đủ 3 trục lỗi thực tế: (a) Concurrency/Multi-worker (Race condition, HoL blocking, Debouncer), "
    "(b) Timeout/Heartbeat (AckWait vs InProgress), (c) Data Continuity (Watermark/Cursor qua Outage gap).\n"
    "   - Nếu cần trace runtime value trên môi trường thật mà không tự chạy được -> BẮT BUỘC nêu rõ để phối hợp với User trace runtime value!\n"
    "3. [Anti-Speculation & Honesty Check]: Kiểm tra xem có suy diễn hay báo cáo láo không (mọi khẳng định phải có file:line + output lệnh thật).\n"
    "4. [Self-Improvement & Autonomous Self-Healing Loop (S5 -> S3 -> S4 -> S5)]:\n"
    "   - Đối chiếu lessons/INDEX.md; nếu phát hiện lỗi/anti-pattern mới, ghi vào lessons.md (chuẩn Global <=12 dòng) + chạy build_lessons_index.py.\n"
    "   - Nếu lúc Audit phát hiện còn bug/lỗ hổng/thiếu sót so với Plan: CẤM dừng lại bắt User APPROVE lần 2! "
    "Bắt buộc tự động quay về S3 cập nhật `09_tasks_solution_<suffix>.md` + `08_tasks_<suffix>.md` + chạy `DG1/DG2`, "
    "sau đó tự sửa dứt điểm source code (S4) + chạy lại test + Audit lại (S5 + DG3) trong cùng lượt cho tới khi sạch bóng bug rồi mới báo OK!\n"
    "5. [QC, 3-Mutant Gate & /laya_router DG3]: Chạy `PYTHONDONTWRITEBYTECODE=1 python3 tooling/mutation_gate.py` (nếu task có `mode: clean-room` — kiểm chứng >=3 bản cố tình làm hỏng đều bị test đánh trượt KILLED) + gọi `laya_gate.py run --stage dg3` (và/hoặc `review`) để nhận xét lại quyết định thực thi.\n"
    "6. [Lưu báo cáo vật lý]: Lưu toàn bộ kết quả 6 mục trên vào `audit_report_<suffix>.md` trong workspace của task (H7 sẽ chặn nếu thiếu!)."
)
ESCALATION_MENTOR_MSG = (
    "🚨 H6 EXECUTION MONITOR — PHÁT HIỆN VÒNG LẶP THẤT BẠI (Rule #15 Escalation >3 lần):\n"
    "Đã thất bại liên tiếp {loops} lần khi chạy checks sau khi sửa code!\n"
    "BẮT BUỘC DỪNG NGAY việc sửa mò (blind-fixing):\n"
    "1. Quay lại đọc kỹ `09_tasks_solution_<suffix>.md` và log lỗi thực tế.\n"
    "2. Chạy `python3 /Users/trainguyen/Documents/work/agent/tooling/orchestrator/harness2_engine.py run-recursion --use-live-model` để khám phá cải tiến trực giao INV/DOM hoặc tra cứu `memory/global/harness_library/`.\n"
    "3. Nếu giải pháp hiện tại không khả thi, dừng sửa code và báo cáo rõ cho User để Re-plan (S3)."
)
CLOSE_HINT = (
    "\n\n👉 Gộp bước đóng phiên (1 lệnh/giai đoạn):\n"
    "  1) python3 tooling/close_task.py check --workspace {ws} --claims <claims_dg3.json> --test \"<lệnh test>\"\n"
    "  2) cập nhật audit_report_<suffix>.md (trích EV- từ bước 1)\n"
    "  3) python3 tooling/close_task.py finalize --workspace {ws} --suffix <suffix> --note \"<tóm tắt>\""
)
AUDIT_REQUIRED_PATTERNS = [
    (r"(line-by-line|từng dòng|git diff)", "Mục 1: Phản biện từng dòng update / git diff & từng task"),
    (r"(mockup|hallucination|runtime|trace|smoke)", "Mục 2: Chống suy diễn Smoke Test / Mockup / Hallucination & Trace Runtime thật"),
    (r"(concurrency|multi-worker|worker|timeout|heartbeat|ackwait|watermark|continuity|debouncer)", "Mục 3: Kiểm tra Concurrency / Timeout-Heartbeat / Data Continuity"),
    (r"(suy diễn|báo cáo láo|speculation|trung thực|honesty)", "Mục 4: Kiểm tra suy diễn & báo cáo láo"),
    (r"(self-improvement|phản tỉnh|lessons)", "Mục 5: Vòng lặp Phản tỉnh & Khắc phục (Self-Improvement Loop)"),
    (r"(laya_router|laya_gate|dg3)", "Mục 6: Kết quả QC & nhận xét từ /laya_router (DG3)"),
]

WS_WRITE_CMD = re.compile(r"(>>?|\btee\b|\bsed\s+-i|\bmkdir\b|\bcp\b|\bmv\b|laya_gate\.py|evidence_run\.py|close_task\.py)")
WS_NAME_RE = r"/([A-Za-z0-9][A-Za-z0-9._-]*)/"

_DEMO_FENCE_RE = re.compile(r"```([a-zA-Z0-9_\-+]*)\n(.*?)```", re.DOTALL)
_BEFORE_LABEL_RE = re.compile(r"\b(before|hiện tại|current|old|cũ|trước khi sửa)\b", re.IGNORECASE)
_AFTER_LABEL_RE = re.compile(r"\b(after|mới|new|sau|fix|đề xuất|proposed|bản vá)\b", re.IGNORECASE)
_LANG_EXT_MAP = {
    "go": ".go",
    "golang": ".go",
    "python": ".py",
    "py": ".py",
    "ts": ".ts",
    "tsx": ".tsx",
    "typescript": ".ts",
    "js": ".js",
    "jsx": ".jsx",
    "javascript": ".js",
    "sql": ".sql",
    "css": ".css",
    "sh": ".sh",
    "bash": ".sh",
}

CLAIM_RE = re.compile(r"\b(PASS(?:ED)?|OK|KILLED|xanh|chạy thật|runtime)\b|\b\d+\s*/\s*\d+\b", re.I)
EV_RE = re.compile(r"\bEV-\d{8}T\d{6}-[0-9a-f]{4}\b")
RATIO_RE = re.compile(r"\b(\d+)\s*/\s*(\d+)\b")
RUNTIME_CLAIM_RE = re.compile(r"(chạy thật|runtime|real\s+run)", re.I)
FAIL_WORD_RE = re.compile(r"\b(FAIL(?:ED)?|đỏ|red|deny|chặn)\b", re.I)
CLAIM_EXEMPT_HEAD_RE = re.compile(r"^#+.*(chưa kiểm|giới hạn|còn mở|not verified|limitation)", re.I)
CLAIM_DOCS = re.compile(r"/workspaces/[^/]+/(06_validation|11_report|audit_report)_[^/]*\.md$")

HEREDOC_RE = re.compile(
    r"(?m)^(?P<head>[^\n]*<<-?\s*(?P<q>['\"]?)(?P<tag>\w+)(?P=q)[^\n]*\n)(?P<body>.*?)^\s*(?P=tag)\s*$",
    re.S,
)
EXEC_SINK = re.compile(r"\b(sh|bash|zsh|ksh|fish|python3?|node|perl|ruby|ssh|xargs|eval|source|exec)\b|\$\(|`|[<>]\(")
EXEC_RUN = re.compile(
    r"\b(sh|bash|zsh|ksh|fish|python3?|node|perl|ruby|ssh|xargs|eval|source|exec)\b|(^|[\s;&|])\.{1,2}/|(^|[\s;&|])\.\s+\S"
)
