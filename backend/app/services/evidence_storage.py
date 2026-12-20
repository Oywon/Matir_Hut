"""Private S3-compatible object storage for moderation evidence uploads."""

import os
from app.core.config import settings
from urllib.parse import quote, urlsplit


class EvidenceStorageUnavailable(RuntimeError):
    pass


def _bucket() -> str:
    bucket = os.getenv("EVIDENCE_S3_BUCKET", "").strip()
    if not bucket:
        raise EvidenceStorageUnavailable("Evidence object storage is not configured")
    return bucket


def _client():
    bucket = _bucket()
    endpoint = os.getenv("EVIDENCE_S3_ENDPOINT_URL", "").strip() or None
    access_key = os.getenv("EVIDENCE_S3_ACCESS_KEY_ID", "").strip() or None
    secret_key = os.getenv("EVIDENCE_S3_SECRET_ACCESS_KEY", "").strip() or None
    if bool(access_key) != bool(secret_key):
        raise EvidenceStorageUnavailable("Both S3 access key and secret key must be configured together")
    if endpoint and settings.app_env == "production":
        parsed = urlsplit(endpoint)
        if parsed.scheme != "https" or not parsed.hostname:
            raise EvidenceStorageUnavailable("Production evidence storage endpoints must use HTTPS")
    try:
        import boto3
        from botocore.config import Config

        return boto3.client(
            "s3",
            endpoint_url=endpoint,
            region_name=os.getenv("EVIDENCE_S3_REGION", "us-east-1"),
            aws_access_key_id=access_key,
            aws_secret_access_key=secret_key,
            config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
        ), bucket
    except Exception as error:
        raise EvidenceStorageUnavailable("Could not initialize evidence object storage") from error


def store_evidence_object(*, key: str, body: bytes, content_type: str, sha256: str) -> None:
    client, bucket = _client()
    try:
        client.put_object(
            Bucket=bucket,
            Key=key,
            Body=body,
            ContentType=content_type,
            ServerSideEncryption="AES256",
            Metadata={"sha256": sha256},
        )
    except Exception as error:
        raise EvidenceStorageUnavailable("Evidence upload failed") from error


def delete_evidence_object(key: str) -> None:
    client, bucket = _client()
    try:
        client.delete_object(Bucket=bucket, Key=key)
    except Exception as error:
        raise EvidenceStorageUnavailable("Could not clean up evidence object") from error


def create_evidence_download_url(*, key: str, filename: str, content_type: str, expires_seconds: int = 300) -> str:
    client, bucket = _client()
    disposition = f"attachment; filename*=UTF-8''{quote(filename, safe='')}"
    try:
        return client.generate_presigned_url(
            "get_object",
            Params={
                "Bucket": bucket,
                "Key": key,
                "ResponseContentType": content_type,
                "ResponseContentDisposition": disposition,
            },
            ExpiresIn=expires_seconds,
        )
    except Exception as error:
        raise EvidenceStorageUnavailable("Could not create an evidence download link") from error
