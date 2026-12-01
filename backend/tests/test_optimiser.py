import sys
import uuid
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from pathlib import Path
from zoneinfo import ZoneInfo

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from tests.test_auth_rbac import get_token

LAMBDAS_DIR = Path(__file__).resolve().parents[2] / "lambdas"
if str(LAMBDAS_DIR) not in sys.path:
    sys.path.insert(0, str(LAMBDAS_DIR))

from optimiser.solver import StopInput, VehicleInput, solve_cvrptw  # noqa: E402
from request_worker.handler import process_submitted_request  # noqa: E402


def test_solver_capacity_and_shift() -> None:
    stops = [
        StopInput("r1", 19.0615, 72.8315, Decimal("300.00"), 30, 180),
        StopInput("r2", 19.0265, 72.8390, Decimal("350.00"), 60, 240),
    ]
    vehicles = [VehicleInput("v1", Decimal("500.00")), VehicleInput("v2", Decimal("500.00"))]
    res = solve_cvrptw(19.0178, 72.8478, stops, vehicles)
    assert res.solver_status in ("ROUTING_SUCCESS", "ROUTING_PARTIAL_SUCCESS_LOCAL_OPTIMUM")
    assert len(res.unassigned_request_ids) == 0
    for route in res.routes:
        assert route.total_load_kg <= Decimal("500.00")
        for s in route.stops:
            assert 0 <= s.eta_min <= 360


async def test_optimise_and_confirm_route(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    flat_tok = await get_token(client, "flat.b402@greenwoods.in")
    fm_tok = await get_token(client, "fleet1@mumbaiwaste.in")

    tz = ZoneInfo("Asia/Kolkata")
    service_day = date.today() + timedelta(days=2)
    w_start = datetime.combine(service_day, time(7, 0), tzinfo=tz)
    w_end = datetime.combine(service_day, time(10, 0), tzinfo=tz)

    r = await client.post(
        "/api/v1/requests",
        headers={"Authorization": f"Bearer {flat_tok}", "Idempotency-Key": str(uuid.uuid4())},
        json={
            "site_id": "55555555-5555-5555-5555-555555555502",
            "category": "wet",
            "est_weight_kg": "12.50",
            "window_start": w_start.isoformat(),
            "window_end": w_end.isoformat(),
        },
    )
    assert r.status_code == 202
    req_id = uuid.UUID(r.json()["id"])
    if r.json()["status"] == "submitted":
        assert await process_submitted_request(db_session, req_id) is True

    opt_resp = await client.post(
        "/api/v1/fleet/optimise",
        headers={"Authorization": f"Bearer {fm_tok}"},
        json={"service_date": service_day.isoformat()},
    )
    assert opt_resp.status_code == 200, opt_resp.text
    opt_data = opt_resp.json()
    assert len(opt_data["routes"]) >= 1
    route_id = opt_data["routes"][0]["id"]

    # Confirm route
    conf_resp = await client.post(
        f"/api/v1/routes/{route_id}/confirm",
        headers={"Authorization": f"Bearer {fm_tok}"},
    )
    assert conf_resp.status_code == 200, conf_resp.text
    assert conf_resp.json()["status"] == "confirmed"

    # Double confirm -> 409 Conflict
    conf_again = await client.post(
        f"/api/v1/routes/{route_id}/confirm",
        headers={"Authorization": f"Bearer {fm_tok}"},
    )
    assert conf_again.status_code == 409

    # Live trucks telemetry endpoint
    trucks_resp = await client.get(
        f"/api/v1/fleet/live-trucks?service_date={service_day.isoformat()}",
        headers={"Authorization": f"Bearer {fm_tok}"},
    )
    assert trucks_resp.status_code == 200
    assert len(trucks_resp.json()) >= 1

    # Reroute on simulated roadblock
    reroute_resp = await client.post(
        "/api/v1/fleet/reroute-on-hazard",
        headers={"Authorization": f"Bearer {fm_tok}"},
        json={
            "service_date": service_day.isoformat(),
            "hazard_lat": 19.0450,
            "hazard_lng": 72.8380,
            "hazard_type": "roadblock",
            "rush_hour": True,
        },
    )
    assert reroute_resp.status_code == 200
    assert reroute_resp.json()["recalculated_routes"] >= 1
