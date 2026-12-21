"""Operator-only PostgreSQL dump. Never stage plaintext on disk."""

import hashlib
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory


def capture(file, recipient):
    with subprocess.Popen(
        ["pg_dump", "--no-password", "--format=custom", "--schema=public", "--no-owner", "--no-acl"],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
    ) as dump:
        try:
            subprocess.run(
                ["age", "-r", recipient, "-o", str(file)],
                stdin=dump.stdout,
                stderr=subprocess.DEVNULL,
                check=True,
            )
        finally:
            dump.stdout.close()
        if dump.wait() or not file.stat().st_size:
            raise RuntimeError("Snapshot failed")


def backup(env, client_factory, writer=capture):
    bucket = env["BACKUP_BUCKET"].strip()
    recipient = env["BACKUP_AGE_RECIPIENT"].strip()
    stage = env["ENV"]
    if (
        stage not in ("staging", "production")
        or not bucket
        or not recipient.startswith("age1")
        or not env.get("PGSERVICE")
        or bucket in {env.get("S3_BUCKET_PRIVATE"), env.get("EVIDENCE_S3_BUCKET")}
    ):
        raise ValueError("Invalid backup configuration")
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    key = f"{stage}/{stamp}.dump.age"
    with TemporaryDirectory() as folder:
        target = Path(folder) / "snapshot.age"
        writer(target, recipient)
        with target.open("rb") as stream:
            checksum = hashlib.file_digest(stream, "sha256").hexdigest()
        client = client_factory()
        client.upload_file(str(target), bucket, key)
        if client.head_object(Bucket=bucket, Key=key)["ContentLength"] != target.stat().st_size:
            raise RuntimeError("Incomplete upload")
        client.put_object(
            Bucket=bucket,
            Key=key + ".sha256",
            Body=(checksum + "  " + key.split("/")[-1] + "\n").encode("ascii"),
        )
    return key


if __name__ == "__main__":
    try:
        import boto3

        result = backup(os.environ, lambda: boto3.client("s3"))
    except Exception as exc:
        print("backup_failed", type(exc).__name__, file=sys.stderr)
        raise SystemExit(1) from None
    print("backup_complete", result)
