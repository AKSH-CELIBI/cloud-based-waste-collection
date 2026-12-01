import sys
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from tests.test_auth_rbac import get_token

LAMBDAS_DIR = Path(__file__).resolve().parents[2] / "lambdas"
if str(LAMBDAS_DIR) not in sys.path:
    sys.path.insert(0, str(LAMBDAS_DIR))

from request_worker.handler import process_submitted_request  # noqa: E402


async def test_worker_and_in_app_before_whatsapp(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    flat_tok = await get_token(client, "flat.a101@greenwoods.in")

    # Submit request for seeded Flat A-101
    now = datetime.now(UTC)
    r = await client.post(
        "/api/v1/requests",
        headers={"Authorization": f"Bearer {flat_tok}", "Idempotency-Key": str(uuid.uuid4())},
        json={
            "site_id": "55555555-5555-5555-5555-555555555501",
            "category": "dry",
            "est_weight_kg": "2.50",
            "window_start": (now + timedelta(hours=1)).isoformat(),
            "window_end": (now + timedelta(hours=2)).isoformat(),
        },
    )
    assert r.status_code == 202
    req_id = uuid.UUID(r.json()["id"])

    # In local mode, POST /requests auto-queues; calling worker again is idempotent (False)
    if r.json()["status"] == "submitted":
        assert await process_submitted_request(db_session, req_id) is True
    assert await process_submitted_request(db_session, req_id) is False

    # Verify notifications: in_app created BEFORE whatsapp
    notif_resp = await client.get(
        "/api/v1/notifications",
        headers={"Authorization": f"Bearer {flat_tok}"},
    )
    assert notif_resp.status_code == 200
    notifs = [n for n in notif_resp.json() if n["request_id"] == str(req_id)]
    channels = [n["channel"] for n in sorted(notifs, key=lambda x: x["created_at"])]
    assert channels == ["in_app", "whatsapp"]

    # Mark in-app notification as read
    in_app_id = next(n["id"] for n in notifs if n["channel"] == "in_app")
    read_resp = await client.post(
        f"/api/v1/notifications/{in_app_id}/read",
        headers={"Authorization": f"Bearer {flat_tok}"},
    )
    assert read_resp.status_code == 200
    assert read_resp.json()["is_read"] is True

    # Test WhatsApp notification endpoint
    wa_resp = await client.post(
        "/api/v1/notifications/test-whatsapp",
        headers={"Authorization": f"Bearer {flat_tok}"},
    )
    assert wa_resp.status_code == 200
    assert wa_resp.json()["delivery_status"] in ("mock_sent", "sent")
    assert wa_resp.json()["whatsapp_number"]
