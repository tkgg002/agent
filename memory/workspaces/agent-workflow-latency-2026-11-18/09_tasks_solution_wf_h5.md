# 09. Solution — suffix `wf_h5` (H5 chặn nhầm heredoc ghi file)

tier: T2

## F1 — Root cause (VERIFIED)
- REF: `hooks/agy/agy_guard.py:1484-1493` `handle_pre_command` so `DENY_CMD` (`:116-120`) trên TOÀN BỘ chuỗi lệnh, gồm cả thân heredoc là dữ liệu ghi ra file.
- Tái hiện (phiên a7aefdd2, 2026-11-18 ~13:53): lệnh `cat > 01_requirements_wf_opt.md <<'EOF'` có dòng văn bản nhắc tới lệnh push bị deny "Rule 15".

## F1 — Fix
Bỏ thân heredoc trước khi so regex **chỉ khi** dòng mở heredoc (head) là lệnh ghi file (`cat`/`tee` + redirect/tee) và head không chứa bất kỳ dấu hiệu thực thi nào (trình thông dịch, `$(`, backtick, `>(`/`<(`). Mọi trường hợp khác giữ nguyên chuỗi → vẫn chặn như cũ. Head luôn được giữ lại nên lệnh nối trên cùng dòng (`<<EOF && ...`) vẫn bị kiểm.

```python
HEREDOC_RE = re.compile(
    r"(?m)^(?P<head>[^\n]*<<-?\s*(?P<q>['\"]?)(?P<tag>\w+)(?P=q)[^\n]*\n)(?P<body>.*?)^\s*(?P=tag)\s*$",
    re.S,
)
EXEC_SINK = re.compile(r"\b(sh|bash|zsh|ksh|fish|python3?|node|perl|ruby|ssh|xargs|eval|source|exec)\b|\$\(|`|[<>]\(")


def strip_file_heredocs(cmd: str) -> str:
    """H5: bỏ thân heredoc CHỈ khi nó được ghi ra file (cat/tee + redirect) và không chảy vào trình thông dịch."""

    def repl(m: "re.Match[str]") -> str:
        head = m.group("head")
        to_file = re.search(r"\b(cat|tee)\b", head) and re.search(r"(>>?|\btee\b)", head)
        return head + m.group("tag") if to_file and not EXEC_SINK.search(head) else m.group(0)

    return HEREDOC_RE.sub(repl, cmd)


def handle_pre_command(payload: Dict[str, Any]) -> Dict[str, Any]:
    raw_cmd = ((payload.get("toolCall") or {}).get("args") or {}).get("CommandLine", "") or ""
    cmd = strip_file_heredocs(str(_unquote(raw_cmd)))
    ...  # DENY_CMD / ASK_CMD giữ nguyên
```

## Test (hooks/agy/tests/test_agy_guard.py)
| Ca | Lệnh | Kỳ vọng |
| :--- | :--- | :--- |
| T1 | `cat > f.md <<'EOF'` + thân có lệnh push + `EOF` | ask (không deny) |
| T2 | `git push origin main` | deny |
| T3 | `bash <<EOF` + thân có lệnh push + `EOF` | deny |
| T4 | `cat <<EOF | sh` + thân có lệnh push + `EOF` | deny |
| T5 | `cat > f <<EOF` … `EOF` rồi dòng sau `git push` | deny |
| T6 | `bash -c "$(cat > /tmp/x <<EOF` … `EOF` `)"` và `tee >(bash) <<EOF` | deny |

## Impact
- Chỉ `handle_pre_command` gọi hàm mới; `DENY_CMD`/`ASK_CMD` không đổi. ASK_CMD (ghi DB) với thân heredoc ghi ra file sẽ không còn hỏi — đúng vì dữ liệu không được thực thi; `psql <<EOF` (head không phải cat/tee) vẫn hỏi.

## S5 Self-Heal SH1 — ghi script rồi chạy trong cùng lệnh
- Lỗ hổng: `cat > f.sh <<EOF` (thân có lệnh push) `EOF` rồi `; bash f.sh` → bản đầu bỏ thân heredoc nên không chặn, trong khi bản cũ chặn.
- Fix: sau khi bỏ thân, nếu phần còn lại của lệnh có dấu hiệu thực thi (`EXEC_SINK` hoặc `./script`) → trả nguyên chuỗi gốc (giữ chặn).
```python
    stripped = HEREDOC_RE.sub(repl, cmd)
    return cmd if EXEC_SINK.search(stripped) or re.search(r"(^|[\s;&|])\./", stripped) else stripped
```
- Rủi ro còn lại (không mới): ghi script ở lệnh này rồi chạy ở lệnh SAU — tương đương đường `write_file` + `bash` vốn chưa bao giờ đi qua H5.
- Test bổ sung T7: `cat > f.sh <<EOF … EOF; bash f.sh` và `… EOF && ./f.sh` → deny.

## S5 Self-Heal SH2 — SH1 quá chặt & test chưa phủ (phát hiện bởi trace lệnh thật + mutant)
- Trace EV-20261118T142724-6fd0: lệnh thật bị chặn nhầm lúc 13:53 vẫn bị chặn vì phần đuôi có `$(date …)` — `$(` không phải là thực thi script vừa ghi.
- Mutant gỡ SH1 → test_42 SURVIVED: tên `f.sh` làm `\bsh\b` khớp ngay ở head nên ca T7 không đi qua nhánh SH1.
- Fix: kiểm tra phần còn lại dùng `EXEC_RUN` (chỉ tên trình thông dịch + `./x` + `. x`), không dùng `$(`/backtick:
```python
EXEC_RUN = re.compile(r"\b(sh|bash|zsh|ksh|fish|python3?|node|perl|ruby|ssh|xargs|eval|source|exec)\b|(^|[\s;&|])\.{1,2}/|(^|[\s;&|])\.\s+\S")
    return cmd if EXEC_RUN.search(stripped) else stripped
```
- Test: T7 đổi tên file không chứa tên trình thông dịch (`f.txt` + `bash f.txt`, `run` + `./run`, `. f.txt`); thêm T8: ghi file rồi `echo "$(date)" >> log` → ask.
