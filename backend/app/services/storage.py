"""
Pluggable video/audio storage backends.

The app talks to storage only through the `StorageBackend` interface below,
never directly to `os.path`/`open()` for uploaded files. That's what makes
swapping local disk for S3 or Azure Blob a config change (STORAGE_BACKEND in
.env) instead of a code change: `get_storage()` reads that setting and
returns the right backend, and every call site (upload, streaming, the AI
pipeline, account deletion) already goes through this interface.

A `Video.file_path` value is an opaque "storage key" as far as callers are
concerned: for the local backend it happens to be a real filesystem path
(kept as-is for backward compatibility with videos uploaded before this
existed); for S3/Azure it's an object key. Nothing outside this module
should assume which.
"""

import os
import shutil
import tempfile
from abc import ABC, abstractmethod
from contextlib import contextmanager

from app.core.config import settings

LOCAL_UPLOAD_DIR = "uploads"


class StorageBackend(ABC):
    """Interface every storage backend implements."""

    @abstractmethod
    def save(self, fileobj, filename: str) -> str:
        """Persist fileobj's contents under filename; return the storage key."""

    @abstractmethod
    def delete(self, key: str) -> None:
        """Remove the object. Should not raise if it's already gone."""

    @abstractmethod
    def exists(self, key: str) -> bool:
        ...

    @contextmanager
    @abstractmethod
    def local_path(self, key: str):
        """
        Yield a real local filesystem path to the object's bytes — the AI
        pipeline (ffmpeg, Whisper) needs one to run against regardless of
        where the file actually lives. Local backend yields the existing
        path directly (no copy); cloud backends download to a temp file and
        clean it up afterwards.
        """

    def stream_url(self, key: str, expires_in: int = 3600):
        """
        Return a temporary URL the browser can stream/download directly from
        (a presigned S3 URL, an Azure SAS URL), or None to signal that the
        caller should proxy-stream the bytes itself instead. Local storage
        has no such URL, so the base implementation returns None; cloud
        backends override this.
        """
        return None


class LocalStorageBackend(StorageBackend):
    """Today's behavior: files live in a folder on this host."""

    def __init__(self, upload_dir: str = LOCAL_UPLOAD_DIR):
        self.upload_dir = upload_dir
        os.makedirs(self.upload_dir, exist_ok=True)

    def save(self, fileobj, filename: str) -> str:
        path = os.path.join(self.upload_dir, filename)
        with open(path, "wb") as out:
            shutil.copyfileobj(fileobj, out)
        return path

    def delete(self, key: str) -> None:
        if key and os.path.exists(key):
            os.remove(key)

    def exists(self, key: str) -> bool:
        return bool(key) and os.path.exists(key)

    @contextmanager
    def local_path(self, key: str):
        yield key


class S3StorageBackend(StorageBackend):
    """AWS S3 (or an S3-compatible service via aws_s3_endpoint_url)."""

    def __init__(self):
        import boto3  # lazy import: only required when this backend is selected

        if not settings.s3_bucket_name:
            raise RuntimeError(
                "STORAGE_BACKEND=s3 but S3_BUCKET_NAME is not set. Add it (and your AWS "
                "credentials) to .env."
            )
        self.bucket = settings.s3_bucket_name
        self._client = boto3.client(
            "s3",
            aws_access_key_id=settings.aws_access_key_id or None,
            aws_secret_access_key=settings.aws_secret_access_key or None,
            region_name=settings.aws_region or None,
            endpoint_url=settings.aws_s3_endpoint_url or None,
        )

    def save(self, fileobj, filename: str) -> str:
        key = f"videos/{filename}"
        self._client.upload_fileobj(fileobj, self.bucket, key)
        return key

    def delete(self, key: str) -> None:
        if not key:
            return
        self._client.delete_object(Bucket=self.bucket, Key=key)

    def exists(self, key: str) -> bool:
        if not key:
            return False
        from botocore.exceptions import ClientError

        try:
            self._client.head_object(Bucket=self.bucket, Key=key)
            return True
        except ClientError:
            return False

    @contextmanager
    def local_path(self, key: str):
        suffix = os.path.splitext(key)[1]
        fd, tmp_path = tempfile.mkstemp(suffix=suffix)
        os.close(fd)
        try:
            self._client.download_file(self.bucket, key, tmp_path)
            yield tmp_path
        finally:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)

    def stream_url(self, key: str, expires_in: int = 3600):
        return self._client.generate_presigned_url(
            "get_object",
            Params={"Bucket": self.bucket, "Key": key},
            ExpiresIn=expires_in,
        )


class AzureBlobStorageBackend(StorageBackend):
    """Azure Blob Storage."""

    def __init__(self):
        from azure.storage.blob import BlobServiceClient  # lazy import

        if not settings.azure_storage_connection_string:
            raise RuntimeError(
                "STORAGE_BACKEND=azure but AZURE_STORAGE_CONNECTION_STRING is not set. "
                "Add it to .env."
            )
        self.container_name = settings.azure_container_name
        self._service_client = BlobServiceClient.from_connection_string(
            settings.azure_storage_connection_string
        )
        self._container_client = self._service_client.get_container_client(self.container_name)
        try:
            self._container_client.create_container()
        except Exception:
            pass  # already exists

    def save(self, fileobj, filename: str) -> str:
        key = f"videos/{filename}"
        self._container_client.upload_blob(key, fileobj, overwrite=True)
        return key

    def delete(self, key: str) -> None:
        if not key:
            return
        try:
            self._container_client.delete_blob(key)
        except Exception:
            pass  # already gone

    def exists(self, key: str) -> bool:
        if not key:
            return False
        return self._container_client.get_blob_client(key).exists()

    @contextmanager
    def local_path(self, key: str):
        suffix = os.path.splitext(key)[1]
        fd, tmp_path = tempfile.mkstemp(suffix=suffix)
        try:
            with os.fdopen(fd, "wb") as f:
                downloader = self._container_client.download_blob(key)
                downloader.readinto(f)
            yield tmp_path
        finally:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)

    def stream_url(self, key: str, expires_in: int = 3600):
        from datetime import datetime, timedelta

        from azure.storage.blob import BlobSasPermissions, generate_blob_sas

        account_key = self._service_client.credential.account_key
        sas_token = generate_blob_sas(
            account_name=self._service_client.account_name,
            container_name=self.container_name,
            blob_name=key,
            account_key=account_key,
            permission=BlobSasPermissions(read=True),
            expiry=datetime.utcnow() + timedelta(seconds=expires_in),
        )
        blob_url = self._container_client.get_blob_client(key).url
        return f"{blob_url}?{sas_token}"


_backend_instance = None


def get_storage() -> StorageBackend:
    """Returns the active storage backend, chosen by settings.storage_backend."""
    global _backend_instance
    if _backend_instance is None:
        backend = (settings.storage_backend or "local").lower()
        if backend == "s3":
            _backend_instance = S3StorageBackend()
        elif backend == "azure":
            _backend_instance = AzureBlobStorageBackend()
        elif backend == "local":
            _backend_instance = LocalStorageBackend()
        else:
            raise RuntimeError(
                f"Unknown STORAGE_BACKEND '{backend}' — expected 'local', 's3', or 'azure'."
            )
    return _backend_instance
