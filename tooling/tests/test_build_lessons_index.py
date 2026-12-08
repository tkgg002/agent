#!/usr/bin/env python3
"""Unit tests for tooling/build_lessons_index.py."""
from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import build_lessons_index  # noqa: E402


SAMPLE_LESSONS = """# 📚 Hard-Tech Patterns & Tripwires

### [2026-10-16] Lỗi quên truyền ancestors khi PUT Confluence (Missing ancestors on Confluence Page Update)
- **Global Pattern:** [A] gọi PUT [B] thiếu `ancestors`.
- **Bối cảnh (Trigger):** Cập nhật trang con trên hệ thống tài liệu [B].
- **Root Cause:** Payload PUT bỏ sót trường `ancestors`.
- **Fix/Correct Flow:** Luôn giữ nguyên `ancestors` từ bản đọc trước khi PUT.
- **Tags:** #confluence #pipeline

### [2026-10-15] Lỗi gọi Form.useWatch trong nhánh JSX có điều kiện (Conditional React Hook Call)
- **Global Pattern:** [A] gọi hook trong ternary JSX.
- **Bối cảnh (Trigger):** Render form động ở frontend [A].
- **Root Cause:** Vi phạm Rules of Hooks khi nhánh điều kiện thay đổi.
- **Fix/Correct Flow:** Khai báo `useWatch` ở đầu function component.
- **Tags:** #react #frontend

### [2026-10-14] Lỗi UNIQUE constraint PostgreSQL SQLSTATE 23505 (Postgres Unique Constraint Collision)
- **Global Pattern:** [A] insert trùng key vào bảng [B].
- **Bối cảnh (Trigger):** Ghi đồng thời nhiều bản ghi cùng khóa duy nhất.
- **Root Cause:** Không dùng upsert hoặc kiểm tra trùng khóa.
- **Fix/Correct Flow:** Dùng `ON CONFLICT DO UPDATE` theo khóa duy nhất.
- **Tags:** #postgres #sql

### [2026-10-13] Lỗi đóng sqlDB.Close() trước khi goroutine dừng hẳn (Goroutine Shutdown Race)
- **Global Pattern:** [A] close DB khi worker nền đang chạy.
- **Bối cảnh (Trigger):** Tắt dịch vụ backend [A] khi nhận tín hiệu dừng.
- **Root Cause:** Gọi `sqlDB.Close()` trước `wg.Wait()`.
- **Fix/Correct Flow:** Chờ `wg.Wait()` hoàn tất rồi mới đóng kết nối.
- **Tags:** #golang #concurrency

### [2026-10-12] Tự ý sửa code khi đang Audit (Violation of Propose-Only Rule #13)
- **Global Pattern:** [A] sửa code khi chưa có APPROVE của người dùng.
- **Bối cảnh (Trigger):** Thực hiện kiểm toán kiến trúc hoặc điều tra lỗi.
- **Root Cause:** Nhảy cóc qua bước trình phương án và chờ phê duyệt.
- **Fix/Correct Flow:** Luôn giữ Propose-Only và chờ lệnh APPROVE tường minh.
- **Tags:** #governance #audit-propose-only
"""


def _make_large_t1_lessons(count: int) -> str:
    blocks = ["# 📚 Large Governance Lessons\n"]
    for i in range(1, count + 1):
        blocks.append(
            f"### [2026-11-{(i % 28) + 1:02d}] Quy tắc kiểm định bài học quản trị số {i:03d} "
            f"(Governance Audit Discipline Pattern Case {i:03d})\n"
            f"- **Global Pattern:** Khi hệ thống [A] kiểm toán quy trình quản trị số {i:03d} trên kho [B] có nhiều bước xác minh -> bắt buộc đối chiếu bằng chứng vật lý.\n"
            f"- **Bối cảnh (Trigger):** Thực thi kiểm định governance số {i:03d} cho tác vụ [A].\n"
            f"- **Root Cause:** Thiếu bước đối chiếu tài liệu vật lý ở mục {i:03d}.\n"
            f"- **Fix/Correct Flow:** Kiểm chứng đầy đủ trước khi đóng phiên ở mục {i:03d}.\n"
            f"- **Tags:** #governance #audit-phase #workspace #no-speculation\n"
        )
    return "\n".join(blocks)


class TestBuildLessonsIndex(unittest.TestCase):
    def test_build_index_conserves_entries_and_respects_size(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            src = tmp_path / "lessons.md"
            out = tmp_path / "lessons"
            src.write_text(SAMPLE_LESSONS, encoding="utf-8")

            stats = build_lessons_index.build_index(src, out)
            self.assertEqual(stats["source_entries"], 5)
            self.assertEqual(stats["summary_entries"], 5)
            self.assertEqual(stats["topic_entries"], 5)
            self.assertLess(stats["index_bytes"], build_lessons_index.MAX_INDEX_BYTES)
            self.assertLess(stats["summary_bytes_max"], build_lessons_index.MAX_SUMMARY_BYTES)
            # Source file must remain 100% untouched
            self.assertEqual(src.read_text(encoding="utf-8"), SAMPLE_LESSONS)
            self.assertTrue((out / "INDEX.md").is_file())
            summary_files = list((out / "topics").glob("*.summary.md"))
            full_files = [p for p in (out / "topics").glob("*.md") if not p.name.endswith(".summary.md")]
            self.assertEqual(len(summary_files), 5)
            self.assertEqual(len(full_files), 5)

    def test_large_topic_auto_shards_and_passes_verify_governance(self) -> None:
        import verify_governance  # noqa: E402

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            src = tmp_path / "lessons.md"
            out = tmp_path / "lessons"
            src.write_text(_make_large_t1_lessons(65), encoding="utf-8")

            stats = build_lessons_index.build_index(src, out)
            self.assertEqual(stats["source_entries"], 65)
            self.assertEqual(stats["summary_entries"], 65)
            self.assertEqual(stats["topic_entries"], 65)
            self.assertLess(stats["summary_bytes_max"], build_lessons_index.MAX_SUMMARY_BYTES)

            t1_shards = sorted((out / "topics").glob("01_governance_and_workflow_p*.summary.md"))
            self.assertGreaterEqual(len(t1_shards), 2)
            self.assertFalse((out / "topics" / "01_governance_and_workflow.summary.md").exists())
            for shard in t1_shards:
                self.assertLess(len(shard.read_bytes()), build_lessons_index.MAX_SUMMARY_BYTES)

            index_text = (out / "INDEX.md").read_text(encoding="utf-8")
            self.assertIn("01_governance_and_workflow_p1.summary.md", index_text)
            self.assertIn("01_governance_and_workflow_p2.summary.md", index_text)
            self.assertTrue(verify_governance.verify_global_lessons_integrity(src, out / "INDEX.md"))

    def test_stale_summary_file_pruned_on_shard_and_unshard(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            src = tmp_path / "lessons.md"
            out = tmp_path / "lessons"

            # Start with single-file T1 summary
            src.write_text(SAMPLE_LESSONS, encoding="utf-8")
            build_lessons_index.build_index(src, out)
            self.assertTrue((out / "topics" / "01_governance_and_workflow.summary.md").is_file())

            # Grow T1 -> auto-shard and prune old single summary
            src.write_text(_make_large_t1_lessons(65), encoding="utf-8")
            build_lessons_index.build_index(src, out)
            self.assertFalse((out / "topics" / "01_governance_and_workflow.summary.md").exists())
            self.assertTrue((out / "topics" / "01_governance_and_workflow_p1.summary.md").is_file())
            self.assertTrue((out / "topics" / "01_governance_and_workflow_p2.summary.md").is_file())

            # Shrink back -> single summary restored and stale _p* shards pruned
            src.write_text(SAMPLE_LESSONS, encoding="utf-8")
            build_lessons_index.build_index(src, out)
            self.assertTrue((out / "topics" / "01_governance_and_workflow.summary.md").is_file())
            self.assertEqual(list((out / "topics").glob("01_governance_and_workflow_p*.summary.md")), [])

    def test_validate_before_write_preserves_existing_bundle_on_error(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            src = tmp_path / "lessons.md"
            out = tmp_path / "lessons"
            src.write_text(SAMPLE_LESSONS, encoding="utf-8")
            build_lessons_index.build_index(src, out)
            sentinel = (out / "INDEX.md").read_text(encoding="utf-8")

            orig_max = build_lessons_index.MAX_SUMMARY_BYTES
            try:
                build_lessons_index.MAX_SUMMARY_BYTES = 100
                with self.assertRaises(RuntimeError):
                    build_lessons_index.build_index(src, out)
            finally:
                build_lessons_index.MAX_SUMMARY_BYTES = orig_max

            self.assertEqual((out / "INDEX.md").read_text(encoding="utf-8"), sentinel)


if __name__ == "__main__":
    unittest.main()
