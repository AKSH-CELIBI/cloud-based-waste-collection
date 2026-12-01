"""Self-hosted async queue & worker dispatcher for Laptop 3 (replaces AWS SQS + Lambda)."""

from __future__ import annotations

import asyncio
import json
import logging
import sys
import uuid
from pathlib import Path

import boto3

from app.core.config import get_settings
from app.db.session import AsyncSessionLocal

logger = logging.getLogger(__name__)

_LAMBDAS_DIR = Path(__file__).resolve().parents[3] / "lambdas"
if str(_LAMBDAS_DIR) not in sys.path:
    sys.path.insert(0, str(_LAMBDAS_DIR))


async def _run_local_worker(request_id: uuid.UUID) -> None:
    """Run the request worker in a fresh DB session on Laptop 3."""
    from request_worker.handler import process_submitted_request

    try:
        async with AsyncSessionLocal() as db:
            await process_submitted_request(db, request_id)
    except Exception:
        logger.exception("Self-hosted worker failed for request %s", request_id)


def enqueue_pickup_request(request_id: uuid.UUID) -> bool:
    """Enqueue a submitted pickup request.

    Returns True if dispatched asynchronously to SQS or background task,
    False if caller should process inline (local test/dev).
    """
    settings = get_settings()
    if settings.sqs_queue_url:
        kwargs: dict[str, str] = {"region_name": settings.aws_region}
        if settings.sqs_endpoint_url:
            kwargs["endpoint_url"] = settings.sqs_endpoint_url
        sqs = boto3.client("sqs", **kwargs)
        sqs.send_message(
            QueueUrl=settings.sqs_queue_url,
            MessageBody=json.dumps({"request_id": str(request_id)}),
        )
        return True

    if settings.cloud_mode == "self_hosted" and settings.app_env != "local":
        asyncio.create_task(_run_local_worker(request_id))
        return True

    return False
