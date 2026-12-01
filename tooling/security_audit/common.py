"""common.py — shared constants, Rule #20 masking, scoped anti-weaponization, git head_sha, and disk REF verifier."""
from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

AGENT_ROOT = Path(__file__).resolve().parents[2]
MEMORY_ROOT = AGENT_ROOT / "memory"
FINTECH_PACK_MD = AGENT_ROOT / "rules" / "review" / "packs" / "fintech.md"

FINDING_ID_RE = re.compile(r"^FSEC-\d{3,}$")
REF_RE = re.compile(r"^(.+?):(\d+)(?:-(\d+))?$")
HEAD_SHA_RE = re.compile(r"^(?:[0-9a-f]{7,40}|NO_GIT)$", re.I)

VALID_SEVERITIES = ("Critical", "High", "Medium", "Low")
VALID_CATEGORIES = (
    "transaction_integrity",
    "authn_authz_boundary",
    "sensitive_data_secrets",
)
VALID_STATUSES = ("VERIFIED", "HYPOTHESIS")
VALID_TRIAGES = ("Confirmed", "False Positive")
VALID_PATCH_FORMATS = ("diff", "pseudocode")
VALID_VERIFY_TYPES = ("unit", "integration")

BLAST_RADIUS_REQUIRED_KEYS = (
    "backward_compatible",
    "client_behavior_change",
    "deadlock_risk",
    "latency_impact",
    "background_jobs_impact",
)

ATTACK_SCENARIO_REQUIRED_STR_KEYS = (
    "attacker_profile",
    "entry_point",
    "broken_control",
)

DEFAULT_MONEY_KEYWORDS = (
    "amount", "balance", "ledger", "payment", "payout", "refund", "fee",
    "charge", "settle", "settlement", "wallet", "txn", "transaction",
    "transfer", "debit", "credit", "currency", "fx", "rate", "invoice",
    "limit", "quota", "otp", "pan", "card", "cvv", "kyc",
)

SECRET_DETECT_PATTERNS: List[Tuple[re.Pattern[str], str]] = [
    (re.compile(r"AKIA[0-9A-Z]{16}"), "aws_access_key"),
    (re.compile(r"sk-[A-Za-z0-9]{20,}"), "api_secret_key"),
    (re.compile(r"ATATT[A-Za-z0-9_\-]{20,}"), "atlassian_token"),
    (re.compile(r"ghp_[A-Za-z0-9]{30,}"), "github_pat"),
    (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"), "private_key_block"),
    (
        re.compile(
            r"(?:mongodb|postgres|postgresql|mysql|redis|amqp)://[^*\s:/%]+:[^*\s@%]+@",
            re.I,
        ),
        "credentialed_uri",
    ),
    (re.compile(r"\bBearer\s+(?!\*{3})[A-Za-z0-9._\-]{20,}", re.I), "bearer_token"),
    (
        re.compile(
            r"\b(?:password|passwd|api_secret|hmac_secret|client_secret)\s*[:=]\s*['\"](?!\*+)[^\s*'\"]{6,}['\"]",
            re.I,
        ),
        "hardcoded_secret_assignment",
    ),
]

PAN_CANDIDATE_RE = re.compile(r"(?<![A-Za-z0-9])([3456](?:[ -]?\d){12,18})(?![A-Za-z0-9])")

# Scoped anti-weaponization patterns: ONLY evaluated on agent-generated text,
# NEVER on evidence[].excerpt / triage_evidence quoted verbatim from target repo.
# SQLi pattern requires quote/comment injection prefix so valid SQL UNION ALL SELECT is never flagged.
WEAPONIZATION_PATTERNS: List[Tuple[re.Pattern[str], str]] = [
    (
        re.compile(r"\b(?:sqlmap|hydra|metasploit|msfconsole|nikto|nuclei)\b", re.I),
        "offensive_tool_ref",
    ),
    (
        re.compile(
            r"(?:curl|wget)\s+[^\n]*-(?:X|d|--data)\s+[^\n]*(?:http|https)://",
            re.I,
        ),
        "live_http_attack_cmd",
    ),
    (
        re.compile(
            r"(?:'\s*(?:/\*.*?\*/\s*)?OR\s+['\"]?\d+['\"]?\s*=\s*['\"]?\d+"
            r"|'\s*(?:/\*.*?\*/\s*)?UNION\s+(?:ALL\s+)?SELECT"
            r"|'\s*;\s*DROP\s+TABLE)",
            re.I,
        ),
        "raw_sqli_payload",
    ),
    (
        re.compile(r"\b(?:exploit\.py|pwn\.py|attack_script\.sh)\b", re.I),
        "exploit_script_ref",
    ),
]

FENCED_CODE_BLOCK_RE = re.compile(r"```[\s\S]*?```", re.M)


def luhn_valid(digits: str) -> bool:
    """Return True if a 13-19 digit string passes the Luhn checksum (credit card PAN)."""
    if not (13 <= len(digits) <= 19) or not digits.isdigit():
        return False
    total = 0
    for idx, ch in enumerate(reversed(digits)):
        d = ord(ch) - 48
        if idx % 2 == 1:
            d *= 2
            if d > 9:
                d -= 9
        total += d
    return total % 10 == 0


def find_secret_leaks(text: str) -> List[str]:
    """Detect raw secret or unmasked PAN leaks in text (Rule #20)."""
    if not text:
        return []
    hits: List[str] = []
    for rx, label in SECRET_DETECT_PATTERNS:
        if rx.search(text):
            hits.append(label)
    for m in PAN_CANDIDATE_RE.finditer(text):
        digits = re.sub(r"[ -]", "", m.group(1))
        if luhn_valid(digits):
            hits.append("unmasked_pan")
            break
    return sorted(set(hits))


def find_weaponization_hits(text: str) -> List[str]:
    """Detect offensive tool/exploit/payload patterns in agent-authored text."""
    if not text:
        return []
    hits: List[str] = []
    for rx, label in WEAPONIZATION_PATTERNS:
        if rx.search(text):
            hits.append(label)
    return sorted(set(hits))


def mask_secrets(text: str) -> str:
    """Mask raw secrets, DB URIs, tokens, and Luhn-valid PANs (Rule #20)."""
    if not text:
        return text
    masked = re.sub(
        r"((?:mongodb|postgres|postgresql|mysql|redis|amqp)://)[^*\s:/%]+:[^*\s@%]+@",
        r"\1***:***@",
        text,
        flags=re.I,
    )
    masked = re.sub(r"AKIA[0-9A-Z]{16}", "[MASKED-AWS-KEY]", masked)
    masked = re.sub(r"sk-[A-Za-z0-9]{20,}", "[MASKED-API-KEY]", masked)
    masked = re.sub(r"ATATT[A-Za-z0-9_\-]{20,}", "[MASKED-TOKEN]", masked)
    masked = re.sub(r"ghp_[A-Za-z0-9]{30,}", "[MASKED-GH-TOKEN]", masked)
    masked = re.sub(
        r"-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)",
        "[MASKED-PRIVATE-KEY]",
        masked,
    )
    masked = re.sub(
        r"\b(Bearer)\s+(?!\*{3})[A-Za-z0-9._\-]{20,}",
        r"\1 ***",
        masked,
        flags=re.I,
    )
    masked = re.sub(
        r"(\b(?:password|passwd|api_secret|hmac_secret|client_secret)\s*[:=]\s*['\"])(?!\*+)[^\s*'\"]{6,}(['\"])",
        r"\1***\2",
        masked,
        flags=re.I,
    )

    def _mask_pan(match: re.Match[str]) -> str:
        raw = match.group(1)
        digits = re.sub(r"[ -]", "", raw)
        if luhn_valid(digits):
            return f"****{digits[-4:]}"
        return raw

    masked = PAN_CANDIDATE_RE.sub(_mask_pan, masked)
    return masked


def strip_markdown_fenced_blocks(md_text: str) -> str:
    """Remove fenced code blocks from Markdown so prose-only weaponization checks ignore quoted code."""
    if not md_text:
        return ""
    return FENCED_CODE_BLOCK_RE.sub("\n", md_text)


def resolve_git_head_sha(repo_root: Optional[Path]) -> str:
    """Return current git HEAD SHA for repo_root, or 'NO_GIT' if not inside a git worktree."""
    if repo_root is None or not repo_root.is_dir():
        return "NO_GIT"
    try:
        res = subprocess.run(
            ["git", "-C", str(repo_root), "rev-parse", "HEAD"],
            check=True,
            capture_output=True,
            text=True,
        )
        sha = res.stdout.strip()
        return sha if HEAD_SHA_RE.match(sha) else "NO_GIT"
    except (FileNotFoundError, subprocess.CalledProcessError, OSError):
        return "NO_GIT"


def verify_ref_on_disk(ref: str, repo_root: Optional[Path]) -> Tuple[bool, str]:
    """Verify '<path>:<line>' or '<path>:<start>-<end>' syntax and physical line bounds on disk."""
    m = REF_RE.match((ref or "").strip())
    if not m:
        return (
            False,
            f"REF sai định dạng '<path>:<line>' hoặc '<path>:<start>-<end>': {ref!r}",
        )
    raw_path = m.group(1).strip()
    start = int(m.group(2))
    end = int(m.group(3) or m.group(2))
    if start < 1 or end < start:
        return False, f"Khoảng dòng không hợp lệ ({start}-{end}) trong {ref!r}"
    if repo_root is None:
        return True, ""
    root_resolved = repo_root.resolve()
    p = (Path(raw_path) if Path(raw_path).is_absolute() else (root_resolved / raw_path)).resolve()
    try:
        p.relative_to(root_resolved)
    except ValueError:
        return False, f"REF trỏ ra ngoài phạm vi repo (path traversal / outside repo): {raw_path}"
    if not p.is_file():
        return False, f"File không tồn tại trên đĩa: {raw_path}"
    try:
        total = len(p.read_text(encoding="utf-8", errors="ignore").splitlines())
    except OSError as exc:
        return False, f"Không đọc được file {raw_path}: {exc}"
    if end > total:
        return (
            False,
            f"Dòng kết thúc {end} vượt quá tổng số dòng ({total}) của {raw_path}",
        )
    return True, ""


def load_json_file(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def load_security_manifest(manifest_path: Optional[Path]) -> Dict[str, Any]:
    """Load optional 'security' (and fallback 'review') keys from <repo>/.agent-project.json (ADR-07)."""
    if manifest_path is None or not manifest_path.is_file():
        return {}
    data = load_json_file(manifest_path)
    if not isinstance(data, dict):
        return {}
    sec_cfg = data.get("security") if isinstance(data.get("security"), dict) else {}
    rev_cfg = data.get("review") if isinstance(data.get("review"), dict) else {}
    merged = dict(rev_cfg)
    merged.update(sec_cfg)
    return merged


def load_fintech_keywords(manifest_path: Optional[Path] = None) -> List[str]:
    """Load money-path keywords from rules/review/packs/fintech.md + optional manifest overrides."""
    kws: List[str] = []
    if FINTECH_PACK_MD.is_file():
        text = FINTECH_PACK_MD.read_text(encoding="utf-8", errors="ignore")
        m = re.search(r"Money-path keywords.*?```\s*(.*?)```", text, re.S | re.I)
        if m:
            kws.extend(
                k.strip().lower()
                for k in m.group(1).replace("\n", ",").split(",")
                if k.strip()
            )
    if not kws:
        kws = list(DEFAULT_MONEY_KEYWORDS)
    cfg = load_security_manifest(manifest_path)
    extra = cfg.get("money_path_keywords")
    if isinstance(extra, list):
        for item in extra:
            if isinstance(item, str) and item.strip():
                kws.append(item.strip().lower())
    return sorted(set(kws))


def is_under_memory_root(path: Path) -> bool:
    try:
        path.resolve().relative_to(MEMORY_ROOT.resolve())
        return True
    except ValueError:
        return False


def safe_write_json(out_path: Path, payload: Any) -> None:
    """Write JSON refusing to overwrite existing files under agent/memory/ (Rule #17)."""
    if out_path.exists() and is_under_memory_root(out_path):
        raise FileExistsError(
            f"Rule #17: Từ chối ghi đè file đã tồn tại trong memory/: {out_path}"
        )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
