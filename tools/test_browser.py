"""Use a disposable migrated local database for the browser tests."""

import os
import secrets
import socket
import subprocess
import sys
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen

from otp_inbox import test_inbox


def main(inbox, key, otp=False):
    root = Path(__file__).resolve().parents[1]
    with TemporaryDirectory() as temp:
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        origin = f"http://127.0.0.1:{port}"
        env = dict(
            os.environ,
            FEATURE_COMMUNITY="true",
            SMS_PROVIDER="webhook",
            EMAIL_PROVIDER="webhook",
            CORS_ORIGINS="http://127.0.0.1:4182",
            BUYER_APPROVAL_REQUIRED="false",
            ENV="dev",
            APP_ENV="development",
            DEMO_MODE="false",
            DATABASE_URL="sqlite:///" + (Path(temp) / "browser.db").as_posix(),
            SECRET_KEY=secrets.token_urlsafe(48),
            SMS_WEBHOOK_URL=inbox,
            SMS_WEBHOOK_SECRET=key,
            OTP_OUTBOX="false",
            FEATURE_SMS=str(otp).lower(),
            EMAIL_WEBHOOK_URL=inbox,
            EMAIL_WEBHOOK_SECRET=key,
            N8N_WEBHOOK_URL="",
        )
        subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"], cwd=root / "backend", env=env, check=True
        )
        if not otp:
            subprocess.run(
                [sys.executable, "-c", "from app.seed import seed; seed()"],
                cwd=root / "backend",
                env=env,
                stdout=subprocess.DEVNULL,
                check=True,
            )
        api = subprocess.Popen(
            [
                sys.executable,
                "-m",
                "uvicorn",
                "app.main:app",
                "--host",
                "127.0.0.1",
                "--port",
                str(port),
                "--no-access-log",
            ],
            cwd=root / "backend",
            env=env,
        )
        try:
            for _ in range(150):
                if api.poll() is not None:
                    raise RuntimeError("Test API exited before readiness")
                try:
                    with urlopen(origin + "/api/v1/ready", timeout=1) as response:
                        if response.status == 200:
                            break
                except OSError:
                    time.sleep(0.2)
            else:
                raise RuntimeError("Test API did not become ready")
            return subprocess.call(
                ["node", "node_modules/@playwright/test/cli.js", "test", *sys.argv[1:]],
                cwd=root,
                env=dict(os.environ, TEST_API_ORIGIN=origin, TEST_INBOX=inbox if otp else ""),
            )
        finally:
            api.terminate()
            api.wait(timeout=10)


if __name__ == "__main__":
    with test_inbox() as (inbox, key):
        result = main(inbox, key)
        if not result and not sys.argv[1:]:
            result = main(inbox, key, otp=True)
        sys.exit(result)
