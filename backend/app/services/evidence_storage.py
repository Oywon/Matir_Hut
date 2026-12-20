"""Private object storage for moderation evidence uploads."""

import hashlib

import os
from app.core.config import settings
from urllib.parse import quote, urlsplit


class EvidenceStorageUnavailable(RuntimeError):
    pass


def use_blob() -> bool:
    provider = os.getenv("STORAGE_PROVIDER") or "s3"
    if provider not in {"s3", "vercel-blob"} or (provider == "vercel-blob" and settings.env == "production"):
        raise EvidenceStorageUnavailable("Unsupported storage provider")
    return provider == "vercel-blob"


def _blob():
    from vercel.blob import sync
    return sync


def read_private_blob(key: str, sha256: str) -> bytes:
    try:
        body = _blob().get_blob(key, access="private").body
        if hashlib.sha256(body).hexdigest() != sha256:
            raise ValueError("Stored object digest mismatch")
        return body
    except Exception as error:
        raise EvidenceStorageUnavailable("Private download failed") from error


def check_storage() -> None:
    if use_blob():
        next(_blob().query_blobs(prefix="case-evidence/", page_size=1), None)
    else:
        client, bucket = _client()
        client.head_bucket(Bucket=bucket)


def _bucket() -> str:
    bucket = (os.getenv("EVIDENCE_S3_BUCKET") or os.getenv("S3_BUCKET_PRIVATE", "")).strip()
    if not bucket:
        raise EvidenceStorageUnavailable("Evidence object storage is not configured")
    return bucket


def _client(*, download: bool = False):
    bucket = _bucket()
    endpoint = os.getenv("EVIDENCE_S3_ENDPOINT_URL") or os.getenv("S3_ENDPOINT") or None
    if download and endpoint == "http://minio:9000" and settings.env == "dev":
        endpoint = "http://localhost:9000"
    access_key = os.getenv("EVIDENCE_S3_ACCESS_KEY_ID") or os.getenv("S3_ACCESS_KEY") or None
    secret_key = os.getenv("EVIDENCE_S3_SECRET_ACCESS_KEY") or os.getenv("S3_SECRET_KEY") or None
    if bool(access_key) != bool(secret_key):
        raise EvidenceStorageUnavailable("Both S3 access key and secret key must be configured together")
    if endpoint and settings.app_env in {"staging", "production"}:
        parsed = urlsplit(endpoint)
        if parsed.scheme != "https" or not parsed.hostname:
            raise EvidenceStorageUnavailable("Production evidence storage endpoints must use HTTPS")
    try:
        import boto3
        from botocore.config import Config

        return boto3.client(
            "s3",
            endpoint_url=endpoint,
            region_name=os.getenv("EVIDENCE_S3_REGION") or os.getenv("S3_REGION", "us-east-1"),
            aws_access_key_id=access_key,
            aws_secret_access_key=secret_key,
            config=Config(signature_version="s3v4", s3={"addressing_style": "path"},
                          connect_timeout=2, read_timeout=4, retries={"max_attempts": 0}),
        ), bucket
    except Exception as error:
        raise EvidenceStorageUnavailable("Could not initialize evidence object storage") from error


def store_evidence_object(*, key: str, body: bytes, content_type: str, sha256: str) -> None:
    try:
        if use_blob():
            _blob().put_blob(key, body, access="private", content_type=content_type)
            return
        client, bucket = _client()
        client.put_object(
            Bucket=bucket,
            Key=key,
            Body=body,
            ContentType=content_type,
            **({} if settings.env == "dev" and os.getenv("S3_ENDPOINT") == "http://minio:9000"
               else {"ServerSideEncryption": "AES256"}),
            Metadata={"sha256": sha256},
        )
    except Exception as error:
        raise EvidenceStorageUnavailable("Evidence upload failed") from error


def delete_evidence_object(key: str) -> None:
    try:
        if use_blob():
            _blob().delete_blob(key)
            return
        client, bucket = _client()
        client.delete_object(Bucket=bucket, Key=key)
    except Exception as error:
        raise EvidenceStorageUnavailable("Could not clean up evidence object") from error


def create_evidence_download_url(*, key: str, filename: str, content_type: str, expires_seconds: int = 300) -> str:
    client, bucket = _client(download=True)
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
