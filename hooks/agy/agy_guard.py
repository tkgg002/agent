#!/usr/bin/env python3
"""Antigravity Lifecycle Hook Dispatcher (H1-H7).

Usage:
  python3 agy_guard.py pre-invocation|pre-write|pre-command|pre-subagent|post-invocation|stop

Hooks implemented:
  H1 boot          (PreInvocation)  : Injects S0 Boot checklist + VegaML/Laya status + matched Lesson Tripwires.
  H2 memory_guard  (PreToolUse)     : Denies Overwrite on existing memory files; denies removing
                                      TargetContent on append-only files; enforces Global Lesson Hygiene on lessons.md.
  H3 secret_guard  (PreToolUse)     : Denies unmasked secrets/URIs in memory files; force_ask in source files.
  H4 change_gate   (PreToolUse)     : Enforces Lesson Tripwires (H4t on both docs & source code), H4c Claim-Evidence,
                                      H4a S1-before-S3, and H4b Anti-Mock-Pollution + DG0/DG1 + User APPROVE.
  H5 command_guard (PreToolUse)     : Denies git push (Rule #15), git reset --hard / clean -f (Rule #19),
                                      rm -rf memory/.git (Rule #17); force_ask on direct DB write CLI (Rule #12).
  H6 fast_feedback (PostInvocation) : Runs component checks from nearest .agent-project.json after source edits
                                      AND auto-injects Mandatory Final Adversarial Audit & Anti-Smoke-Speculation protocol.
  H7 done_gate     (Stop)           : Blocks premature completion if lessons index sync, DG0/DG1/DG2/DG3, 05_progress,
                                      06_validation, audit_report_<suffix>.md (6 sections), component runtime_check, or
                                      verify_governance.py are missing/failing (max 3 blocks per turn).
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from fnmatch import fnmatch
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

AGENT = Path(os.environ.get("AGY_AGENT_ROOT", str(Path(__file__).resolve().parents[2])))
MEM = AGENT / "memory"
WS_ROOT = MEM / "workspaces"
FALLBACK_WS_ROOT = AGENT / ".agents" / "state" / "workspaces"
STATE = Path(os.environ.get("AGY_STATE_DIR", "/tmp/agy"))
SCRATCH_ROOTS = tuple(
    Path(p).expanduser()
    for p in os.environ.get("AGY_SCRATCH_ROOTS", str(Path.home() / ".gemini" / "antigravity" / "brain")).split(os.pathsep)
    if p
)
LAYA_START = os.environ.get(
    "AGY_LAYA_START",
    f"{Path.home()}/.venv/bin/python3 {Path.home()}/.agent/skills/laya_router/api.py",
)
VEGA_HEALTH_URL = os.environ.get("AGY_VEGA_HEALTH_URL", "http://127.0.0.1:8222/health")

if __package__:
    from .guard_lib import claim_linter as _cl, clean_room as _cr, constants as _const, transcript as _tr, tripwires as _tw
else:
    _THIS_DIR = str(Path(__file__).resolve().parent)
    if _THIS_DIR not in sys.path:
        sys.path.insert(0, _THIS_DIR)
    from guard_lib import claim_linter as _cl, clean_room as _cr, constants as _const, transcript as _tr, tripwires as _tw

# Backward-compatible constant re-exports
SRC_EXT, APPEND_ONLY, SECRET, APPROVE = _const.SRC_EXT, _const.APPEND_ONLY, _const.SECRET, _const.APPROVE
PROD_MOCK_POLLUTION, FAKE_REAL_TEST_RE = _const.PROD_MOCK_POLLUTION, _const.FAKE_REAL_TEST_RE
LESSON_H3_RE, LESSON_PAREN_EN_RE = _const.LESSON_H3_RE, _const.LESSON_PAREN_EN_RE
LESSON_REQUIRED_BULLETS, LESSON_LOCAL_PATH_RE, LESSON_MAX_LINES = (
    _const.LESSON_REQUIRED_BULLETS, _const.LESSON_LOCAL_PATH_RE, _const.LESSON_MAX_LINES
)
READ_ARG_KEYS, WRITE_TOOLS, FULL_WRITE_TOOLS = _const.READ_ARG_KEYS, _const.WRITE_TOOLS, _const.FULL_WRITE_TOOLS
MAX_SOLUTION_LINES, MANIFEST = _const.MAX_SOLUTION_LINES, _const.MANIFEST
TRIPWIRE_LIMIT, TRIPWIRE_GUARDED_DOCS = _const.TRIPWIRE_LIMIT, _const.TRIPWIRE_GUARDED_DOCS
TRIPWIRE_EVIDENCE_TOOLS, TRIPWIRE_TOKEN_BOUNDARY = _const.TRIPWIRE_EVIDENCE_TOOLS, _const.TRIPWIRE_TOKEN_BOUNDARY
DENY_CMD, ASK_CMD, BOOT_MSG, CLOSE_HINT = _const.DENY_CMD, _const.ASK_CMD, _const.BOOT_MSG, _const.CLOSE_HINT
VERBATIM_USER_AUDIT_PROMPT, FINAL_AUDIT_MSG, ESCALATION_MENTOR_MSG = (
    _const.VERBATIM_USER_AUDIT_PROMPT, _const.FINAL_AUDIT_MSG, _const.ESCALATION_MENTOR_MSG
)
AUDIT_REQUIRED_PATTERNS, WS_WRITE_CMD, WS_NAME_RE = _const.AUDIT_REQUIRED_PATTERNS, _const.WS_WRITE_CMD, _const.WS_NAME_RE
_DEMO_FENCE_RE, _BEFORE_LABEL_RE, _AFTER_LABEL_RE, _LANG_EXT_MAP = (
    _const._DEMO_FENCE_RE, _const._BEFORE_LABEL_RE, _const._AFTER_LABEL_RE, _const._LANG_EXT_MAP
)
CLAIM_RE, EV_RE, RATIO_RE, RUNTIME_CLAIM_RE = _const.CLAIM_RE, _const.EV_RE, _const.RATIO_RE, _const.RUNTIME_CLAIM_RE
FAIL_WORD_RE, CLAIM_EXEMPT_HEAD_RE, CLAIM_DOCS = _const.FAIL_WORD_RE, _const.CLAIM_EXEMPT_HEAD_RE, _const.CLAIM_DOCS
HEREDOC_RE, EXEC_SINK, EXEC_RUN = _const.HEREDOC_RE, _const.EXEC_SINK, _const.EXEC_RUN
CLEAN_ROOM_MODE_RE, CLEAN_ROOM_FORBIDDEN_RE, CLEAN_ROOM_SPEC_RE, CLEAN_ROOM_START = (
    _cr.CLEAN_ROOM_MODE_RE, _cr.CLEAN_ROOM_FORBIDDEN_RE, _cr.CLEAN_ROOM_SPEC_RE, _cr.CLEAN_ROOM_START
)
SPEC_RULE_RE, SPEC_REF_RE, SPEC_REJECT_RE = _cr.SPEC_RULE_RE, _cr.SPEC_REF_RE, _cr.SPEC_REJECT_RE

# Backward-compatible pure helper re-exports
_unquote, steps, calls, last_user_idx, tgt = _tr._unquote, _tr.steps, _tr.calls, _tr.last_user_idx, _tr.tgt
_parse_chunks, _chunk_texts, old_arg, new_arg, _apply_edit_preview = (
    _tr._parse_chunks, _tr._chunk_texts, _tr.old_arg, _tr.new_arg, _tr._apply_edit_preview
)
is_test_file, touched, _tool_results, _cmd_succeeded_since = (
    _tr.is_test_file, _tr.touched, _tr._tool_results, _tr._cmd_succeeded_since
)
wrote_workspace, lessons_edits_since, latest_solution_suffix = (
    _tr.wrote_workspace, _tr.lessons_edits_since, _tr.latest_solution_suffix
)
manifest_for, component_for, strip_file_heredocs = _tr.manifest_for, _tr.component_for, _tr.strip_file_heredocs
has_python_prod_mock_ast, expand_indirect_script_body = _tr.has_python_prod_mock_ast, _tr.expand_indirect_script_body
contaminated_clean_room_reads, leaked_subagent_prompts = _cr.contaminated_clean_room_reads, _cr.leaked_subagent_prompts
user_approved, approval_scan_start, spec_rule_issues = _cr.user_approved, _cr.approval_scan_start, _cr.spec_rule_issues
_infer_tripwire_exts, match_tripwires, _tripwire_matches_file = (
    _tw._infer_tripwire_exts, _tw.match_tripwires, _tw._tripwire_matches_file
)
_is_before_only_context, _extract_demo_snippets, demo_tripwire_violations = (
    _tw._is_before_only_context, _tw._extract_demo_snippets, _tw.demo_tripwire_violations
)
_claim_lines, _cmd_matches_tokens = _cl._claim_lines, _cl._cmd_matches_tokens


# --- Dynamic-global & CORE_INVARIANT_SYMBOLS facade wrappers ---
# Preserve module-level monkeypatch points (MEM, WS_ROOT, SCRATCH_ROOTS, AGENT)
# and declare all 5 Harness^2 CORE_INVARIANT_SYMBOLS directly in agy_guard.py.


def is_mem_path(path_str: str, mem_root: Optional[Path] = None) -> bool:
    return _tr.is_mem_path(path_str, mem_root or MEM)


def is_scratch_path(path_str: str) -> bool:
    return _tr.is_scratch_path(path_str, SCRATCH_ROOTS)


def is_src(path_str: str, mem_root: Optional[Path] = None) -> bool:
    return _tr.is_src(path_str, mem_root or MEM, SCRATCH_ROOTS)


def src_edits(st: List[Dict[str, Any]], mem_root: Optional[Path] = None) -> List[Tuple[int, str]]:
    return _tr.src_edits(st, mem_root or MEM, SCRATCH_ROOTS)


def validate_lesson_append_hygiene(args: Dict[str, Any]) -> List[str]:
    """H2b: kiểm tra mục bài học mới chèn vào lessons.md không phá cấu trúc/trộn dự án cục bộ."""
    return _tr.validate_lesson_append_hygiene(args)


def project_reads_since(st: List[Dict[str, Any]], after: int, mem_root: Optional[Path] = None) -> List[str]:
    return _tr.project_reads_since(st, after, AGENT, mem_root or MEM)


def active_ws(st: List[Dict[str, Any]], ws_root: Optional[Path] = None) -> Optional[str]:
    return _tr.active_ws(st, ws_root or WS_ROOT, FALLBACK_WS_ROOT)


def laya_gate_status(ws: Optional[str], stage: str, ws_root: Optional[Path] = None) -> Optional[str]:
    return _cr.laya_gate_status(ws, stage, ws_root or WS_ROOT, FALLBACK_WS_ROOT)


def clean_room_config(ws: Optional[str], ws_root: Optional[Path] = None, suffix: Optional[str] = None) -> Tuple[bool, List[str]]:
    return _cr.clean_room_config(ws, ws_root or WS_ROOT, suffix)


def mutation_gate_status(ws: Optional[str], ws_root: Optional[Path] = None, suffix: Optional[str] = None) -> Optional[str]:
    return _cr.mutation_gate_status(ws, ws_root or WS_ROOT, suffix)


def _latest_audit_report(ws: Optional[str], ws_root: Optional[Path] = None, suffix: Optional[str] = None) -> Optional[Path]:
    return _cr._latest_audit_report(ws, ws_root or WS_ROOT, suffix)


def audit_report_issues(ws: Optional[str], ws_root: Optional[Path] = None, suffix: Optional[str] = None) -> List[str]:
    return _cr.audit_report_issues(ws, ws_root or WS_ROOT, suffix)


def load_tripwires(mem_root: Optional[Path] = None) -> List[Dict[str, Any]]:
    return _tw.load_tripwires(mem_root or MEM)


def code_tripwire_violations(
    file_path: str,
    new_code_body: str,
    trips: List[Dict[str, Any]],
    full_code_body: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """H4t-Code: kiểm tra nội dung code mới thêm có khớp Trigger của bài học nhưng thiếu Require."""
    return _tw.code_tripwire_violations(file_path, new_code_body, trips, full_code_body=full_code_body)


def tripwire_violations(
    st: List[Dict[str, Any]],
    trips: List[Dict[str, Any]],
    exclude_ws: Optional[str] = None,
    target_path: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """G-08: bài học khớp prompt/file đọc/lệnh/target_path nhưng transcript chưa có bằng chứng Require."""
    return _tw.tripwire_violations(st, trips, exclude_ws=exclude_ws, target_path=target_path)


def _ev_helpers() -> Any:
    return _cl._ev_helpers(AGENT)


def _fp_for(cwd: str, cache: Dict[str, str]) -> str:
    return _cl._fp_for(cwd, cache, AGENT)


def _fresh_passing_evidence(ws_dir: Path, st: List[Dict[str, Any]], comp_dir: Path) -> List[Dict[str, Any]]:
    return _cl._fresh_passing_evidence(ws_dir, st, comp_dir, AGENT)


def claim_issues(text: str, ws_dir: Path, st: List[Dict[str, Any]], fingerprint: Optional[str] = None) -> List[str]:
    return _cl.claim_issues(text, ws_dir, st, fingerprint, AGENT)


# --- Lifecycle Hook Handlers (H1-H7) ---


def _probe_decision_engines(
    vega_health_url: Optional[str] = None,
    laya_port: int = 8200,
) -> str:
    """H1: Kiểm tra primary VegaML (:8222/health) và fallback Laya (:8200)."""
    url = vega_health_url if vega_health_url is not None else VEGA_HEALTH_URL
    vega_up = False
    if url:
        try:
            import urllib.request

            with urllib.request.urlopen(url, timeout=1.5) as resp:
                if resp.status == 200:
                    raw = resp.read().decode("utf-8", errors="ignore").strip()
                    data = json.loads(raw) if raw else {}
                    vega_up = not isinstance(data, dict) or data.get("status") in (None, "ok")
        except Exception:
            vega_up = False
    try:
        laya_up = (
            subprocess.run(
                ["lsof", "-nP", f"-iTCP:{laya_port}", "-sTCP:LISTEN"],
                capture_output=True,
                timeout=3,
            ).returncode
            == 0
        )
    except OSError:
        laya_up = False
    if vega_up:
        return f"VegaML: UP | Laya: {'UP' if laya_up else 'DOWN'}"
    if laya_up:
        return "VegaML: DOWN | Laya: UP (fallback)"
    return f"DOWN — VegaML (:8222) & Laya (:{laya_port}) offline; fallback: {LAYA_START}"


def handle_pre_invocation(
    payload: Dict[str, Any], state_dir: Optional[Path] = None, mem_root: Optional[Path] = None
) -> Dict[str, Any]:
    sdir = state_dir or STATE
    conv_id = payload.get("conversationId", "default")
    st = steps(payload)
    u_idx = last_user_idx(st)
    flag = sdir / f"{conv_id}.boot"
    if flag.exists():
        try:
            prev = flag.read_text(encoding="utf-8").strip()
        except OSError:
            prev = ""
        if prev == str(u_idx) or (prev == "" and u_idx < 0):
            return {}
    sdir.mkdir(parents=True, exist_ok=True)
    flag.write_text(str(u_idx), encoding="utf-8")
    laya = _probe_decision_engines()
    msg = BOOT_MSG.format(laya=laya)
    try:
        if str(AGENT) not in sys.path:
            sys.path.insert(0, str(AGENT))
        from tooling.orchestrator.harness2_engine import (
            AgentSurfaceSpec,
            DEFAULT_LIBRARY_ROOT,
            load_agent_surface_tree,
            validate_agent_surface,
        )

        surf_errs = validate_agent_surface(AgentSurfaceSpec(), load_agent_surface_tree(AGENT))
        lib_dir = (mem_root or MEM) / "global" / "harness_library" if mem_root else DEFAULT_LIBRARY_ROOT
        dom_indexes = sorted(p.parent.name for p in lib_dir.glob("*/INDEX.md")) if lib_dir.is_dir() else []
        h2_status = "VALIDATED" if not surf_errs else f"ERRORS({len(surf_errs)})"
        msg += f"\n[Harness² S0] Surface: {h2_status} | Domain Library: {dom_indexes or ['empty']}"
    except Exception:
        pass
    prompt = str(st[u_idx].get("content", "")) if u_idx >= 0 else ""
    hits = match_tripwires(prompt, load_tripwires(mem_root))
    if hits:
        msg += "\n\n🧷 LESSON TRIPWIRES khớp yêu cầu này — BẮT BUỘC làm TRƯỚC khi hành động:\n" + "\n".join(
            f"- [{t['id']}] {t['check']}" for t in hits
        )
    return {"injectSteps": [{"ephemeralMessage": msg}]}


def handle_pre_write(
    payload: Dict[str, Any],
    mem_root: Optional[Path] = None,
    ws_root: Optional[Path] = None,
) -> Dict[str, Any]:
    tool_call = payload.get("toolCall") or {}
    tool_name = str(tool_call.get("name") or payload.get("tool_name") or payload.get("name") or "")
    raw_args = tool_call.get("args") or payload.get("tool_input") or payload.get("args") or {}
    args = {k: _unquote(v) for k, v in raw_args.items()}
    f = tgt(args)
    old_s = old_arg(raw_args)
    body = new_arg(raw_args)
    is_overwrite_flag = raw_args.get("Overwrite") in (True, "true", "True", "1", 1)

    # H2: Memory File Protection & Global Lesson Hygiene (Rule #4, #5, #17)
    if is_mem_path(f, mem_root):
        try:
            exists = Path(f).exists()
        except PermissionError:
            exists = True
        is_partial_edit = tool_name in (WRITE_TOOLS - FULL_WRITE_TOOLS)
        if exists and (tool_name in FULL_WRITE_TOOLS or is_overwrite_flag or (is_partial_edit and not old_s)):
            return {
                "decision": "deny",
                "reason": (
                    f"Rule 17 (append-only guard): CẤM Overwrite hoặc bỏ trống TargetContent/Target trên memory file {f}. "
                    "Chỉ sửa/append bằng replace_file_content hoặc edit_file."
                ),
            }
        if APPEND_ONLY.search(f) and exists and (not old_s or old_s not in body):
            return {
                "decision": "deny",
                "reason": f"Rule 4/17: {Path(f).name} là file append-only — bắt buộc truyền và giữ nguyên TargetContent/Target.",
            }
        if f.replace("\\", "/").endswith("/memory/global/lessons.md"):
            hygiene_errs = validate_lesson_append_hygiene(raw_args)
            if hygiene_errs:
                return {
                    "decision": "deny",
                    "reason": (
                        "Rule 5 (Global Lesson Hygiene Guard — Chống phá cấu trúc lessons.md):\n- "
                        + "\n- ".join(hygiene_errs)
                    ),
                }

    # H3: Secret & PII Guard (Rule #20)
    m = SECRET.search(body)
    if m:
        return {
            "decision": "deny" if is_mem_path(f, mem_root) else "force_ask",
            "reason": f"Rule 20: phát hiện chuỗi giống secret ({m.group(0)[:10]}***). Mask trước khi ghi.",
        }

    # H4t: Lesson Tripwire Gate (G-08) — kiểm tra tiền điều kiện trên tài liệu kết luận
    tw_match = TRIPWIRE_GUARDED_DOCS.search(f.replace("\\", "/"))
    if tw_match and is_mem_path(f, mem_root):
        tgt_ws = re.search(r"/workspaces/([^/]+)/", f.replace("\\", "/"))
        viol = tripwire_violations(
            steps(payload),
            load_tripwires(mem_root),
            exclude_ws=tgt_ws.group(1) if tgt_ws else None,
            target_path=f,
        )
        if viol:
            return {
                "decision": "deny",
                "reason": "Lesson Tripwire (G-08): chưa làm tiền điều kiện bắt buộc trước khi ghi kết luận:\n"
                + "\n".join(f"- [{t['id']}] {t['check']}" for t in viol),
            }

    # H4c: Claim ↔ Evidence Linter (anti_fake_evidence) — chỉ lint dòng MỚI ghi.
    claim_doc = re.search(r"/workspaces/([^/]+)/", f.replace("\\", "/")) if CLAIM_DOCS.search(f.replace("\\", "/")) else None
    if claim_doc and is_mem_path(f, mem_root):
        old_lines = set(old_s.splitlines())
        new_text = body if not old_s else "\n".join(ln for ln in body.splitlines() if ln not in old_lines)
        st_c = steps(payload)
        c_issues = claim_issues(new_text, (ws_root or WS_ROOT) / claim_doc.group(1), st_c, None)
        if c_issues:
            return {
                "decision": "deny",
                "reason": "Anti-Fake-Evidence (H4c): khẳng định kết quả phải trích biên lai thật từ "
                "`tooling/evidence_run.py` (EV-…):\n- " + "\n- ".join(c_issues[:8]),
            }

    # H4a: S1 Intake Gate, Line-Cap (800) & H4t-Demo before S3 Solution (Rule #4, #9, #16)
    sol_match = re.search(r"/workspaces/([^/]+)/09_tasks_solution_([^/]+)\.md$", f)
    if sol_match and is_mem_path(f, mem_root):
        ws_name, suffix = sol_match.group(1), sol_match.group(2)
        ws_dir = (ws_root or WS_ROOT) / ws_name
        cur_txt = ""
        try:
            sol_path = Path(f)
            if sol_path.is_file():
                cur_txt = sol_path.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            cur_txt = ""
        merged_sol = _apply_edit_preview(cur_txt, raw_args, old_s, body) if cur_txt else body
        if len(merged_sol.splitlines()) > MAX_SOLUTION_LINES:
            return {
                "decision": "deny",
                "reason": (
                    f"Lesson L004 (Anti-Solution-File Bloat): {Path(f).name} đạt {len(merged_sol.splitlines())} dòng "
                    f"(vượt trần {MAX_SOLUTION_LINES} dòng). Bắt buộc tách sang suffix mới (01/08/09_<new_suffix>.md)!"
                ),
            }
        demo_tw_viol = demo_tripwire_violations(cur_txt, merged_sol, load_tripwires(mem_root))
        if demo_tw_viol:
            return {
                "decision": "deny",
                "reason": (
                    "Demo Tripwire Gate (H4t-Demo): Code Demo trong 09_tasks_solution vi phạm bài học trong lessons.md:\n"
                    + "\n".join(f"- [{t['id']}] {t['check']}" for t in demo_tw_viol)
                ),
            }
        st = steps(payload)
        u_idx = last_user_idx(st)
        try:
            other_sols = [
                p for p in ws_dir.glob("09_tasks_solution_*.md") if p.name != f"09_tasks_solution_{suffix}.md"
            ] if ws_dir.exists() else []
            any_req = bool(list(ws_dir.glob("01_requirements*.md")) or list(ws_dir.glob("01_plan*.md"))) if ws_dir.exists() else False
            any_tsk = bool(list(ws_dir.glob("08_tasks*.md"))) if ws_dir.exists() else False
            exact_req = ((ws_dir / f"01_requirements_{suffix}.md").is_file() or (ws_dir / f"01_plan_{suffix}.md").is_file()) if ws_dir.exists() else False
            exact_tsk = (ws_dir / f"08_tasks_{suffix}.md").is_file() if ws_dir.exists() else False
        except OSError:
            other_sols, any_req, any_tsk, exact_req, exact_tsk = [], True, True, True, True

        req_ok = exact_req or touched(st, r"01_(requirements|plan)", u_idx) or (not other_sols and any_req)
        tsk_ok = exact_tsk or touched(st, r"08_tasks", u_idx) or (not other_sols and any_tsk)
        prg_ok = touched(st, r"05_progress", u_idx)

        missing_s1: List[str] = []
        if not req_ok:
            missing_s1.append(f"01_requirements_{suffix}.md")
        if not tsk_ok:
            missing_s1.append(f"08_tasks_{suffix}.md")
        if not prg_ok:
            missing_s1.append("append START vào 05_progress_*.md trong lượt này")
        if missing_s1:
            return {
                "decision": "deny",
                "reason": (
                    f"Rule 9 (S1 Intake trước S3 Solution): CẤM tạo 09_tasks_solution_{suffix}.md "
                    f"khi chưa hoàn thành S1: {', '.join(missing_s1)}."
                ),
            }
        is_cr, _ = clean_room_config(ws_name, ws_root, suffix)
        if is_cr:
            if not CLEAN_ROOM_SPEC_RE.search(merged_sol):
                return {
                    "decision": "deny",
                    "reason": (
                        f"Rule 9/13 (Clean-Room Mode): 01_requirements_{suffix}.md khai báo mode: clean-room, "
                        f"bắt buộc 09_tasks_solution_{suffix}.md phải có mục 'Clean-Room Approved Spec'."
                    ),
                }
            rule_issues = spec_rule_issues(merged_sol)
            if rule_issues:
                return {
                    "decision": "deny",
                    "reason": "Rule 13 (Clean-Room Spec, G-03): " + "; ".join(rule_issues),
                }

    # H4b: Source Change Gate, Code-Level Tripwires & Anti-Mock-Pollution (Rule #4, #10, #12, #13, #14, #16)
    if is_src(f, mem_root):
        old_src_lines = set(old_s.splitlines())
        added_src_body = body if not old_s else "\n".join(ln for ln in body.splitlines() if ln not in old_src_lines)
        cur_src = ""
        try:
            src_path = Path(f)
            if src_path.is_file():
                cur_src = src_path.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            cur_src = ""
        merged_src_body = _apply_edit_preview(cur_src, raw_args, old_s, body) if cur_src else body

        if not is_test_file(f):
            is_py_mock = has_python_prod_mock_ast(merged_src_body, added_src_body) if f.endswith(".py") else None
            has_prod_mock = bool(is_py_mock) if is_py_mock is not None else bool(PROD_MOCK_POLLUTION.search(added_src_body))
            if has_prod_mock:
                return {
                    "decision": "deny",
                    "reason": (
                        "Rule 12/14 (Anti-Smoke-Speculation, L14): CẤM gắn hàm mock/closure giả (*Fn, "
                        + "sql" + "mock, " + "fake" + "model) "
                        "vào code production để lách tích hợp thật!"
                    ),
                }
        if is_test_file(f) and FAKE_REAL_TEST_RE.search(added_src_body):
            return {
                "decision": "deny",
                "reason": (
                    "Rule 14 (Zero-Mockup in Real DB Tests, L14): CẤM dùng "
                    + "sql" + "mock, SQLite file::memory: hoặc "
                    "httptest.NewServer bên trong hàm test mang tên RealPostgres/RealDB/RealNATS!"
                ),
            }

        code_tw_viol = code_tripwire_violations(f, added_src_body, load_tripwires(mem_root), full_code_body=merged_src_body)
        if code_tw_viol:
            return {
                "decision": "deny",
                "reason": (
                    "Code Tripwire Gate (H4t-Code): Phát hiện mẫu code vi phạm bài học trong lessons.md:\n"
                    + "\n".join(f"- [{t['id']}] {t['check']}" for t in code_tw_viol)
                ),
            }

        st = steps(payload)
        ws = active_ws(st, ws_root)
        if not ws:
            return {
                "decision": "deny",
                "reason": "Rule 4/16: chưa có workspace (01/05/08) cho thay đổi source code.",
            }
        if not touched(st, r"05_progress"):
            return {
                "decision": "deny",
                "reason": f"Rule 4: phải append START vào {ws}/05_progress_*.md trước khi sửa code.",
            }
        dg0_st = laya_gate_status(ws, "dg0", ws_root)
        if dg0_st is not None and dg0_st != "PASS":
            return {
                "decision": "deny",
                "reason": "DG0: Wave phản biện yêu cầu trước Plan chưa đạt PASS — không được sửa source code.",
            }
        if laya_gate_status(ws, "dg1", ws_root) != "PASS":
            return {
                "decision": "deny",
                "reason": "DG1: giải pháp chưa qua laya_gate (PASS) — không được sửa source code.",
            }
        sfx = latest_solution_suffix(st, -1)
        is_cr, forbidden = clean_room_config(ws, ws_root, sfx)
        if is_cr and forbidden:
            tainted = contaminated_clean_room_reads(st, forbidden)
            if tainted:
                return {
                    "decision": "deny",
                    "reason": (
                        f"Rule 13 (Clean-Room Isolation): Phiên hiện tại đã đọc code gốc ({', '.join(tainted)}) "
                        "nên CẤM trực tiếp viết code mới. Hãy dùng invoke_subagent uỷ quyền cho Sub-agent "
                        "mới tinh chỉ nhận Clean-Room Approved Spec!"
                    ),
                }
            try:
                if str(AGENT) not in sys.path:
                    sys.path.insert(0, str(AGENT))
                from tooling.orchestrator.harness2_engine import assert_pre_flight_clean_room

                cr_ctx = (ws_root or WS_ROOT) / ws / "clean_room_context"
                if cr_ctx.is_dir():
                    assert_pre_flight_clean_room(cr_ctx, forbidden)
            except ValueError as exc:
                return {
                    "decision": "deny",
                    "reason": f"Rule 13 (Harness² Pre-Flight Clean-Room Check): {exc}",
                }
        sol = [i for i, nm, x in calls(st) if nm in WRITE_TOOLS and "09_tasks_solution" in tgt(x)]
        aud = [i for i, nm, x in calls(st) if nm in WRITE_TOOLS and "audit_report_" in tgt(x)]
        first_sol_idx = sol[0] if sol else -1
        last_sol_idx = sol[-1] if sol else -1
        last_aud_idx = aud[-1] if aud else -1
        if last_aud_idx > last_sol_idx:
            return {
                "decision": "deny",
                "reason": (
                    "Rule 9/13 (S5 -> S3 -> S4 Self-Healing Loop): Đã bước vào chặng S5 Audit (audit_report_). "
                    "Nếu phát hiện bug/gap mới, CẤM sửa mò trực tiếp! Bắt buộc cập nhật bổ sung vào "
                    "09_tasks_solution_<suffix>.md + 08_tasks_<suffix>.md (kèm DG1/DG2) trước, sau đó hệ thống "
                    "sẽ tự động mở khoá cho sửa code dứt điểm ngay trong cùng lượt (không cần chờ User APPROVE lần 2)."
                ),
            }
        ok = user_approved(st, approval_scan_start(st, first_sol_idx, is_cr), clean_room=is_cr)
        if not ok:
            return {
                "decision": "force_ask",
                "reason": (
                    "Rule 13 (Clean-Room, G-01): chưa thấy User gửi riêng một dòng `BẮT ĐẦU` (hoặc `APPROVE`) "
                    "sau 09_tasks_solution. Cho phép sửa code?"
                    if is_cr
                    else "Rule 13: chưa thấy User APPROVE sau 09_tasks_solution trong phiên này. Cho phép sửa code?"
                ),
            }

    return {"decision": "ask"}


def handle_pre_command(payload: Dict[str, Any]) -> Dict[str, Any]:
    raw_cmd = ((payload.get("toolCall") or {}).get("args") or {}).get("CommandLine", "") or ""
    cmd = expand_indirect_script_body(strip_file_heredocs(str(_unquote(raw_cmd))))
    for pat, why in DENY_CMD:
        if re.search(pat, cmd):
            return {"decision": "deny", "reason": why}
    for pat, why in ASK_CMD:
        if re.search(pat, cmd, re.I):
            return {"decision": "force_ask", "reason": why}
    return {"decision": "ask"}


def handle_pre_subagent(
    payload: Dict[str, Any],
    mem_root: Optional[Path] = None,
    ws_root: Optional[Path] = None,
) -> Dict[str, Any]:
    """G-04: PreToolUse chặn rò rỉ đường dẫn/code gốc vào invoke_subagent hoặc send_message."""
    st = steps(payload)
    ws = active_ws(st, ws_root)
    if not ws:
        return {"decision": "ask"}
    sfx = latest_solution_suffix(st, -1)
    is_cr, forbidden = clean_room_config(ws, ws_root, sfx)
    if is_cr and forbidden:
        tc = payload.get("toolCall") or {}
        leaked = leaked_subagent_prompts(st + [{"tool_calls": [tc]}], forbidden)
        if leaked:
            return {
                "decision": "deny",
                "reason": (
                    "Rule 13 (Clean-Room Leak Guard, G-04): CẤM truyền đường dẫn hoặc nội dung code gốc "
                    f"({', '.join(leaked)}) vào prompt Sub-agent Builder! Chỉ được truyền Clean-Room Approved Spec."
                ),
            }
    return {"decision": "ask"}


def handle_post_invocation(
    payload: Dict[str, Any],
    mem_root: Optional[Path] = None,
    state_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    sdir = state_dir or STATE
    st = steps(payload)
    conv_id = payload.get("conversationId", "default")
    mark = sdir / f"{conv_id}.fb"
    last = int(mark.read_text(encoding="utf-8")) if mark.exists() else -1

    new_edits = [(i, f) for i, f in src_edits(st, mem_root) if i > last]
    if not new_edits:
        return {}

    comps: Dict[Tuple[str, str], Tuple[Path, Dict[str, Any]]] = {}
    for _, f in new_edits:
        root, c = component_for(f)
        if root and c:
            comps[(str(root), c["name"])] = (root / c.get("path", "."), c)

    sdir.mkdir(parents=True, exist_ok=True)
    mark.write_text(str(len(st) - 1), encoding="utf-8")

    errs: List[str] = []
    for (_, name), (cwd, c) in sorted(comps.items()):
        if not c.get("h6_auto_checks", True):
            continue
        for cmd in c.get("fast_checks") or c.get("checks", []):
            try:
                r = subprocess.run(cmd, shell=True, cwd=cwd, capture_output=True, text=True, timeout=40)
                if r.returncode != 0:
                    errs.append(f"[{name}] $ {cmd}\n{(r.stdout + r.stderr)[-1200:]}")
            except Exception as e:
                errs.append(f"[{name}] $ {cmd}\nError: {e}")

    u_idx = last_user_idx(st)
    loop_key = f"{conv_id}.{u_idx}.loop" if u_idx >= 0 else f"{conv_id}.loop"
    loop_file = sdir / loop_key
    inj_key = f"{conv_id}.{u_idx}.audit_inj" if u_idx >= 0 else f"{conv_id}.audit_inj"
    inj_file = sdir / inj_key

    edited_names = ", ".join(sorted({Path(f).name for _, f in new_edits}))
    audit_prompt = FINAL_AUDIT_MSG.format(files=edited_names)
    if errs:
        prev_loops = int(loop_file.read_text(encoding="utf-8")) if loop_file.exists() else 0
        cur_loops = prev_loops + 1
        loop_file.write_text(str(cur_loops), encoding="utf-8")
        escalation = ESCALATION_MENTOR_MSG.format(loops=cur_loops) + "\n\n" if cur_loops >= 3 else ""
        msg = escalation + "⚠️ H6 fast-feedback:\n" + "\n".join(errs) + "\n\n" + audit_prompt
    else:
        loop_file.write_text("0", encoding="utf-8")
        if not inj_file.exists():
            inj_file.write_text("1", encoding="utf-8")
            msg = audit_prompt
        else:
            msg = f"🔍 H6 ({edited_names}): nhớ chạy git diff + evidence_run.py + DG3 + cập nhật audit_report trước khi kết thúc."
    return {"injectSteps": [{"ephemeralMessage": msg}]}


def handle_stop(
    payload: Dict[str, Any],
    mem_root: Optional[Path] = None,
    ws_root: Optional[Path] = None,
    state_dir: Optional[Path] = None,
    run_linter: bool = True,
) -> Dict[str, Any]:
    sdir = state_dir or STATE
    conv_id = payload.get("conversationId", "default")
    st = steps(payload)
    u_idx = last_user_idx(st)
    stop_key = f"{conv_id}.{u_idx}.stop" if u_idx >= 0 else f"{conv_id}.stop"
    cnt_file = sdir / stop_key
    legacy_cnt = sdir / f"{conv_id}.stop"
    if cnt_file.exists():
        n = int(cnt_file.read_text(encoding="utf-8"))
    elif u_idx < 0 and legacy_cnt.exists():
        n = int(legacy_cnt.read_text(encoding="utf-8"))
    else:
        n = 0

    ws = active_ws(st, ws_root)
    src = [(i, f) for i, f in src_edits(st, mem_root) if i > u_idx]
    miss: List[str] = []

    les_edits = lessons_edits_since(st, u_idx)
    if les_edits and not touched(st, r"build_lessons_index\.py", les_edits[-1]):
        miss.append(
            "Rule 5 (Lessons Index Sync): Đã cập nhật `lessons.md` nhưng chưa chạy `python3 tooling/build_lessons_index.py` sau lần sửa cuối!"
        )

    sol_touched = touched(st, r"09_tasks_solution", u_idx)
    if sol_touched:
        dg0_st = laya_gate_status(ws, "dg0", ws_root)
        if dg0_st is not None and dg0_st != "PASS":
            miss.append("DG0: laya_gate chưa PASS cho Wave phản biện trước Plan")
        if laya_gate_status(ws, "dg1", ws_root) != "PASS":
            miss.append("DG1: laya_gate chưa PASS cho giải pháp/code demo")
        if laya_gate_status(ws, "dg2", ws_root) != "PASS":
            miss.append("DG2: laya_gate chưa PASS cho code demo")
        if not touched(st, r"05_progress", u_idx):
            miss.append("05_progress: chưa append tiến độ trong lượt lập 09_tasks_solution")

    if touched(st, r"(audit_report|13_analysis)", u_idx) and laya_gate_status(ws, "dg3", ws_root) != "PASS":
        miss.append("DG3: laya_gate chưa PASS cho báo cáo phân tích/audit")

    proj_reads = project_reads_since(st, u_idx, mem_root)
    if len(proj_reads) >= 4 and not touched(st, r"workspaces/", u_idx):
        miss.append(
            f"Rule 4/9 (No Shadow Files): Đã đọc/tra cứu {len(proj_reads)} file dự án nhưng chưa ghi hồ sơ "
            "vào memory/workspaces/<ws>/ (01_requirements, 05_progress, 08_tasks, 09_tasks_solution/13_analysis)."
        )

    sol_sfx = latest_solution_suffix(st, u_idx)
    if src:
        last = src[-1][0]
        task_sfx = sol_sfx or latest_solution_suffix(st, -1)
        if run_linter and not touched(st, r"(?s)(\bgit\b.*\b(diff|show)\b|close_task\.py\s+check)", last):
            miss.append("Line-by-Line Diff: chưa chạy `git diff` hoặc `git show` thật sau lần sửa code cuối")
        if not touched(st, r"(05_progress|close_task\.py\s+finalize)", last):
            miss.append("05_progress: chưa append kết quả sau lần sửa code cuối")
        if not touched(st, r"(audit_report_|06_validation)", last):
            miss.append("06_validation: chưa ghi bằng chứng test/runtime sau lần sửa code cuối")
        if not touched(st, r"audit_report_", last):
            miss.append("audit_report: chưa tạo/cập nhật audit_report_<suffix>.md sau lần sửa code cuối")
        miss.extend(audit_report_issues(ws, ws_root, task_sfx))
        if run_linter and ws:
            aud_path = _latest_audit_report(ws, ws_root, task_sfx)
            if aud_path is not None:
                try:
                    aud_c_issues = claim_issues(
                        aud_path.read_text(encoding="utf-8"), (ws_root or WS_ROOT) / ws, st, None
                    )
                    if aud_c_issues:
                        miss.append("Anti-Fake-Evidence (H7 full audit_report): " + "; ".join(aud_c_issues[:5]))
                except OSError:
                    pass
        if laya_gate_status(ws, "dg3", ws_root) != "PASS" or not touched(
            st, r"(?s)(laya_gate\.py.*(dg3|review)|06_laya_.*dg3|close_task\.py\s+check)", last
        ):
            miss.append("DG3: chưa chạy lại /laya_router (dg3/review PASS) sau lần sửa code cuối")
        is_cr, _ = clean_room_config(ws, ws_root, task_sfx)
        mut_st = mutation_gate_status(ws, ws_root, task_sfx)
        touches_critical = False
        for _, f in src:
            root_c, comp_c = component_for(f)
            if root_c and comp_c:
                _, mf_c = manifest_for(f)
                crit_pats = list(comp_c.get("critical_paths") or []) + list((mf_c or {}).get("critical_paths") or [])
                if crit_pats:
                    try:
                        rel_f = Path(f).resolve().relative_to(root_c).as_posix()
                    except ValueError:
                        rel_f = Path(f).name
                    if any(fnmatch(rel_f, pat) or fnmatch(Path(f).name, pat) for pat in crit_pats):
                        touches_critical = True
                        break
        if is_cr or touches_critical or mut_st is not None:
            if mut_st != "PASS" or not touched(st, r"(mutation_gate\.py|06_mutation_summary_)", last):
                miss.append(
                    "Mutation Gate: chưa chạy PYTHONDONTWRITEBYTECODE=1 python3 tooling/mutation_gate.py "
                    "(PASS với >=3 bản cố tình làm hỏng bị KILLED) sau lần sửa code cuối"
                )
        ws_dir_h7 = ((ws_root or WS_ROOT) / ws) if ws else None
        miss.extend(_cl.component_evidence_issues(src, ws_dir_h7, st, last, run_linter, AGENT, component_for))

    if ws:
        cr_any, cr_forbidden = clean_room_config(ws, ws_root, sol_sfx or latest_solution_suffix(st, -1))
        if cr_any and cr_forbidden:
            leaked = leaked_subagent_prompts(st, cr_forbidden)
            if leaked:
                miss.append(
                    "Clean-Room Leak (G-04): prompt invoke_subagent chứa đường dẫn/nội dung code gốc "
                    f"({', '.join(leaked)}) — builder không còn 'chưa từng thấy code gốc'; dựng lại subagent chỉ với Spec."
                )

    if run_linter and ws and (src or wrote_workspace(st, u_idx)):
        linter = AGENT / "tooling" / "verify_governance.py"
        if linter.is_file():
            cmd_args = [sys.executable, str(linter), "--workspace", ws]
            if sol_touched and not src:
                cmd_args.extend(["--stage", "S3"])
            if sol_sfx:
                ws_dir = (ws_root or WS_ROOT) / ws
                if ws_dir.exists() and (ws_dir / f"01_requirements_{sol_sfx}.md").is_file():
                    cmd_args.extend(["--suffix", sol_sfx])
            r = subprocess.run(cmd_args, capture_output=True, text=True, timeout=30)
            if r.returncode != 0:
                miss.append("verify_governance.py FAILED:\n" + (r.stdout + r.stderr)[-600:])

    if run_linter and src and n == 0:
        sdir.mkdir(parents=True, exist_ok=True)
        cnt_file.write_text("1", encoding="utf-8")
        extra_miss = ("\n\n⚠️ Các mục Done-gate còn thiếu:\n- " + "\n- ".join(miss)) if miss else ""
        return {
            "decision": "continue",
            "reason": (
                "⛔ MANDATORY ADVERSARIAL STOP-AUDIT (H7 Pass #1 — Chống báo cáo OK sớm khi còn bug/lỗ hổng):\n"
                + VERBATIM_USER_AUDIT_PROMPT
                + "\n\n👉 BẮT BUỘC: Thực hiện rà soát phản biện thực sự từng dòng `git diff` vừa sửa. "
                "Nếu phát hiện bất kỳ bug, lỗ hổng hay thiếu sót nào: CẤM báo cáo đẩy trách nhiệm cho User và CẤM bắt User APPROVE lại! "
                "Hãy cập nhật ngay `09_tasks_solution_<suffix>.md` + `08_tasks_<suffix>.md` + chạy `DG1/DG2`, "
                "tự sửa dứt điểm source code, chạy lại test + `DG3` + cập nhật `audit_report_<suffix>.md` + `05_progress` "
                "rồi mới kết thúc lượt!"
                + extra_miss
                + CLOSE_HINT.format(ws=ws or "<ws>")
            ),
        }

    if not miss:
        return {}

    if n >= 3:
        sdir.mkdir(parents=True, exist_ok=True)
        (sdir / f"{conv_id}.unresolved.json").write_text(
            json.dumps({"conv_id": conv_id, "ws": ws, "stop_blocks": n, "miss": miss}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        if ws:
            ws_dir_u = (ws_root or WS_ROOT) / ws
            progs_u = sorted(ws_dir_u.glob("05_progress*.md")) if ws_dir_u.is_dir() else []
            if progs_u:
                try:
                    with progs_u[-1].open("a", encoding="utf-8") as fh:
                        fh.write(f"- [H7_UNRESOLVED] Released after {n} stop blocks; remaining: {'; '.join(miss[:3])}\n")
                except OSError:
                    pass
        return {}

    sdir.mkdir(parents=True, exist_ok=True)
    cnt_file.write_text(str(n + 1), encoding="utf-8")
    reason_msg = "⛔ Done-gate (H7) chưa đạt:\n- " + "\n- ".join(miss)
    if src:
        reason_msg += "\n\n🔍 MỆNH LỆNH AUDIT BẮT BUỘC CỦA USER:\n" + VERBATIM_USER_AUDIT_PROMPT + CLOSE_HINT.format(ws=ws or "<ws>")
    return {"decision": "continue", "reason": reason_msg}


def dispatch(event_name: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    handlers = {
        "pre-invocation": handle_pre_invocation,
        "pre-write": handle_pre_write,
        "pre-command": handle_pre_command,
        "pre-subagent": handle_pre_subagent,
        "post-invocation": handle_post_invocation,
        "stop": handle_stop,
    }
    if event_name not in handlers:
        return {}
    return handlers[event_name](payload)


def main() -> int:
    if len(sys.argv) < 2:
        print("{}")
        return 0
    raw_in = sys.stdin.read().strip()
    payload = json.loads(raw_in) if raw_in else {}
    res = dispatch(sys.argv[1], payload)
    if sys.argv[1] == "stop":
        try:  # best-effort, detached: feed new HUMAN_GATE-style labels to VegaML (tooling/vega_collect_trigger.py)
            sys.path.insert(0, str(AGENT / "tooling"))
            import vega_collect_trigger

            vega_collect_trigger.maybe_collect()
        except Exception:
            pass
    print(json.dumps(res, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
