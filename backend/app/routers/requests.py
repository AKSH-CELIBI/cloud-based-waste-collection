import json
import sys
import uuid
from pathlib import Path

import boto3
from fastapi import APIRouter, Depends, Header, Query, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import require_roles
from app.db.session import get_db
from app.models.enums import RequestStatus, UserRole
from app.models.tables import PickupRequest, PickupSite, RequestEvent, User
from app.schemas.requests import RequestCreate, RequestOut, RequestRate
from app.services.transition import transition_request

router = APIRouter(prefix="/requests", tags=["requests"])


def _enqueue_request(request_id: uuid.UUID) -> None:
    settings = get_settings()
    if not settings.sqs_queue_url:
        return
    sqs = boto3.client("sqs", region_name=settings.aws_region)
    sqs.send_message(
        QueueUrl=settings.sqs_queue_url,
        MessageBody=json.dumps({"request_id": str(request_id)}),
    )


@router.post("", response_model=RequestOut, status_code=status.HTTP_202_ACCEPTED)
async def create_request(
    body: RequestCreate,
    idempotency_key: uuid.UUID = Header(..., alias="Idempotency-Key"),
    user: User = Depends(require_roles(UserRole.GENERATOR, UserRole.ADMIN, UserRole.SUPER_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> RequestOut:
    # Idempotency check
    existing = await db.execute(
        select(PickupRequest).where(PickupRequest.idempotency_key == idempotency_key)
    )
    found = existing.scalar_one_or_none()
    if found is not None:
        if found.requested_by != user.id:
            raise AppError("CONFLICT", "Idempotency-Key already used", status_code=409)
        return RequestOut.model_validate(found)

    site_res = await db.execute(
        select(PickupSite).where(
            PickupSite.id == body.site_id,
            PickupSite.owner_id == user.id,
            PickupSite.is_active.is_(True),
        )
    )
    if site_res.scalar_one_or_none() is None:
        raise AppError("NOT_FOUND", "Pickup site not found for user", status_code=404)

    req = PickupRequest(
        site_id=body.site_id,
        requested_by=user.id,
        category=body.category,
        est_weight_kg=body.est_weight_kg,
        window_start=body.window_start,
        window_end=body.window_end,
        status=RequestStatus.SUBMITTED,
        notes=body.notes,
        photo_key=body.photo_key,
        idempotency_key=idempotency_key,
    )
    db.add(req)
    await db.flush()
    db.add(
        RequestEvent(
            request_id=req.id,
            from_status=None,
            to_status=RequestStatus.SUBMITTED,
            actor_id=user.id,
            note="Request submitted",
        )
    )
    await db.commit()
    await db.refresh(req)

    settings = get_settings()
    if settings.sqs_queue_url:
        _enqueue_request(req.id)
    elif settings.app_env == "local":
        # Local dev without SQS: process immediately so Fleet & Notifications see it
        lambdas_dir = Path(__file__).resolve().parents[3] / "lambdas"
        if str(lambdas_dir) not in sys.path:
            sys.path.insert(0, str(lambdas_dir))
        from request_worker.handler import process_submitted_request

        await process_submitted_request(db, req.id)
        await db.refresh(req)

    return RequestOut.model_validate(req)


@router.get("", response_model=list[RequestOut])
async def list_my_requests(
    status_filter: RequestStatus | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    size: int = Query(default=20, ge=1, le=100),
    user: User = Depends(require_roles(UserRole.GENERATOR, UserRole.ADMIN, UserRole.SUPER_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[RequestOut]:
    stmt = select(PickupRequest).where(PickupRequest.requested_by == user.id)
    if status_filter is not None:
        stmt = stmt.where(PickupRequest.status == status_filter)
    stmt = stmt.order_by(desc(PickupRequest.created_at)).offset((page - 1) * size).limit(size)
    res = await db.execute(stmt)
    return [RequestOut.model_validate(r) for r in res.scalars().all()]


@router.get("/{request_id}", response_model=RequestOut)
async def get_request(
    request_id: uuid.UUID,
    user: User = Depends(require_roles(UserRole.GENERATOR, UserRole.ADMIN, UserRole.SUPER_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> RequestOut:
    res = await db.execute(
        select(PickupRequest).where(
            PickupRequest.id == request_id,
            PickupRequest.requested_by == user.id,
        )
    )
    req = res.scalar_one_or_none()
    if req is None:
        raise AppError("NOT_FOUND", "Request not found", status_code=404)
    return RequestOut.model_validate(req)


@router.post("/{request_id}/cancel", response_model=RequestOut)
async def cancel_request(
    request_id: uuid.UUID,
    user: User = Depends(require_roles(UserRole.GENERATOR, UserRole.ADMIN, UserRole.SUPER_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> RequestOut:
    res = await db.execute(
        select(PickupRequest).where(
            PickupRequest.id == request_id,
            PickupRequest.requested_by == user.id,
        )
    )
    req = res.scalar_one_or_none()
    if req is None:
        raise AppError("NOT_FOUND", "Request not found", status_code=404)
    if req.status not in (RequestStatus.SUBMITTED, RequestStatus.QUEUED):
        raise AppError("CONFLICT", f"Cannot cancel request in '{req.status.value}'", 409)

    await transition_request(
        db=db,
        request_id=req.id,
        from_status=req.status,
        to_status=RequestStatus.CANCELLED,
        actor_id=user.id,
        note="Cancelled by generator",
    )
    await db.commit()
    await db.refresh(req)
    return RequestOut.model_validate(req)


@router.post("/{request_id}/verify", response_model=RequestOut)
async def verify_request(
    request_id: uuid.UUID,
    user: User = Depends(require_roles(UserRole.GENERATOR)),
    db: AsyncSession = Depends(get_db),
) -> RequestOut:
    res = await db.execute(
        select(PickupRequest).where(
            PickupRequest.id == request_id,
            PickupRequest.requested_by == user.id,
        )
    )
    req = res.scalar_one_or_none()
    if req is None:
        raise AppError("NOT_FOUND", "Request not found", status_code=404)

    await transition_request(
        db=db,
        request_id=req.id,
        from_status=RequestStatus.COLLECTED,
        to_status=RequestStatus.VERIFIED,
        actor_id=user.id,
        note="Verified by generator",
    )
    await db.commit()
    await db.refresh(req)
    return RequestOut.model_validate(req)


@router.post("/{request_id}/rate", response_model=RequestOut)
async def rate_request(
    request_id: uuid.UUID,
    body: RequestRate,
    user: User = Depends(require_roles(UserRole.GENERATOR)),
    db: AsyncSession = Depends(get_db),
) -> RequestOut:
    res = await db.execute(
        select(PickupRequest).where(
            PickupRequest.id == request_id,
            PickupRequest.requested_by == user.id,
        )
    )
    req = res.scalar_one_or_none()
    if req is None:
        raise AppError("NOT_FOUND", "Request not found", status_code=404)
    if req.status not in (RequestStatus.COLLECTED, RequestStatus.VERIFIED):
        raise AppError("CONFLICT", "Can only rate collected or verified pickups", 409)
    req.rating = body.rating
    await db.commit()
    await db.refresh(req)
    return RequestOut.model_validate(req)
