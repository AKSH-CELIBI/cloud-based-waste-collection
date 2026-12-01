import sys
import uuid
from datetime import date, datetime, time, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from tests.test_auth_rbac import get_token

LAMBDAS_DIR = Path(__file__).resolve().parents[2] / "lambdas"
if str(LAMBDAS_DIR) not in sys.path:
    sys.path.insert(0, str(LAMBDAS_DIR))

from request_worker.handler import process_submitted_request  # noqa: E402


async def test_driver_workflow_and_admin_analytics(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    flat_tok = await get_token(client, "flat.a101@greenwoods.in")
    fm_tok = await get_token(client, "fleet1@mumbaiwaste.in")
    drv_tok = await get_token(client, "driver1@mumbaiwaste.in")
    admin_tok = await get_token(client, "ops@mumbaiwaste.in")

    tz = ZoneInfo("Asia/Kolkata")
    service_day = date.today() + timedelta(days=5)
    w_start = datetime.combine(service_day, time(8, 0), tzinfo=tz)
    w_end = datetime.combine(service_day, time(11, 0), tzinfo=tz)

    # 1. Flat raises request -> worker queues it
    r = await client.post(
        "/api/v1/requests",
        headers={"Authorization": f"Bearer {flat_tok}", "Idempotency-Key": str(uuid.uuid4())},
        json={
            "site_id": "55555555-5555-5555-5555-555555555501",
            "category": "recyclable",
            "est_weight_kg": "8.00",
            "window_start": w_start.isoformat(),
            "window_end": w_end.isoformat(),
        },
    )
    assert r.status_code == 202
    req_id = uuid.UUID(r.json()["id"])
    if r.json()["status"] == "submitted":
        assert await process_submitted_request(db_session, req_id) is True

    # 2. Fleet optimises, assigns driver1, confirms route
    opt = await client.post(
        "/api/v1/fleet/optimise",
        headers={"Authorization": f"Bearer {fm_tok}"},
        json={"service_date": service_day.isoformat()},
    )
    assert opt.status_code == 200
    route_id = opt.json()["routes"][0]["id"]

    assign = await client.patch(
        f"/api/v1/routes/{route_id}/driver",
        headers={"Authorization": f"Bearer {fm_tok}"},
        json={"driver_id": "33333333-3333-3333-3333-333333333305"},
    )
    assert assign.status_code == 200

    conf = await client.post(
        f"/api/v1/routes/{route_id}/confirm",
        headers={"Authorization": f"Bearer {fm_tok}"},
    )
    assert conf.status_code == 200

    # 3. Driver fetches today's route, starts, arrives, collects
    today_resp = await client.get(
        f"/api/v1/driver/route/today?service_date={service_day.isoformat()}",
        headers={"Authorization": f"Bearer {drv_tok}"},
    )
    assert today_resp.status_code == 200
    stops = today_resp.json()["stops"]
    assert len(stops) >= 1
    stop_id = stops[0]["stop_id"]

    assert (
        await client.post(
            f"/api/v1/driver/routes/{route_id}/start",
            headers={"Authorization": f"Bearer {drv_tok}"},
        )
    ).status_code == 200
    assert (
        await client.post(
            f"/api/v1/driver/stops/{stop_id}/arrive",
            headers={"Authorization": f"Bearer {drv_tok}"},
        )
    ).status_code == 200
    assert (
        await client.post(
            f"/api/v1/driver/stops/{stop_id}/collect",
            headers={"Authorization": f"Bearer {drv_tok}"},
            json={"actual_weight_kg": "7.80", "proof_photo_key": "uploads/demo.jpg"},
        )
    ).status_code == 200

    # 4. Admin analytics & zones
    zones_r = await client.get(
        "/api/v1/admin/zones", headers={"Authorization": f"Bearer {admin_tok}"}
    )
    assert zones_r.status_code == 200
    assert len(zones_r.json()) >= 3

    analytics_r = await client.get(
        "/api/v1/admin/analytics", headers={"Authorization": f"Bearer {admin_tok}"}
    )
    assert analytics_r.status_code == 200
    data = analytics_r.json()
    assert "collected_kg_by_category" in data
    assert "carbon_impact" in data
    assert "truck_utilisation" in data
