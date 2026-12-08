"""Anti-Fake-Evidence Claim <-> Receipt Linter (H4c / H7)."""
from __future__ import annotations

import json
import re
import shlex
import sys
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

from .constants import (
    CLAIM_EXEMPT_HEAD_RE,
    CLAIM_RE,
    EV_RE,
    FAIL_WORD_RE,
    RATIO_RE,
    RUNTIME_CLAIM_RE,
    WRITE_TOOLS,
)
from .transcript import _cmd_succeeded_since, calls, component_for, tgt


_PROSE_NOISE_RE = re.compile(
    r"\bPass\s*#\d+\b"
    r"|\b\d+\s*/\s*\d+\s+(?:dirty\s+entries|entries|workspaces|lessons|files|KB|MB|SLOC|vòng|mục|điểm)\b",
    re.I,
)


def _strip_prose_noise(line: str) -> str:
    """W04: bỏ các cụm nhãn/tỷ lệ văn xuôi phi-test (vd 'Pass #1', '542/590 dirty entries') trước khi match CLAIM_RE."""
    return _PROSE_NOISE_RE.sub("", line)


def _claim_lines(text: str) -> List[str]:
    out: List[str] = []
    exempt = False
    fence = False
    for line in text.splitlines():
        if line.strip().startswith("```"):
            fence = not fence
            continue
        if fence:
            continue
        if line.lstrip().startswith("#"):
            exempt = bool(CLAIM_EXEMPT_HEAD_RE.match(line.strip()))
            continue
        if not exempt and CLAIM_RE.search(_strip_prose_noise(line)):
            out.append(line)
    return out


def _ev_helpers(agent_root: Path):
    tooling_dir = str(agent_root / "tooling")
    if tooling_dir not in sys.path:
        sys.path.insert(0, tooling_dir)
    import evidence_run  # type: ignore

    return evidence_run


def _cmd_matches_tokens(expected_cmd: str, actual_cmd: str) -> bool:
    """Khớp token của lệnh chuẩn (cho phép thêm cờ như -race/-v, chặn chạy subset thiếu đường dẫn/flag gốc)."""
    try:
        exp = shlex.split(expected_cmd)
        act = set(shlex.split(actual_cmd))
    except ValueError:
        exp = expected_cmd.split()
        act = set(actual_cmd.split())
    return bool(exp) and all(tok in act for tok in exp)


def _fp_for(
    cwd: str,
    cache: Dict[str, Optional[str]],
    agent_root: Path,
    scope_dir: Optional[str] = None,
) -> Optional[str]:
    """Fingerprint source hiện tại của repo (hoặc component scope_dir khi có) mà biên lai đã chạy."""
    key = f"{cwd}||{scope_dir or ''}"
    if key not in cache:
        try:
            ev_mod = _ev_helpers(agent_root)
            if cwd and Path(cwd).is_dir():
                if scope_dir and Path(scope_dir).is_dir():
                    cache[key] = ev_mod.source_fingerprint(Path(cwd), scope_dir=Path(scope_dir))
                else:
                    cache[key] = ev_mod.source_fingerprint(Path(cwd))
            else:
                cache[key] = None
        except (ImportError, TypeError):
            cache[key] = None
    return cache[key]


def _receipt_is_fresh(
    rec: Dict[str, Any],
    fingerprint: Optional[str],
    fp_cache: Dict[str, Optional[str]],
    agent_root: Path,
) -> bool:
    """W09: ưu tiên đối chiếu component_fingerprint (chống stale chéo component), fallback src_fingerprint."""
    if fingerprint is not None:
        return not fingerprint or rec.get("src_fingerprint") == fingerprint
    cwd_s = str(rec.get("cwd") or "")
    comp_fp = rec.get("component_fingerprint")
    comp_scope = rec.get("component_scope")
    if comp_fp and comp_scope and Path(str(comp_scope)).is_dir():
        want_comp = _fp_for(cwd_s, fp_cache, agent_root, scope_dir=str(comp_scope))
        if want_comp:
            return comp_fp == want_comp
    want = _fp_for(cwd_s, fp_cache, agent_root)
    return not want or rec.get("src_fingerprint") == want


def _fresh_passing_evidence(
    ws_dir: Path, st: List[Dict[str, Any]], comp_dir: Path, agent_root: Path
) -> List[Dict[str, Any]]:
    """Trả về danh sách biên lai EV- exit==0, tươi theo src_fingerprint, thuộc comp_dir và có chạy evidence_run.py."""
    ev_dir = ws_dir / "06_evidence"
    if not ev_dir.is_dir():
        return []
    ran = [str(a.get("CommandLine") or "") for _, n, a in calls(st) if n == "run_command"]
    if any(n in WRITE_TOOLS and "06_evidence/" in tgt(a).replace("\\", "/") for _, n, a in calls(st)):
        return []
    fp_cache: Dict[str, Optional[str]] = {}
    comp_res = comp_dir.resolve()
    out: List[Dict[str, Any]] = []
    for p in sorted(ev_dir.glob("EV-*.json")):
        try:
            rec = json.loads(p.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if int(rec.get("exit", 1)) != 0:
            continue
        if not any("evidence_run.py" in c and f"--kind {rec.get('kind')}" in c for c in ran):
            continue
        cwd_s = str(rec.get("cwd") or "")
        if not cwd_s:
            continue
        try:
            cwd_p = Path(cwd_s).resolve()
        except OSError:
            continue
        if cwd_p != comp_res and comp_res not in cwd_p.parents:
            continue
        if not _receipt_is_fresh(rec, None, fp_cache, agent_root):
            continue
        out.append(rec)
    return out


def claim_issues(
    text: str,
    ws_dir: Path,
    st: List[Dict[str, Any]],
    fingerprint: Optional[str],
    agent_root: Path,
) -> List[str]:
    """H4c: mỗi dòng khẳng định kết quả phải trích biên lai EV- thật, còn mới, khớp số liệu và loại bằng chứng."""
    issues: List[str] = []
    ran = [str(a.get("CommandLine") or "") for _, n, a in calls(st) if n == "run_command"]
    forged = any(
        n in WRITE_TOOLS and "06_evidence/" in tgt(a).replace("\\", "/")
        for _, n, a in calls(st)
    )
    fp_cache: Dict[str, Optional[str]] = {}
    try:
        ev_mod = _ev_helpers(agent_root)
    except ImportError:
        ev_mod = None
    for line in _claim_lines(text):
        short = line.strip()[:90]
        evs = EV_RE.findall(line)
        if not evs:
            issues.append(f"claim không có biên lai EV-: «{short}»")
            continue
        recs: List[Dict[str, Any]] = []
        has_fail_word = bool(FAIL_WORD_RE.search(line))
        for ev in evs:
            try:
                rec = json.loads((ws_dir / "06_evidence" / f"{ev}.json").read_text(encoding="utf-8"))
            except (OSError, ValueError):
                issues.append(f"{ev} không tồn tại trong 06_evidence/")
                continue
            if forged:
                issues.append(f"{ev}: phiên có tool ghi tay vào 06_evidence/ (biên lai không đáng tin)")
            if not any("evidence_run.py" in c and f"--kind {rec.get('kind')}" in c for c in ran):
                issues.append(f"{ev}: không thấy run_command evidence_run.py --kind {rec.get('kind')} trong phiên")
            is_red_fail = has_fail_word and int(rec.get("exit", 1)) != 0
            if not is_red_fail and not _receipt_is_fresh(rec, fingerprint, fp_cache, agent_root):
                issues.append(f"{ev}: code đã thay đổi sau khi chạy (bằng chứng cũ)")
            rec_cmd = str(rec.get("cmd") or "")
            if ev_mod is not None:
                if rec.get("kind") == "runtime" and ev_mod.TEST_RUNNER_RE.search(rec_cmd):
                    issues.append(f"{ev}: lệnh test runner '{rec_cmd[:60]}' không phải bằng chứng runtime")
                if rec.get("kind") in ("runtime", "integration") and ev_mod.is_non_runtime_cmd(rec_cmd):
                    issues.append(f"{ev}: lệnh '{rec_cmd[:60]}' không phải bằng chứng {rec.get('kind')} thật")
                if not has_fail_word and (rec.get("skipped_tests_flag") or ev_mod.has_skip_test_flag(rec_cmd)):
                    issues.append(
                        f"{ev}: biên lai có cờ bỏ qua test (-skip/--ignore/...) — không được dùng làm bằng chứng PASS"
                    )
            recs.append(rec)
        if not recs:
            continue
        if not has_fail_word and any(int(r.get("exit", 1)) != 0 for r in recs):
            issues.append(f"claim PASS nhưng biên lai exit≠0: «{short}»")
        blob = "\n".join(str(r.get("stdout_tail", "")) for r in recs)
        for a, b in RATIO_RE.findall(_strip_prose_noise(line)):
            if not (re.search(rf"\b{a}\b", blob) and re.search(rf"\b{b}\b", blob)):
                issues.append(f"số {a}/{b} không có trong output biên lai: «{short}»")
        if RUNTIME_CLAIM_RE.search(line) and not any(r.get("kind") in ("runtime", "integration") for r in recs):
            issues.append(f"claim runtime nhưng biên lai chỉ là unit test: «{short}»")
    return issues


def component_evidence_issues(
    src: List[Tuple[int, str]],
    ws_dir_h7: Optional[Path],
    st: List[Dict[str, Any]],
    last: int,
    run_linter: bool,
    agent_root: Path,
    component_for_fn: Callable[[str], Tuple[Optional[Path], Optional[Dict[str, Any]]]] = component_for,
) -> List[str]:
    """H7: kiểm tra runtime_check và full test evidence tươi cho từng component bị sửa."""
    miss: List[str] = []
    try:
        ev_mod = _ev_helpers(agent_root)
    except ImportError:
        ev_mod = None
    seen_comps: set[str] = set()
    for _, f in src:
        root, c = component_for_fn(f)
        if not (root and c) or c["name"] in seen_comps:
            continue
        seen_comps.add(c["name"])
        comp_dir = (root / c.get("path", ".")).resolve()
        fresh_evs = _fresh_passing_evidence(ws_dir_h7, st, comp_dir, agent_root) if (run_linter and ws_dir_h7) else []
        rc = c.get("runtime_check")
        if rc:
            if not _cmd_succeeded_since(st, re.escape(rc), last):
                miss.append(
                    f"Runtime: sửa component `{c['name']}` nhưng chưa chạy thành công `{rc}` sau lần sửa cuối"
                )
            elif run_linter and ws_dir_h7:
                ok_rc = any(
                    _cmd_matches_tokens(rc, str(r.get("cmd") or ""))
                    and (ev_mod is None or not ev_mod.is_non_runtime_cmd(str(r.get("cmd") or "")))
                    and not (
                        r.get("skipped_tests_flag")
                        or (ev_mod is not None and ev_mod.has_skip_test_flag(str(r.get("cmd") or "")))
                    )
                    for r in fresh_evs
                )
                if not ok_rc:
                    miss.append(
                        f"Runtime: component `{c['name']}` cần biên lai evidence_run.py tươi (exit=0) cho `{rc}` sau lần sửa cuối"
                    )
        elif run_linter and ws_dir_h7 and not c.get("runtime_check_exempt", False):
            has_real_rt = any(
                r.get("kind") in ("runtime", "integration")
                and (
                    ev_mod is None
                    or (
                        not ev_mod.is_non_runtime_cmd(str(r.get("cmd") or ""))
                        and not (r.get("kind") == "runtime" and ev_mod.TEST_RUNNER_RE.search(str(r.get("cmd") or "")))
                    )
                )
                and not (
                    r.get("skipped_tests_flag")
                    or (ev_mod is not None and ev_mod.has_skip_test_flag(str(r.get("cmd") or "")))
                )
                for r in fresh_evs
            )
            if not has_real_rt:
                miss.append(
                    f"Runtime: component `{c['name']}` chưa khai báo `runtime_check` và chưa có biên lai "
                    "`--kind runtime`/`integration` thật (exit=0, cấm wc/git diff/skip) sau lần sửa cuối"
                )
        tc = c.get("test")
        if tc and run_linter and ws_dir_h7:
            has_full_test = any(
                _cmd_matches_tokens(tc, str(r.get("cmd") or ""))
                and not (
                    r.get("skipped_tests_flag")
                    or (ev_mod is not None and ev_mod.has_skip_test_flag(str(r.get("cmd") or "")))
                )
                for r in fresh_evs
            )
            if not has_full_test:
                miss.append(
                    f"Test: sửa component `{c['name']}` nhưng chưa chạy full `{tc}` (exit=0, cấm -skip) qua evidence_run.py sau lần sửa cuối"
                )
    return miss
