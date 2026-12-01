"""SQS Worker: validates submitted requests, assigns Mumbai zone, transitions to queued,
and sends In-App notification first, then WhatsApp notification.
"""
from __future__ import annotations

import asyncio
import json
import sys
import uuid
from pathlib import Path
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

BACKEND_DIR = Path(__file__).resolve().parents[2] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db.session import AsyncSessionLocal  # noqa: E402
from app.models.enums import RequestStatus  # noqa: E402
from app.models.tables import RequestEvent  # noqa: E402
from app.services.email import send_request_summary_email  # noqa: E402
from app.services.notifications import notify_user  # noqa: E402


async def process_submitted_request(db: AsyncSession, request_id: uuid.UUID) -> bool:
    """Idempotently transition submitted -> queued. Returns True if transitioned."""
    # 1. Ensure site has zone_id from PostGIS ST_Covers
    await db.execute(
        text("""
        UPDATE pickup_sites s
        SET zone_id = z.id
        FROM zones z, pickup_requests r
        WHERE r.id = :request_id
          AND s.id = r.site_id
          AND s.zone_id IS NULL
          AND ST_Covers(z.boundary, s.location)
        """),
        {"request_id": request_id},
    )

    # 2. Idempotent transition submitted -> queued
    res = await db.execute(
        text("""
        UPDATE pickup_requests
        SET status = 'queued'
        WHERE id = :request_id AND status = 'submitted'
        RETURNING id, requested_by, site_id
        """),
        {"request_id": request_id},
    )
    row = res.mappings().first()
    if row is None:
        return False

    db.add(
        RequestEvent(
            request_id=request_id,
            from_status=RequestStatus.SUBMITTED,
            to_status=RequestStatus.QUEUED,
            actor_id=None,
            note="Queued by SQS worker",
        )
    )

    # 3. Fetch generator details + zone_id for notifications
    info = await db.execute(
        text("""
        SELECT u.id AS user_id,
               u.email,
               u.full_name,
               COALESCE(u.whatsapp_number, u.phone) AS whatsapp_number,
               s.name AS site_name,
               s.address,
               s.zone_id,
               r.category::text AS category,
               r.est_weight_kg,
               r.window_start,
               r.window_end,
               r.notes
        FROM users u
        JOIN pickup_requests r ON r.id = :request_id
        JOIN pickup_sites s ON s.id = :site_id
        WHERE u.id = :user_id
        """),
        {"request_id": request_id, "site_id": row["site_id"], "user_id": row["requested_by"]},
    )
    info_row = info.mappings().first()
    if info_row is not None:
        # In-app FIRST, then WhatsApp confirmation
        await notify_user(
            db=db,
            user_id=info_row["user_id"],
            request_id=request_id,
            title="Pickup Request Confirmed & Queued",
            body=(
                f"Confirmed! Your {info_row['category']} waste pickup "
                f"({info_row['est_weight_kg']} kg) for {info_row['site_name']} "
                f"is queued for 06:00-12:00 IST. Ref: #{str(request_id)[:8]}"
            ),
            whatsapp_number=info_row["whatsapp_number"],
        )

        # Send summarised notification to user's Gmail
        await send_request_summary_email(
            to_email=info_row["email"],
            full_name=info_row["full_name"],
            request_id=str(request_id),
            status_label="queued",
            site_name=info_row["site_name"],
            address=info_row["address"],
            category=info_row["category"],
            est_weight_kg=str(info_row["est_weight_kg"]),
            window_start=info_row["window_start"],
            window_end=info_row["window_end"],
            notes=info_row["notes"],
        )

        # Notify fleet managers serving this Mumbai zone (in-app)
        if info_row["zone_id"] is not None:
            fms = await db.execute(
                text("""
                SELECT u.id
                FROM users u
                JOIN fleet_zones fz ON fz.fleet_id = u.fleet_id
                WHERE u.role = 'fleet_manager' AND fz.zone_id = :zone_id
                """),
                {"zone_id": info_row["zone_id"]},
            )
            for fm in fms.mappings().all():
                await notify_user(
                    db=db,
                    user_id=fm["id"],
                    request_id=request_id,
                    title="New Zone Pickup Request",
                    body=f"New queued request from {info_row['site_name']}.",
                    whatsapp_number=None,
                )

    await db.commit()
    return True


async def _handle_records(records: list[dict[str, Any]]) -> dict[str, int]:
    processed = 0
    async with AsyncSessionLocal() as db:
        for record in records:
            body = json.loads(record["body"])
            req_id = uuid.UUID(body["request_id"])
            if await process_submitted_request(db, req_id):
                processed += 1
    return {"processed": processed}


def lambda_handler(event: dict[str, Any], _context: Any) -> dict[str, int]:
    records = event.get("Records", [])
    return asyncio.run(_handle_records(records))
