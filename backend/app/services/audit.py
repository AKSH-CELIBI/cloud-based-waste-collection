import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.tables import AuditLog


async def record_audit(
    db: AsyncSession,
    actor_id: uuid.UUID | None,
    action: str,
    target_id: uuid.UUID | None = None,
    details: dict[str, Any] | None = None,
) -> None:
    entry = AuditLog(
        actor_id=actor_id,
        action=action,
        target_id=target_id,
        details=details or {},
    )
    db.add(entry)
