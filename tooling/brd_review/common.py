"""common.py — helper dùng chung cho skill `brd-jira-review` (0 LLM token, stdlib)."""
import json
import os
import re
from datetime import datetime

AGENT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DEFAULT_RULES = os.path.join(AGENT_ROOT, "rules", "brd", "lint_rules.json")

KEY_RE = re.compile(r"\b([A-Z][A-Z0-9]{1,9}-\d+)\b")

_MASKS = [
    (re.compile(r"[\w.+-]+@[\w-]+(\.[\w-]+)+"), "[MASKED-EMAIL]"),
    (re.compile(r"(?i)\b(api[_-]?token|access[_-]?token|token|password|passwd|secret|bearer)\b\s*[:=]?\s*[A-Za-z0-9._\-/+=]{8,}"), r"\1=[MASKED-SECRET]"),
    (re.compile(r"\b(?:\d[ -]?){13,19}\b"), "[MASKED-PAN]"),
]


def mask(text):
    """Rule #20: che email / secret / số giống PAN trước khi ghi ra đĩa."""
    if not text:
        return text
    for rx, rep in _MASKS:
        text = rx.sub(rep, text)
    return text


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def load_brd_cfg(manifest):
    """Khoá `brd` trong <project>/.agent-project.json (optional, ADR-07)."""
    if not manifest or not os.path.isfile(manifest):
        return {}
    try:
        return load_json(manifest).get("brd", {}) or {}
    except (OSError, ValueError):
        return {}


def load_rules(path=None, manifest=None):
    rules = load_json(path or DEFAULT_RULES)
    cfg = load_brd_cfg(manifest)
    if cfg.get("extra_vague_terms"):
        rules["vague_terms"] = list(rules["vague_terms"]) + list(cfg["extra_vague_terms"])
    for k in ("min_description_chars", "duplicate_jaccard"):
        if k in cfg:
            rules[k] = cfg[k]
    return rules


def parse_ts(s):
    if not s:
        return None
    s = re.sub(r"([+-]\d{2})(\d{2})$", r"\1\2", s)
    for fmt in ("%Y-%m-%dT%H:%M:%S.%f%z", "%Y-%m-%dT%H:%M:%S%z", "%Y-%m-%dT%H:%M:%S.%f", "%Y-%m-%dT%H:%M:%S"):
        try:
            dt = datetime.strptime(s, fmt)
            return dt if dt.tzinfo is None else dt.astimezone().replace(tzinfo=None)
        except ValueError:
            continue
    return None


def adf_to_text(node):
    """Atlassian Document Format -> text kiểu markdown nhẹ (heading = '## ...')."""
    if node is None:
        return ""
    if isinstance(node, str):
        return node
    return re.sub(r"\n{3,}", "\n\n", _adf(node)).strip()


def _adf(n):
    if isinstance(n, list):
        return "".join(_adf(c) for c in n)
    if not isinstance(n, dict):
        return ""
    t = n.get("type")
    content = n.get("content", [])
    attrs = n.get("attrs", {}) or {}
    if t == "text":
        return n.get("text", "")
    if t == "hardBreak":
        return "\n"
    if t == "mention":
        return attrs.get("text", "@user")
    if t in ("inlineCard", "blockCard"):
        return attrs.get("url", "")
    if t == "emoji":
        return attrs.get("text", attrs.get("shortName", ""))
    if t == "heading":
        return "\n" + "#" * int(attrs.get("level", 2)) + " " + _adf(content) + "\n"
    if t == "bulletList":
        return "\n" + "".join("- " + _adf(i.get("content", [])).strip() + "\n" for i in content)
    if t == "orderedList":
        return "\n" + "".join(f"{k}. " + _adf(i.get("content", [])).strip() + "\n" for k, i in enumerate(content, 1))
    if t == "taskList":
        rows = []
        for i in content:
            done = (i.get("attrs", {}) or {}).get("state") == "DONE"
            rows.append(("- [x] " if done else "- [ ] ") + _adf(i.get("content", [])).strip() + "\n")
        return "\n" + "".join(rows)
    if t == "tableRow":
        cells = [_adf(c.get("content", [])).strip().replace("\n", " ") for c in content]
        return "| " + " | ".join(cells) + " |\n"
    if t == "codeBlock":
        return "\n```\n" + _adf(content) + "\n```\n"
    body = _adf(content)
    return body + "\n" if t in ("paragraph", "blockquote", "panel", "rule") else body


def extract_ac(description, ac_headings):
    """Tách khối AC khỏi description. Bắt đầu ở dòng heading/nhãn AC, kết thúc ở heading kế tiếp."""
    if not description:
        return ""
    names = "|".join(re.escape(h) for h in sorted(ac_headings, key=len, reverse=True))
    start = re.compile(r"^\s*(?:#{1,6}\s*|h[1-6]\.\s*)?\*{0,2}(?:%s)\*{0,2}\s*:?\s*\*{0,2}(.*)$" % names, re.I)
    any_head = re.compile(r"^\s*(?:#{1,6}\s+\S|h[1-6]\.\s+\S)")
    lines = description.splitlines()
    for i, ln in enumerate(lines):
        m = start.match(ln)
        if not m:
            continue
        rest = m.group(1).strip()
        is_label = any_head.match(ln) or ":" in ln or not rest
        if not is_label:
            continue
        block = [rest] if rest else []
        for nxt in lines[i + 1:]:
            if any_head.match(nxt):
                break
            block.append(nxt)
        return "\n".join(block).strip()
    return ""


def tokens(text):
    return set(re.findall(r"[a-zA-ZÀ-ỹ0-9]{3,}", (text or "").lower()))


def jaccard(a, b):
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)
