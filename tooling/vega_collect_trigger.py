#!/usr/bin/env python3
"""Fire-and-forget trigger: push newly written agent artifacts to the standalone VegaML service.

Called by hooks/agy/agy_guard.py at the end of every agent turn (stop). It never blocks and never raises:
  - skipped when the service is not healthy (status != ok) or the last run was < MIN_INTERVAL ago
  - otherwise spawns `vega_collect.py --apply` detached (feedback only; fitting is left to the daily job)
Config (env): VEGA_SERVICE_DIR, VEGA_BASE_URL, VEGA_COLLECT_MIN_INTERVAL_SEC, VEGA_COLLECT_DISABLE=1
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

SERVICE_DIR = Path(
    os.getenv("VEGA_SERVICE_DIR", str(Path.home() / "Documents" / "work" / "vegaml-service"))
)
BASE_URL = os.getenv("VEGA_BASE_URL", "http://127.0.0.1:8222")
MIN_INTERVAL = float(os.getenv("VEGA_COLLECT_MIN_INTERVAL_SEC", "1800"))
STATE = Path(os.getenv("AGY_STATE_DIR", "/tmp/agy")) / "vega_collect.last"


def _healthy() -> bool:
    try:
        with urllib.request.urlopen(BASE_URL + "/health", timeout=1.5) as r:
            return json.loads(r.read().decode()).get("status") == "ok"
    except Exception:
        return False


def maybe_collect() -> str:
    if os.getenv("VEGA_COLLECT_DISABLE") == "1":
        return "disabled"
    py, script = SERVICE_DIR / "venv" / "bin" / "python", SERVICE_DIR / "vega_collect.py"
    if not (py.is_file() and script.is_file()):
        return "not-installed"
    try:
        if time.time() - float(STATE.read_text()) < MIN_INTERVAL:
            return "recent"
    except (OSError, ValueError):
        pass
    if not _healthy():
        return "service-down"
    try:
        STATE.parent.mkdir(parents=True, exist_ok=True)
        STATE.write_text(str(time.time()))
        log = open(SERVICE_DIR / "data" / "vega_collect.log", "a")
        subprocess.Popen([str(py), str(script), "--apply"], cwd=str(SERVICE_DIR), stdout=log, stderr=log,
                         stdin=subprocess.DEVNULL, start_new_session=True)
        return "started"
    except Exception:
        return "error"


if __name__ == "__main__":
    print(maybe_collect())
    sys.exit(0)
