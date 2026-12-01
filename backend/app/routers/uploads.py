"""Self-hosted S3-compatible local object storage for Laptop 3 cloud server."""

from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, Request, Response
from fastapi.responses import FileResponse

from app.core.config import get_settings
from app.core.exceptions import AppError

router = APIRouter(prefix="/uploads/local", tags=["self-hosted storage"])

_ALLOWED_CONTENT_TYPES = {
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
}


def _resolve_safe_path(key: str) -> Path:
    settings = get_settings()
    root = Path(settings.local_uploads_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)
    target = (root / key).resolve()
    if root not in target.parents:
        raise AppError("BAD_REQUEST", "Invalid upload key path", status_code=400)
    return target


@router.put("/{key:path}")
async def put_local_object(key: str, request: Request) -> dict[str, str]:
    """Store an uploaded image on Laptop 3 disk (replaces S3 presigned PUT)."""
    content_type = request.headers.get("content-type", "application/octet-stream").split(";")[0]
    if content_type not in _ALLOWED_CONTENT_TYPES:
        raise AppError("BAD_REQUEST", "Only image uploads are allowed", status_code=400)

    body = await request.body()
    if len(body) > 5 * 1024 * 1024:
        raise AppError("BAD_REQUEST", "File exceeds 5 MB limit", status_code=400)

    target = _resolve_safe_path(key)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(body)
    return {"status": "stored", "key": key}


@router.get("/{key:path}")
async def get_local_object(key: str) -> Response:
    """Serve a stored image from Laptop 3 disk (replaces S3 presigned GET)."""
    target = _resolve_safe_path(key)
    if not target.is_file():
        raise AppError("NOT_FOUND", "Uploaded object not found", status_code=404)
    return FileResponse(target)
