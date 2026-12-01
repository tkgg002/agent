import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
AGENT_ROOT = HERE.parents[1]
SA_DIR = AGENT_ROOT / "tooling" / "security_audit"
sys.path.insert(0, str(SA_DIR))
sys.path.insert(0, str(AGENT_ROOT))

import common  # noqa: E402
import handoff_check  # noqa: E402
import surface_scan  # noqa: E402
from tooling.orchestrator import harness2_engine as h2  # noqa: E402


def _init_git_repo(repo_dir: Path) -> str:
    subprocess.run(["git", "-C", str(repo_dir), "init", "-q"], check=True)
    subprocess.run(["git", "-C", str(repo_dir), "config", "user.email", "audit@test.local"], check=True)
    subprocess.run(["git", "-C", str(repo_dir), "config", "user.name", "Audit Test"], check=True)
    subprocess.run(["git", "-C", str(repo_dir), "add", "."], check=True)
    subprocess.run(["git", "-C", str(repo_dir), "commit", "-q", "-m", "init"], check=True)
    return subprocess.run(
        ["git", "-C", str(repo_dir), "rev-parse", "HEAD"],
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()


def _make_sample_finding(
    fid: str = "FSEC-001",
    *,
    severity: str = "Critical",
    status: str = "VERIFIED",
    ref: str = "repo/wallet.go:1-5",
    excerpt: str = "SELECT id, amount FROM ledger_a UNION ALL SELECT id, amount FROM ledger_b",
) -> dict:
    return {
        "finding_id": fid,
        "title": "Read-then-write debit without atomic balance guard",
        "severity": severity,
        "category": "transaction_integrity",
        "rule_refs": ["FSEC-TXN-01", "F-LOG-04"],
        "status": status,
        "evidence": [{"ref": ref, "symbol": "WalletRepo.Debit", "excerpt": excerpt}],
        "call_flow": [
            "POST /v1/transfers (handler/transfer.go:3)",
            "WalletRepo.Debit (repo/wallet.go:4)",
        ],
        "attack_scenario": {
            "attacker_profile": "Authenticated wallet owner",
            "entry_point": "POST /v1/transfers (handler/transfer.go:3)",
            "preconditions": ["Source wallet has positive balance S"],
            "attack_steps": [
                "Step 1: Send concurrent transfer requests totaling more than S.",
                "Step 2: Parallel goroutines read balance before commit at repo/wallet.go:4 and over-debit.",
            ],
            "broken_control": "Missing atomic UPDATE WHERE balance >= amount and unique idempotency key.",
            "blast_chain": "Can chain with payout withdrawal prior to daily reconciliation.",
        },
        "impact": {
            "financial": "Double-spend and negative wallet balance.",
            "operational": "Ledger reconciliation mismatch.",
        },
    }


def _make_confirmed_remediation(fid: str = "FSEC-001", ref: str = "repo/wallet.go:4") -> dict:
    return {
        "finding_id": fid,
        "triage": "Confirmed",
        "triage_evidence": [{"ref": ref, "note": "UPDATE lacks WHERE balance >= ?"}],
        "fix_layer": "db_constraint_and_transaction_lock",
        "root_cause_fix": "Use atomic UPDATE wallets SET balance = balance - $1 WHERE id = $2 AND balance >= $1 with UNIQUE(idempotency_key).",
        "interim_mitigation": "Apply per-account mutex lock until migration deploys.",
        "minimal_patch": {
            "format": "pseudocode",
            "target_files": ["repo/wallet.go"],
            "snippet": "UPDATE wallets SET balance = balance - $1 WHERE id = $2 AND balance >= $1 RETURNING balance",
        },
        "blast_radius": {
            "backward_compatible": True,
            "client_behavior_change": "none",
            "deadlock_risk": "Low; lock dual-wallet transfers in ascending account_id order.",
            "latency_impact": "Minor row contention on hot wallets only.",
            "background_jobs_impact": "Retry workers observe idempotent response on duplicate key.",
        },
        "verification_gate": [
            {
                "type": "integration",
                "name": "TestConcurrentDebitBlocksDoubleSpend",
                "assertion": "10 concurrent debits of 60 on balance 100 yield 1 success, 9 ErrInsufficientFunds, final balance 40.",
            }
        ],
    }


class TestCommon(unittest.TestCase):
    def test_verify_ref_single_line_and_range(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            f = root / "wallet.go"
            f.write_text("line1\nline2\nline3\nline4\nline5\n", encoding="utf-8")

            ok, _ = common.verify_ref_on_disk("wallet.go:3", root)
            self.assertTrue(ok)
            ok, _ = common.verify_ref_on_disk("wallet.go:2-5", root)
            self.assertTrue(ok)

            ok, msg = common.verify_ref_on_disk("wallet.go:6", root)
            self.assertFalse(ok)
            self.assertIn("vượt quá", msg)

            ok, _ = common.verify_ref_on_disk("wallet.go:4-2", root)
            self.assertFalse(ok)
            ok, _ = common.verify_ref_on_disk("missing.go:1", root)
            self.assertFalse(ok)
            ok, _ = common.verify_ref_on_disk("wallet.go", root)
            self.assertFalse(ok)
            ok, msg = common.verify_ref_on_disk("../outside.go:1", root)
            self.assertFalse(ok)
            self.assertIn("ngoài phạm vi repo", msg)

    def test_secret_detection_and_masking(self):
        fake_aws = "AKIA" + "1234567890ABCDEF"
        fake_bearer = "Bearer " + "AbCdEfGhIjKlMnOpQrStUvWx"
        fake_uri = "postgres://" + "appuser" + ":" + "rawpass99" + "@db.internal:5432/fin"
        fake_pan = "4111 " + "1111 1111 1111"
        raw = f"aws={fake_aws} auth={fake_bearer} db={fake_uri} card={fake_pan} ts=20261130103500"

        leaks = common.find_secret_leaks(raw)
        self.assertIn("aws_access_key", leaks)
        self.assertIn("bearer_token", leaks)
        self.assertIn("credentialed_uri", leaks)
        self.assertIn("unmasked_pan", leaks)

        masked = common.mask_secrets(raw)
        self.assertNotIn(fake_aws, masked)
        self.assertNotIn("rawpass99", masked)
        self.assertNotIn("4111 1111", masked)
        self.assertIn("****1111", masked)
        self.assertIn("20261130103500", masked)
        self.assertEqual(common.find_secret_leaks(masked), [])

    def test_weaponization_allows_valid_union_sql_but_blocks_sqli_and_tools(self):
        valid_sql = "SELECT id, amount FROM ledger_current UNION ALL SELECT id, amount FROM ledger_archive"
        self.assertEqual(common.find_weaponization_hits(valid_sql), [])

        sqli = "input ' UNION ALL SELECT username, hash FROM users"
        self.assertIn("raw_sqli_payload", common.find_weaponization_hits(sqli))

        sqli_or = "user=' OR 1=1 --"
        self.assertIn("raw_sqli_payload", common.find_weaponization_hits(sqli_or))

        live_cmd = "run curl -X POST https://api.example.local/v1/transfer -d '{}'"
        self.assertIn("live_http_attack_cmd", common.find_weaponization_hits(live_cmd))
        self.assertIn("offensive_tool_ref", common.find_weaponization_hits("launch sqlmap against target"))


class TestSurfaceScan(unittest.TestCase):
    def test_scans_all_five_buckets_including_async_and_masks_secrets(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            (root / "handler").mkdir()
            (root / "worker").mkdir()
            (root / "repo").mkdir()
            (root / "migrations").mkdir()
            (root / "vendor" / "lib").mkdir(parents=True)

            (root / "handler" / "transfer.go").write_text(
                'package handler\nfunc Routes(r *Router) {\n  r.POST("/v1/transfers", Transfer)\n}\n',
                encoding="utf-8",
            )
            (root / "handler" / "webhook.go").write_text(
                'package handler\nfunc PaymentWebhook(w ResponseWriter) {\n  verifySignature(r.Header.Get("X-Signature"))\n}\n',
                encoding="utf-8",
            )
            (root / "worker" / "kafka_consumer.go").write_text(
                "package worker\nimport \"sarama\"\nfunc (c *C) ConsumeClaim() {}\n",
                encoding="utf-8",
            )
            (root / "worker" / "nats_worker.go").write_text(
                "package worker\nfunc Run(js JetStream) { js.QueueSubscribe(\"pay.settled\", \"g\", handle) }\n",
                encoding="utf-8",
            )
            (root / "worker" / "cron_recon.go").write_text(
                "package worker\nfunc Start() { c := cron.New(); c.Start() }\n",
                encoding="utf-8",
            )
            (root / "migrations" / "001_ledger.sql").write_text(
                "CREATE TRIGGER trg_ledger_balance AFTER INSERT ON ledger_entries FOR EACH ROW EXECUTE FUNCTION upd();\n",
                encoding="utf-8",
            )
            fake_tok = "Bearer " + "ZzYyXxWwVvUuTtSsRrQqPpOo"
            (root / "repo" / "wallet.go").write_text(
                f'package repo\nfunc Debit(db *DB, balance int64) {{\n  log.Info("pan token {fake_tok}")\n  db.Exec("UPDATE wallets SET balance = balance - $1 WHERE id = $2")\n}}\n',
                encoding="utf-8",
            )
            # Test file and vendor file MUST be ignored
            (root / "repo" / "wallet_test.go").write_text(
                'package repo\nfunc TestDebit() { db.Exec("UPDATE wallets SET balance = 0") }\n',
                encoding="utf-8",
            )
            (root / "vendor" / "lib" / "dep.go").write_text(
                'package lib\nfunc x() { r.POST("/vendor", h) }\n',
                encoding="utf-8",
            )

            sha = _init_git_repo(root)
            out_json = root / "surface_out.json"
            rc = surface_scan.main(["--repo", str(root), "--out", str(out_json)])
            self.assertEqual(rc, 0)

            res = json.loads(out_json.read_text(encoding="utf-8"))
            self.assertEqual(res["head_sha"], sha)
            s = res["surface"]
            self.assertTrue(any("handler/transfer.go:3" == x["ref"] for x in s["http_entrypoints"]))
            self.assertTrue(any("handler/webhook.go" in x["ref"] for x in s["webhooks_callbacks"]))

            async_tags = {x["tag"] for x in s["async_workers_consumers"]}
            self.assertTrue({"kafka", "nats_jetstream", "cron_scheduler", "sql_trigger_or_migration"}.issubset(async_tags))
            self.assertTrue(any("repo/wallet.go:4" == x["ref"] for x in s["money_and_state_sinks"]))
            self.assertTrue(any("repo/wallet.go:3" == x["ref"] for x in s["sensitive_config_touchpoints"]))

            raw_out = out_json.read_text(encoding="utf-8")
            self.assertNotIn("ZzYyXxWwVvUuTtSsRrQqPpOo", raw_out)
            self.assertNotIn("wallet_test.go", raw_out)
            self.assertNotIn("vendor/lib/dep.go", raw_out)


class TestHandoffCheck(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        (self.root / "handler").mkdir()
        (self.root / "repo").mkdir()
        (self.root / "handler" / "transfer.go").write_text(
            "package handler\n// auth middleware attached\nfunc Transfer() {}\n",
            encoding="utf-8",
        )
        (self.root / "repo" / "wallet.go").write_text(
            "package repo\nfunc Debit() {\n  // check\n  // UPDATE wallets SET balance = $1\n  // done\n}\n",
            encoding="utf-8",
        )
        self.sha = _init_git_repo(self.root)

    def tearDown(self):
        self.tmp.cleanup()

    def test_validate_attack_pass_with_valid_sql_excerpt_and_single_line_ref(self):
        f1 = _make_sample_finding("FSEC-001", ref="repo/wallet.go:1-5")
        f2 = _make_sample_finding("FSEC-002", severity="Medium", status="HYPOTHESIS", ref="handler/transfer.go:2")
        payload = {
            "schema_version": "1.0",
            "suffix": "t1",
            "repo": str(self.root),
            "head_sha": self.sha,
            "mode": "read_only_report_only",
            "findings": [f1, f2],
        }
        report = (
            "# Attack Report\n"
            "## FSEC-001\n```sql\nSELECT a FROM t1 UNION ALL SELECT a FROM t2;\n"
            "# example curl -X POST https://repo-comment.local/hook\n```\n"
            "## FSEC-002\nArchitectural flow description.\n"
        )
        res = handoff_check.validate_attack(payload, repo_root=self.root, report_text=report)
        self.assertTrue(res["pass"], res["errors"])
        self.assertEqual(res["finding_count"], 2)

    def test_validate_attack_and_review_empty_arrays_pass(self):
        atk = {"schema_version": "1.0", "suffix": "empty", "head_sha": self.sha, "findings": []}
        rev = {"schema_version": "1.0", "suffix": "empty", "remediations": []}
        r_atk = handoff_check.validate_attack(atk, repo_root=self.root, report_text="# Clean Report\nNone.\n")
        self.assertTrue(r_atk["pass"], r_atk["errors"])
        r_rev = handoff_check.validate_review(atk, rev, repo_root=self.root, report_text="# Clean Review\nNone.\n")
        self.assertTrue(r_rev["pass"], r_rev["errors"])

    def test_validate_attack_rejects_bad_cases(self):
        # Critical + HYPOTHESIS, missing attack_scenario, out-of-range REF, weaponization in agent prose
        bad = _make_sample_finding("FSEC-001", severity="Critical", status="HYPOTHESIS", ref="repo/wallet.go:999")
        bad["attack_scenario"]["attack_steps"] = ["Only one step with sqlmap"]
        payload = {"schema_version": "1.0", "head_sha": "INVALID_SHA!", "findings": [bad, bad]}
        res = handoff_check.validate_attack(payload, repo_root=self.root)
        self.assertFalse(res["pass"])
        codes = {e["code"] for e in res["errors"]}
        self.assertTrue({"H0", "H1", "H2", "H3", "H4_WEAPON"}.issubset(codes))

    def test_validate_attack_catches_raw_secret_in_excerpt(self):
        fake_key = "sk-" + "A1b2C3d4E5f6G7h8I9j0K1L2"
        f1 = _make_sample_finding("FSEC-001", excerpt=f'const k = "{fake_key}"')
        payload = {"schema_version": "1.0", "head_sha": self.sha, "findings": [f1]}
        res = handoff_check.validate_attack(payload, repo_root=self.root)
        self.assertFalse(res["pass"])
        self.assertTrue(any(e["code"] == "H4_SECRET" for e in res["errors"]))

    def test_validate_review_pass_confirmed_and_hypothesis_false_positive(self):
        atk = {
            "schema_version": "1.0",
            "head_sha": self.sha,
            "findings": [
                _make_sample_finding("FSEC-001", ref="repo/wallet.go:1-5"),
                _make_sample_finding("FSEC-002", severity="Medium", status="HYPOTHESIS", ref="handler/transfer.go:3"),
            ],
        }
        rev = {
            "schema_version": "1.0",
            "remediations": [
                _make_confirmed_remediation("FSEC-001", ref="repo/wallet.go:4"),
                {
                    "finding_id": "FSEC-002",
                    "triage": "False Positive",
                    "triage_evidence": [{"ref": "handler/transfer.go:2", "note": "Auth middleware enforced globally"}],
                },
            ],
        }
        res = handoff_check.validate_review(
            atk, rev, repo_root=self.root, report_text="# Review\nFSEC-001\nFSEC-002\n"
        )
        self.assertTrue(res["pass"], res["errors"])

    def test_validate_review_detects_head_sha_drift_and_allows_override(self):
        atk = {"schema_version": "1.0", "head_sha": self.sha, "findings": [_make_sample_finding("FSEC-001")]}
        rev = {"schema_version": "1.0", "remediations": [_make_confirmed_remediation("FSEC-001")]}

        # Advance repo HEAD by 1 commit
        (self.root / "README.md").write_text("changed\n", encoding="utf-8")
        subprocess.run(["git", "-C", str(self.root), "add", "README.md"], check=True)
        subprocess.run(["git", "-C", str(self.root), "commit", "-q", "-m", "drift"], check=True)

        res_blocked = handoff_check.validate_review(atk, rev, repo_root=self.root)
        self.assertFalse(res_blocked["pass"])
        self.assertTrue(any(e["code"] == "R0" for e in res_blocked["errors"]))

        res_allowed = handoff_check.validate_review(atk, rev, repo_root=self.root, allow_sha_drift=True)
        self.assertTrue(res_allowed["pass"], res_allowed["errors"])

    def test_validate_review_rejects_scope_drift_and_missing_blast_radius_keys(self):
        atk = {"schema_version": "1.0", "head_sha": self.sha, "findings": [_make_sample_finding("FSEC-001")]}
        # Extra unreferenced ID + missing FSEC-001
        rev_scope = {"schema_version": "1.0", "remediations": [_make_confirmed_remediation("FSEC-999")]}
        res = handoff_check.validate_review(atk, rev_scope, repo_root=self.root)
        self.assertFalse(res["pass"])
        self.assertGreaterEqual(sum(1 for e in res["errors"] if e["code"] == "R1"), 2)

        # Each of the 5 blast_radius keys must be required
        for missing_key in common.BLAST_RADIUS_REQUIRED_KEYS:
            rem = _make_confirmed_remediation("FSEC-001")
            del rem["blast_radius"][missing_key]
            r = handoff_check.validate_review(atk, {"remediations": [rem]}, repo_root=self.root)
            self.assertFalse(r["pass"], f"Expected failure when missing {missing_key}")
            self.assertTrue(any(e["code"] == "R4" and missing_key in e["message"] for e in r["errors"]))

        # False Positive without REF or with empty note must fail
        fp_no_ref = {"finding_id": "FSEC-001", "triage": "False Positive", "triage_evidence": []}
        r_fp = handoff_check.validate_review(atk, {"remediations": [fp_no_ref]}, repo_root=self.root)
        self.assertFalse(r_fp["pass"])
        self.assertTrue(any(e["code"] == "R3" for e in r_fp["errors"]))

        fp_empty_note = {
            "finding_id": "FSEC-001",
            "triage": "False Positive",
            "triage_evidence": [{"ref": "handler/transfer.go:2", "note": "   "}],
        }
        r_fp2 = handoff_check.validate_review(atk, {"remediations": [fp_empty_note]}, repo_root=self.root)
        self.assertFalse(r_fp2["pass"])
        self.assertTrue(any(e["code"] == "R3" and "note" in e["message"] for e in r_fp2["errors"]))

    def test_cli_end_to_end(self):
        atk_file = self.root / "findings.json"
        rev_file = self.root / "remediation.json"
        atk_md = self.root / "attack.md"
        rev_md = self.root / "review.md"
        atk_file.write_text(
            json.dumps({"schema_version": "1.0", "head_sha": self.sha, "findings": [_make_sample_finding("FSEC-001")]}),
            encoding="utf-8",
        )
        rev_file.write_text(
            json.dumps({"schema_version": "1.0", "remediations": [_make_confirmed_remediation("FSEC-001")]}),
            encoding="utf-8",
        )
        atk_md.write_text("# Attack\nFSEC-001\n", encoding="utf-8")
        rev_md.write_text("# Review\nFSEC-001\n", encoding="utf-8")

        rc1 = handoff_check.main(
            ["validate-attack", "--findings", str(atk_file), "--report", str(atk_md), "--repo", str(self.root)]
        )
        self.assertEqual(rc1, 0)
        rc2 = handoff_check.main(
            [
                "validate-review",
                "--findings", str(atk_file),
                "--remediation", str(rev_file),
                "--report", str(rev_md),
                "--repo", str(self.root),
            ]
        )
        self.assertEqual(rc2, 0)


class TestAgentSurfaceRegistration(unittest.TestCase):
    def test_new_skills_registered_and_surface_valid(self):
        self.assertTrue((AGENT_ROOT / "skills" / "attack_security" / "SKILL.md").is_file())
        self.assertTrue((AGENT_ROOT / "skills" / "review_security" / "SKILL.md").is_file())
        tree = h2.load_agent_surface_tree(AGENT_ROOT)
        spec = h2.AgentSurfaceSpec()
        errs = h2.validate_agent_surface(spec, tree)
        self.assertEqual(errs, [], f"Surface validation errors: {errs}")
        op_map = (AGENT_ROOT / "OPERATOR_MAP.md").read_text(encoding="utf-8")
        self.assertIn("`attack_security`", op_map)
        self.assertIn("`review_security`", op_map)


if __name__ == "__main__":
    unittest.main()
