import uuid

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import AppError
from app.models.enums import RequestStatus
from app.models.tables import RequestEvent


async def transition_request(
    db: AsyncSession,
    request_id: uuid.UUID,
    from_status: RequestStatus,
    to_status: RequestStatus,
    actor_id: uuid.UUID | None,
    note: str | None = None,
) -> None:
    """Atomic, race-safe state transition for pickup_requests."""
    res = await db.execute(
        text("""
        UPDATE pickup_requests
        SET status = CAST(:to_status AS request_status)
        WHERE id = :request_id AND status = CAST(:from_status AS request_status)
        RETURNING id
        """),
        {
            "request_id": request_id,
            "from_status": from_status.value,
            "to_status": to_status.value,
        },
    )
    row = res.first()
    if row is None:
        raise AppError(
            "CONFLICT",
            f"Cannot transition request from '{from_status.value}' to '{to_status.value}'",
            status_code=409,
        )

    db.add(
        RequestEvent(
            request_id=request_id,
            from_status=from_status,
            to_status=to_status,
            actor_id=actor_id,
            note=note,
        )
    )
