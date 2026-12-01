import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import desc, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import AppError
from app.core.security import get_current_user
from app.db.session import get_db
from app.models.enums import NotificationChannel
from app.models.tables import Notification, User
from app.services.notifications import notify_user

router = APIRouter(prefix="/notifications", tags=["notifications"])


class NotificationOut(BaseModel):
    id: uuid.UUID
    request_id: uuid.UUID | None
    channel: NotificationChannel
    title: str
    body: str
    is_read: bool
    delivery_status: str
    external_ref: str | None
    created_at: datetime

    model_config = {"from_attributes": True}


@router.get("", response_model=list[NotificationOut])
async def list_notifications(
    unread_only: bool = Query(default=False),
    limit: int = Query(default=30, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[NotificationOut]:
    stmt = select(Notification).where(Notification.user_id == user.id)
    if unread_only:
        stmt = stmt.where(Notification.is_read.is_(False))
    stmt = stmt.order_by(desc(Notification.created_at)).limit(limit)
    res = await db.execute(stmt)
    return [NotificationOut.model_validate(n) for n in res.scalars().all()]


@router.post("/{notification_id}/read", response_model=NotificationOut)
async def mark_read(
    notification_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> NotificationOut:
    res = await db.execute(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.user_id == user.id,
        )
    )
    notif = res.scalar_one_or_none()
    if notif is None:
        raise AppError("NOT_FOUND", "Notification not found", status_code=404)
    notif.is_read = True
    await db.commit()
    await db.refresh(notif)
    return NotificationOut.model_validate(notif)


@router.post("/read-all")
async def mark_all_read(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    await db.execute(
        update(Notification)
        .where(Notification.user_id == user.id, Notification.is_read.is_(False))
        .values(is_read=True)
    )
    await db.commit()
    return {"status": "ok"}


@router.post("/test-whatsapp")
async def send_test_whatsapp(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str | None]:
    target_number = user.whatsapp_number or user.phone
    if not target_number:
        raise AppError(
            "BAD_REQUEST",
            "Please save a WhatsApp number in your profile first",
            status_code=400,
        )

    created = await notify_user(
        db=db,
        user_id=user.id,
        title="Mumbai Waste WhatsApp Alert Active",
        body=(
            f"Hi {user.full_name}, pickup updates for your Mumbai requests "
            "will be sent to this WhatsApp number."
        ),
        whatsapp_number=target_number,
    )
    await db.commit()
    wa_notif = next((n for n in created if n.channel == NotificationChannel.WHATSAPP), None)
    digits = "".join(ch for ch in target_number if ch.isdigit())
    return {
        "whatsapp_number": target_number,
        "delivery_status": wa_notif.delivery_status if wa_notif else "not_sent",
        "external_ref": wa_notif.external_ref if wa_notif else None,
        "wa_preview_url": f"https://wa.me/{digits}" if digits else None,
    }
