#!/usr/bin/env python3
"""surface_scan.py — Step A0 Read-Only Fintech attack surface scanner (0 LLM token, stdlib).

Usage:
  python3 tooling/security_audit/surface_scan.py --repo <path> --out <surface.json> [--manifest <path>]

Scans a target repository read-only (ADR-07 project-agnostic) and categorizes candidate
security touchpoints with exact file:line references into 5 buckets:
  1. http_entrypoints
  2. webhooks_callbacks
  3. async_workers_consumers (Kafka, NATS/JetStream, RabbitMQ/SQS, cron/scheduler, SQL triggers/migrations)
  4. money_and_state_sinks
  5. sensitive_config_touchpoints (always masked per Rule #20)

Exit codes: 0 OK | 3 invalid input / write denied.
"""
from __future__ import annotations

import argparse
import os
import re
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence

if __package__:
    from .common import (  # noqa: E402
        load_fintech_keywords,
        load_security_manifest,
        mask_secrets,
        resolve_git_head_sha,
        safe_write_json,
    )
else:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from common import (  # noqa: E402
        load_fintech_keywords,
        load_security_manifest,
        mask_secrets,
        resolve_git_head_sha,
        safe_write_json,
    )

SKIP_DIRS = frozenset(
    {
        ".git",
        "node_modules",
        "vendor",
        "dist",
        "build",
        "target",
        "__pycache__",
        ".venv",
        "venv",
        ".idea",
        ".vscode",
        ".next",
        "coverage",
    }
)

SCAN_EXTS = frozenset(
    {
        ".go",
        ".ts",
        ".tsx",
        ".js",
        ".jsx",
        ".py",
        ".java",
        ".kt",
        ".rb",
        ".cs",
        ".rs",
        ".sql",
        ".yaml",
        ".yml",
        ".json",
        ".toml",
    }
)

TEST_FILE_RE = re.compile(
    r"(?:_test\.go$|\.test\.[jt]sx?$|\.spec\.[jt]sx?$|^test_.*\.py$|_test\.py$)",
    re.I,
)

HTTP_ENTRY_RE = re.compile(
    r"(?:\.(?:GET|POST|PUT|DELETE|PATCH|Handle|HandleFunc|Group|Route)\s*\("
    r"|@(?:app|router)\.(?:get|post|put|delete|patch|route)\s*\("
    r"|@(?:Get|Post|Put|Delete|Patch|Request)Mapping\b"
    r"|\bhttp\.HandleFunc\b"
    r"|\bexpress\.Router\b|\bAPIRouter\b|\bFastAPI\b)",
    re.I,
)

WEBHOOK_RE = re.compile(
    r"(?:\b(?:webhook|callback|ipn|notify_url|payment_callback)\b"
    r"|x-signature|verify[_-]?signature|verify[_-]?webhook|hmac\.New|createHmac)",
    re.I,
)

ASYNC_PATTERNS: List[tuple[re.Pattern[str], str]] = [
    (
        re.compile(
            r"\b(?:sarama|confluent_kafka|kafkajs|aiokafka|ConsumeClaim|ConsumerGroup|kafka\.NewReader|@KafkaListener)\b",
            re.I,
        ),
        "kafka",
    ),
    (
        re.compile(
            r"\b(?:JetStream|QueueSubscribe|js\.Consume|jetstream\.New|nats\.Msg|nats\.Subscribe)\b",
            re.I,
        ),
        "nats_jetstream",
    ),
    (
        re.compile(
            r"\b(?:amqp091|streadway/amqp|pika\.|ReceiveMessage|sqs\.Client|@RabbitListener)\b",
            re.I,
        ),
        "rabbitmq_sqs",
    ),
    (
        re.compile(
            r"\b(?:robfig/cron|node-cron|cron\.New|@Scheduled|celery\.task|@shared_task|time\.NewTicker)\b",
            re.I,
        ),
        "cron_scheduler",
    ),
    (
        re.compile(
            r"\b(?:CREATE\s+(?:OR\s+REPLACE\s+)?TRIGGER|ALTER\s+TABLE|CREATE\s+UNIQUE\s+INDEX)\b",
            re.I,
        ),
        "sql_trigger_or_migration",
    ),
]

DB_WRITE_TX_RE = re.compile(
    r"(?:\b(?:BEGIN\s+TRANSACTION|BeginTx|WithTransaction|Transaction\s*\(|FOR\s+UPDATE)\b"
    r"|\b(?:UPDATE\s+\w+\s+SET|INSERT\s+INTO|DELETE\s+FROM)\b"
    r"|\.(?:Exec|ExecContext|Save|Create|Updates|UpdateOne|InsertOne|BulkWrite|Commit)\s*\()",
    re.I,
)

SENSITIVE_CONFIG_RE = re.compile(
    r"(?:\b(?:os\.Getenv|os\.environ|process\.env|viper\.Get|InsecureSkipVerify|rejectUnauthorized)\b"
    r"|\b(?:logger|log|console)\.(?:Info|Warn|Error|Debug|Printf|Println|log|error)\b[^\n]*(?:pan|cvv|otp|pin|card|token|secret|password|account_no|cccd)"
    r"|\b(?:hmac_secret|webhook_secret|api_secret|private_key)\b)",
    re.I,
)

MAX_HITS_PER_FILE_BUCKET = 10
MAX_FILE_BYTES = 512_000
MAX_LINE_CHARS = 4_000
SKIP_FILENAMES = frozenset({"package-lock.json", "yarn.lock", "pnpm-lock.yaml", "go.sum", "Cargo.lock"})


def _is_test_path(rel_path: str) -> bool:
    parts = Path(rel_path).parts
    if any(p.lower() in ("test", "tests", "__tests__", "testdata", "fixtures") for p in parts[:-1]):
        return True
    return bool(TEST_FILE_RE.search(parts[-1]))


def scan_repository(
    repo_root: Path,
    manifest_path: Optional[Path] = None,
    max_hits_per_bucket: int = 200,
) -> Dict[str, Any]:
    """Read-only walk of repo_root producing structured Fintech attack surface map."""
    keywords = load_fintech_keywords(manifest_path)
    cfg = load_security_manifest(manifest_path)
    extra_excludes = set(cfg.get("exclude_dirs", []) or [])
    skip_dirs = SKIP_DIRS | extra_excludes

    money_kw_rx = re.compile(
        r"\b(?:" + "|".join(re.escape(k) for k in keywords) + r")\b", re.I
    )

    buckets: Dict[str, List[Dict[str, Any]]] = {
        "http_entrypoints": [],
        "webhooks_callbacks": [],
        "async_workers_consumers": [],
        "money_and_state_sinks": [],
        "sensitive_config_touchpoints": [],
    }

    files_scanned = 0
    for dirpath, dirnames, filenames in os.walk(repo_root):
        dirnames[:] = sorted(d for d in dirnames if d not in skip_dirs)
        for fname in sorted(filenames):
            if fname in SKIP_FILENAMES:
                continue
            fpath = Path(dirpath) / fname
            if fpath.suffix.lower() not in SCAN_EXTS:
                continue
            rel = fpath.relative_to(repo_root).as_posix()
            if _is_test_path(rel):
                continue
            try:
                if fpath.stat().st_size > MAX_FILE_BYTES:
                    continue
                text = fpath.read_text(encoding="utf-8", errors="ignore")
            except OSError:
                continue

            files_scanned += 1
            lines = text.splitlines()
            is_sql_migration = fpath.suffix.lower() == ".sql" and (
                "migration" in rel.lower() or "trigger" in text.lower()
            )
            file_has_money_kw = bool(money_kw_rx.search(text))
            file_counts = {k: 0 for k in buckets}

            def _add(bucket: str, line_no: int, line_text: str, tag: str) -> None:
                if (
                    len(buckets[bucket]) >= max_hits_per_bucket
                    or file_counts[bucket] >= MAX_HITS_PER_FILE_BUCKET
                ):
                    return
                file_counts[bucket] += 1
                buckets[bucket].append(
                    {
                        "ref": f"{rel}:{line_no}",
                        "tag": tag,
                        "excerpt": mask_secrets(line_text.strip()[:200]),
                    }
                )

            for idx, ln in enumerate(lines, 1):
                if len(ln) > MAX_LINE_CHARS:
                    continue
                if HTTP_ENTRY_RE.search(ln):
                    _add("http_entrypoints", idx, ln, "http_route")
                if WEBHOOK_RE.search(ln):
                    _add("webhooks_callbacks", idx, ln, "webhook_or_signature")
                for async_rx, async_tag in ASYNC_PATTERNS:
                    if async_rx.search(ln):
                        _add("async_workers_consumers", idx, ln, async_tag)
                        break
                if file_has_money_kw and DB_WRITE_TX_RE.search(ln):
                    _add("money_and_state_sinks", idx, ln, "money_db_write_or_tx")
                if SENSITIVE_CONFIG_RE.search(ln):
                    _add("sensitive_config_touchpoints", idx, ln, "config_or_sensitive_log")

            if is_sql_migration and file_counts["async_workers_consumers"] == 0 and lines:
                _add("async_workers_consumers", 1, lines[0], "sql_migration_file")

    return {
        "schema_version": "1.0",
        "repo": str(repo_root.resolve()),
        "head_sha": resolve_git_head_sha(repo_root),
        "files_scanned": files_scanned,
        "money_keywords_count": len(keywords),
        "summary": {k: len(v) for k, v in buckets.items()},
        "surface": buckets,
    }


def main(argv: Optional[Sequence[str]] = None) -> int:
    ap = argparse.ArgumentParser(
        description="Read-Only Fintech attack surface scanner (Step A0, 0 LLM token)"
    )
    ap.add_argument("--repo", required=True, help="Target repository path to scan")
    ap.add_argument("--out", required=True, help="Output JSON path (surface_<suffix>.json)")
    ap.add_argument("--manifest", help="Optional <repo>/.agent-project.json path")
    args = ap.parse_args(argv)

    repo_root = Path(args.repo)
    if not repo_root.is_dir():
        print(f"ERROR: repo directory not found: {args.repo}", file=sys.stderr)
        return 3

    manifest_path = Path(args.manifest) if args.manifest else (repo_root / ".agent-project.json")
    if not manifest_path.is_file():
        manifest_path = None

    result = scan_repository(repo_root, manifest_path=manifest_path)
    try:
        safe_write_json(Path(args.out), result)
    except (FileExistsError, OSError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 3

    print(
        f"OK: scanned {result['files_scanned']} files (head_sha={result['head_sha']}) -> {args.out} "
        f"| summary={result['summary']}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
