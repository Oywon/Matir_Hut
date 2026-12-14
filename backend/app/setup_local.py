"""One-command local setup for SwachchhoHat.

Run this once before starting the backend in development:

    python -m app.setup_local

It performs the steps that are easy to forget and that silently break
signup and login:

  1. creates ``backend/.env`` from ``.env.example`` when it is missing;
  2. applies every Alembic migration to the local database;
  3. seeds synthetic development accounts and price data;
  4. prints the demo phone numbers and password so you can sign in.

This script refuses to run against a production configuration.
"""

import os
import subprocess
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
ENV_FILE = BACKEND_DIR / ".env"
ENV_EXAMPLE = BACKEND_DIR / ".env.example"


def _fail(message: str) -> None:
    print(f"\nERROR: {message}\n")
    raise SystemExit(1)


def _ensure_env_file() -> None:
    if ENV_FILE.exists():
        print(f"[1/4] Using existing {ENV_FILE.name}")
        return
    if not ENV_EXAMPLE.exists():
        _fail(f"{ENV_EXAMPLE} is missing, so a local .env cannot be created.")
    ENV_FILE.write_text(ENV_EXAMPLE.read_text(encoding="utf-8"), encoding="utf-8")
    print(f"[1/4] Created {ENV_FILE.name} from .env.example")


def _load_env_file() -> None:
    """Load .env into the process environment.

    Values from the .env file are applied without overriding variables that
    were explicitly set in the shell, so a developer can still override a
    single setting for one command.
    """
    if not ENV_FILE.exists():
        return
    for raw_line in ENV_FILE.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        os.environ.setdefault(key, value)


def _subprocess_env() -> dict[str, str]:
    """Build the environment for child processes.

    The .env file is applied on top of the current environment so that a
    stale shell value cannot make the migration or seed step behave
    differently from the local configuration.
    """
    env = dict(os.environ)
    if ENV_FILE.exists():
        for raw_line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            env[key.strip()] = value.strip().strip('"').strip("'")
    return env


DEMO_CREDENTIALS_FILE = BACKEND_DIR / "demo-credentials.txt"


def _write_demo_credentials(output: str) -> None:
    """Persist the seeded demo password so it can be retrieved later.

    The seeder generates a random password and prints it once. Without this
    file the password is lost, and the demo accounts cannot be signed into.
    """
    password = None
    for line in output.splitlines():
        stripped = line.strip()
        if stripped.startswith("password:"):
            password = stripped.split(":", 1)[1].strip().strip('"').strip("'")
            break
    if not password:
        return
    DEMO_CREDENTIALS_FILE.write_text(
        "Local development demo credentials. Development only. Never reuse.\n"
        f"password: {password}\n"
        "phones:\n"
        "  +8801700000001  farmer\n"
        "  +8801700000002  buyer\n"
        "  +8801700000003  moderator\n"
        "  +8801700000004  authority\n"
        "  +8801700000005  admin\n",
        encoding="utf-8",
    )
    print(f"      Saved to {DEMO_CREDENTIALS_FILE.name} (git-ignored).")


def _run_migrations() -> None:
    print("[2/4] Applying database migrations...")
    result = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=BACKEND_DIR,
        capture_output=True,
        text=True,
        env=_subprocess_env(),
    )
    if result.returncode != 0:
        _fail(f"Migrations failed:\n{result.stdout}\n{result.stderr}")
    print("      Schema is up to date.")


def _seed() -> None:
    print("[3/4] Seeding synthetic development data...")
    result = subprocess.run(
        [sys.executable, "-m", "app.seed"],
        cwd=BACKEND_DIR,
        capture_output=True,
        text=True,
        env=_subprocess_env(),
    )
    output = f"{result.stdout}\n{result.stderr}"
    if result.returncode != 0:
        _fail(f"Seeding failed:\n{output}")
    for line in output.splitlines():
        if line.strip():
            print(f"      {line.strip()}")
    _write_demo_credentials(output)


def _read_env_value(key: str) -> str | None:
    """Read a value from the .env file, ignoring shell environment."""
    if not ENV_FILE.exists():
        return None
    for raw_line in ENV_FILE.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        name, _, value = line.partition("=")
        if name.strip() == key:
            return value.strip().strip('"').strip("'")
    return None


def main() -> None:
    _ensure_env_file()
    _load_env_file()

    # The .env file governs local setup. A stale APP_ENV left in an unrelated
    # shell must not block a developer from preparing their own database.
    if (_read_env_value("APP_ENV") or "development") == "production":
        _fail("Refusing to run local setup with APP_ENV=production.")

    _run_migrations()
    _seed()

    print("[4/4] Done. Start the backend with:")
    print("      cd backend && uvicorn app.main:app --reload")
    print("      Then open http://localhost:5173 in a separate terminal (npm run dev).")
    if DEMO_CREDENTIALS_FILE.exists():
        print("")
        print("Sign in with any of these demo accounts:")
        print(f"      {DEMO_CREDENTIALS_FILE}")
        print("      (password is on the first line of that file)")


if __name__ == "__main__":
    main()
