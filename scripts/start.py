"""Bootstrap an isolated local demo with SQLite and a single web/API origin."""

from __future__ import annotations

import os
from pathlib import Path
import shutil
import subprocess
import sys
import threading
import time
from urllib.request import urlopen
import venv
import webbrowser

ROOT = Path(__file__).resolve().parents[1]
PORT = int(os.getenv("FLOWDESK_PORT", "8000"))
URL = f"http://127.0.0.1:{PORT}"


def preview() -> None:
    for _ in range(50):
        try:
            with urlopen(URL + "/api/health", timeout=1) as response:
                if response.status == 200:
                    webbrowser.open(URL)
                    return
        except OSError:
            time.sleep(0.35)


def main() -> int:
    if sys.version_info < (3, 11):
        raise SystemExit("Python 3.12 recommended. Minimum version is 3.11.")
    os.chdir(ROOT)
    py = ROOT / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if not py.exists():
        venv.create(ROOT / ".venv", with_pip=True)
    stamp = ROOT / ".venv" / "flowdesk.requirements"
    requirements = ROOT / "backend" / "requirements.txt"
    if not stamp.exists() or stamp.read_bytes() != requirements.read_bytes():
        subprocess.run([str(py), "-m", "pip", "install", "-r", str(requirements)], check=True)
        shutil.copyfile(requirements, stamp)
    if not (ROOT / "web/out/index.html").exists() or "--build" in sys.argv:
        npm = shutil.which("npm")
        if not npm:
            raise SystemExit("Node.js 24 and npm are required to build the web app.")
        subprocess.run([npm, "ci"], cwd="web", check=True)
        subprocess.run([npm, "run", "build"], cwd="web", check=True)
    env = dict(os.environ)
    env.update(DEMO_MODE="true", SQLITE_PATH=str(ROOT / "backend/data/desktop.db"),
               OPENAI_API_KEY="", ENABLE_DEMO_OPENAI="false", REDIS_URL="", DATABASE_URL="",
               COOKIE_SECURE="false", CUSTOMER_CHAT_ENABLED="true", CUSTOMER_CHAT_WORKSPACE="nova",
               WEBHOOK_SECRET="", WEB_DIR=str(ROOT / "web/out"))
    if "--no-open" not in sys.argv:
        threading.Thread(target=preview, daemon=True).start()
    print(f"FlowDesk AI: {URL}   |   Ctrl+C to stop", flush=True)
    try:
        return subprocess.call([str(py), "-m", "uvicorn", "backend.main:app",
                                "--host", "127.0.0.1", "--port", str(PORT)], env=env)
    except KeyboardInterrupt:
        return 0


if __name__ == "__main__":
    sys.exit(main())
