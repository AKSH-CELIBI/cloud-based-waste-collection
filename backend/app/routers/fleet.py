import sys
import uuid
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from pathlib import Path
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import require_roles
from app.db.session import get_db
from app.models.enums import RequestStatus, RouteStatus, UserRole, VehicleStatus
from app.models.tables import Route, RouteStop, User, Vehicle
from app.services.email import send_request_summary_email
from app.services.notifications import notify_user
from app.services.transition import transition_request

LAMBDAS_DIR = Path(__file__).resolve().parents[3] / "lambdas"
if str(LAMBDAS_DIR) not in sys.path:
    sys.path.insert(0, str(LAMBDAS_DIR))

from optimiser.solver import HazardInput, StopInput, VehicleInput, solve_cvrptw  # noqa: E402

router = APIRouter(tags=["fleet & routes"])


class VehicleCreate(BaseModel):
    registration_no: str = Field(min_length=4, max_length=32)
    capacity_kg: Decimal = Field(gt=Decimal("0"))


class VehicleOut(BaseModel):
    id: uuid.UUID
    fleet_id: uuid.UUID
    registration_no: str
    capacity_kg: Decimal
    status: VehicleStatus

    model_config = {"from_attributes": True}


class OptimiseRequest(BaseModel):
    service_date: date
    vehicle_ids: list[uuid.UUID] | None = None


class RouteStopOut(BaseModel):
    id: uuid.UUID
    request_id: uuid.UUID
    seq: int
    eta: datetime | None
    is_live: bool

    model_config = {"from_attributes": True}


class RouteOut(BaseModel):
    id: uuid.UUID
    vehicle_id: uuid.UUID
    driver_id: uuid.UUID | None
    service_date: date
    status: RouteStatus
    optimise_job_id: uuid.UUID
    solver_status: str | None
    total_distance_m: int | None
    total_load_kg: Decimal

    model_config = {"from_attributes": True}


class OptimiseResponse(BaseModel):
    job_id: uuid.UUID
    solver_status: str
    routes: list[RouteOut]
    unassigned_request_ids: list[str]


class AssignDriverBody(BaseModel):
    driver_id: uuid.UUID


@router.get("/fleet/requests")
async def fleet_queued_requests(
    service_date: date = Query(...),
    user: User = Depends(require_roles(UserRole.FLEET_MANAGER)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, object]]:
    tz = ZoneInfo(get_settings().timezone)
    day_start = datetime.combine(service_date, time(0, 0), tzinfo=tz)
    day_end = day_start + timedelta(days=1)

    res = await db.execute(
        text("""
        SELECT r.id, r.category, r.est_weight_kg, r.window_start, r.window_end,
               s.name AS site_name, s.site_type, s.wing, s.flat_number, s.address,
               ST_Y(s.location::geometry) AS lat, ST_X(s.location::geometry) AS lng
        FROM pickup_requests r
        JOIN pickup_sites s ON s.id = r.site_id
        JOIN fleet_zones fz ON fz.zone_id = s.zone_id
        WHERE fz.fleet_id = :fleet_id
          AND r.status = 'queued'
          AND r.window_start < :day_end
          AND r.window_end > :day_start
        ORDER BY r.window_start
        """),
        {"fleet_id": user.fleet_id, "day_start": day_start, "day_end": day_end},
    )
    return [dict(r) for r in res.mappings().all()]


@router.get("/fleet/vehicles", response_model=list[VehicleOut])
async def list_vehicles(
    user: User = Depends(require_roles(UserRole.FLEET_MANAGER)),
    db: AsyncSession = Depends(get_db),
) -> list[VehicleOut]:
    res = await db.execute(select(Vehicle).where(Vehicle.fleet_id == user.fleet_id))
    return [VehicleOut.model_validate(v) for v in res.scalars().all()]


@router.post("/fleet/vehicles", response_model=VehicleOut, status_code=status.HTTP_201_CREATED)
async def create_vehicle(
    body: VehicleCreate,
    user: User = Depends(require_roles(UserRole.FLEET_MANAGER)),
    db: AsyncSession = Depends(get_db),
) -> VehicleOut:
    assert user.fleet_id is not None
    veh = Vehicle(
        fleet_id=user.fleet_id,
        registration_no=body.registration_no,
        capacity_kg=body.capacity_kg,
    )
    db.add(veh)
    await db.commit()
    await db.refresh(veh)
    return VehicleOut.model_validate(veh)


@router.get("/fleet/drivers")
async def list_drivers(
    user: User = Depends(require_roles(UserRole.FLEET_MANAGER)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, object]]:
    res = await db.execute(
        select(User.id, User.full_name, User.phone, User.email)
        .where(User.fleet_id == user.fleet_id, User.role == UserRole.DRIVER)
    )
    return [dict(r) for r in res.mappings().all()]


@router.post("/fleet/optimise", response_model=OptimiseResponse)
async def run_optimise(
    body: OptimiseRequest,
    user: User = Depends(require_roles(UserRole.FLEET_MANAGER)),
    db: AsyncSession = Depends(get_db),
) -> OptimiseResponse:
    settings = get_settings()
    tz = ZoneInfo(settings.timezone)
    shift_start = datetime.combine(
        body.service_date, time(settings.shift_start_hour, 0), tzinfo=tz
    )
    day_start = datetime.combine(body.service_date, time(0, 0), tzinfo=tz)
    day_end = day_start + timedelta(days=1)

    req_rows = (
        await db.execute(
            text("""
            SELECT r.id, r.est_weight_kg, r.window_start, r.window_end,
                   ST_Y(s.location::geometry) AS lat, ST_X(s.location::geometry) AS lng
            FROM pickup_requests r
            JOIN pickup_sites s ON s.id = r.site_id
            JOIN fleet_zones fz ON fz.zone_id = s.zone_id
            WHERE fz.fleet_id = :fleet_id
              AND r.status = 'queued'
              AND r.window_start < :day_end
              AND r.window_end > :day_start
            """),
            {"fleet_id": user.fleet_id, "day_start": day_start, "day_end": day_end},
        )
    ).mappings().all()

    veh_stmt = select(Vehicle).where(
        Vehicle.fleet_id == user.fleet_id, Vehicle.status == VehicleStatus.AVAILABLE
    )
    if body.vehicle_ids:
        veh_stmt = veh_stmt.where(Vehicle.id.in_(body.vehicle_ids))
    vehicles = (await db.execute(veh_stmt)).scalars().all()

    stops_in = [
        StopInput(
            request_id=str(r["id"]),
            lat=float(r["lat"]),
            lng=float(r["lng"]),
            demand_kg=Decimal(str(r["est_weight_kg"])),
            window_start_min=max(0, int((r["window_start"] - shift_start).total_seconds() // 60)),
            window_end_min=min(360, int((r["window_end"] - shift_start).total_seconds() // 60)),
        )
        for r in req_rows
    ]
    vehs_in = [VehicleInput(vehicle_id=str(v.id), capacity_kg=v.capacity_kg) for v in vehicles]

    solve = solve_cvrptw(settings.depot_lat, settings.depot_lng, stops_in, vehs_in)
    job_id = uuid.uuid4()
    created_routes: list[Route] = []

    for pr in solve.routes:
        route = Route(
            vehicle_id=uuid.UUID(pr.vehicle_id),
            service_date=body.service_date,
            status=RouteStatus.DRAFT,
            optimise_job_id=job_id,
            solver_status=solve.solver_status,
            total_distance_m=pr.total_distance_m,
            total_load_kg=pr.total_load_kg,
            created_by=user.id,
        )
        db.add(route)
        await db.flush()
        for ps in pr.stops:
            db.add(
                RouteStop(
                    route_id=route.id,
                    request_id=uuid.UUID(ps.request_id),
                    seq=ps.seq,
                    eta=shift_start + timedelta(minutes=ps.eta_min),
                    is_live=False,
                )
            )
        created_routes.append(route)

    await db.commit()
    for r in created_routes:
        await db.refresh(r)

    return OptimiseResponse(
        job_id=job_id,
        solver_status=solve.solver_status,
        routes=[RouteOut.model_validate(r) for r in created_routes],
        unassigned_request_ids=solve.unassigned_request_ids,
    )


@router.get("/fleet/routes", response_model=list[RouteOut])
async def list_fleet_routes(
    service_date: date = Query(...),
    user: User = Depends(require_roles(UserRole.FLEET_MANAGER)),
    db: AsyncSession = Depends(get_db),
) -> list[RouteOut]:
    res = await db.execute(
        select(Route)
        .join(Vehicle, Vehicle.id == Route.vehicle_id)
        .where(Vehicle.fleet_id == user.fleet_id, Route.service_date == service_date)
        .order_by(Route.created_at.desc())
    )
    return [RouteOut.model_validate(r) for r in res.scalars().all()]


@router.patch("/routes/{route_id}/driver", response_model=RouteOut)
async def assign_driver(
    route_id: uuid.UUID,
    body: AssignDriverBody,
    user: User = Depends(require_roles(UserRole.FLEET_MANAGER)),
    db: AsyncSession = Depends(get_db),
) -> RouteOut:
    route = (
        await db.execute(
            select(Route)
            .join(Vehicle, Vehicle.id == Route.vehicle_id)
            .where(Route.id == route_id, Vehicle.fleet_id == user.fleet_id)
        )
    ).scalar_one_or_none()
    if route is None:
        raise AppError("NOT_FOUND", "Route not found", 404)

    drv = (
        await db.execute(
            select(User).where(
                User.id == body.driver_id,
                User.fleet_id == user.fleet_id,
                User.role == UserRole.DRIVER,
            )
        )
    ).scalar_one_or_none()
    if drv is None:
        raise AppError("NOT_FOUND", "Driver not found in fleet", 404)

    route.driver_id = drv.id
    await db.commit()
    await db.refresh(route)
    return RouteOut.model_validate(route)


@router.post("/routes/{route_id}/confirm", response_model=RouteOut)
async def confirm_route(
    route_id: uuid.UUID,
    user: User = Depends(require_roles(UserRole.FLEET_MANAGER)),
    db: AsyncSession = Depends(get_db),
) -> RouteOut:
    route_row = (
        await db.execute(
            select(Route, Vehicle)
            .join(Vehicle, Vehicle.id == Route.vehicle_id)
            .where(Route.id == route_id, Vehicle.fleet_id == user.fleet_id)
        )
    ).first()
    if route_row is None:
        raise AppError("NOT_FOUND", "Route not found", 404)
    route, vehicle = route_row
    if route.status != RouteStatus.DRAFT:
        raise AppError("CONFLICT", f"Route is '{route.status.value}', expected 'draft'", 409)

    stops = (
        await db.execute(select(RouteStop).where(RouteStop.route_id == route.id))
    ).scalars().all()
    if not stops:
        raise AppError("BAD_REQUEST", "Route has no stops", 400)

    # Lock requests with FOR UPDATE SKIP LOCKED
    locked = (
        await db.execute(
            text("""
            SELECT r.id, r.est_weight_kg, r.status, r.requested_by
            FROM pickup_requests r
            JOIN route_stops rs ON rs.request_id = r.id
            WHERE rs.route_id = :route_id
            FOR UPDATE OF r SKIP LOCKED
            """),
            {"route_id": route.id},
        )
    ).mappings().all()

    if len(locked) != len(stops):
        raise AppError("CONFLICT", "Some requests are locked by another route", 409)
    if any(row["status"] != RequestStatus.QUEUED.value for row in locked):
        raise AppError("CONFLICT", "One or more requests are no longer queued", 409)

    total_kg = sum((Decimal(str(r["est_weight_kg"])) for r in locked), Decimal("0"))
    if total_kg > vehicle.capacity_kg:
        raise AppError("CONFLICT", "Total load exceeds vehicle capacity", 409)

    for row in locked:
        await transition_request(
            db=db,
            request_id=row["id"],
            from_status=RequestStatus.QUEUED,
            to_status=RequestStatus.ASSIGNED,
            actor_id=user.id,
            note=f"Assigned to vehicle {vehicle.registration_no}",
        )

    await db.execute(
        text("UPDATE route_stops SET is_live = true WHERE route_id = :route_id"),
        {"route_id": route.id},
    )
    route.status = RouteStatus.CONFIRMED

    # Notify each flat/generator: In-App first, then WhatsApp, then Gmail summary
    driver_user = (
        await db.execute(select(User).where(User.id == route.driver_id))
    ).scalar_one_or_none()
    driver_name = driver_user.full_name if driver_user else "Assigned Driver"

    email_jobs: list[dict[str, object]] = []
    for row in locked:
        u = (await db.execute(select(User).where(User.id == row["requested_by"]))).scalar_one()
        await notify_user(
            db=db,
            user_id=u.id,
            request_id=row["id"],
            title="Truck Assigned for Today's Pickup",
            body=f"Vehicle {vehicle.registration_no} is assigned for your 06:00-12:00 pickup.",
            whatsapp_number=u.whatsapp_number or u.phone,
        )
        req_info = (
            await db.execute(
                text("""
                SELECT r.category::text AS category, r.est_weight_kg,
                       r.window_start, r.window_end,
                       s.name AS site_name, s.address
                FROM pickup_requests r
                JOIN pickup_sites s ON s.id = r.site_id
                WHERE r.id = :req_id
                """),
                {"req_id": row["id"]},
            )
        ).mappings().first()
        if req_info is not None:
            email_jobs.append(
                {
                    "to_email": u.email,
                    "full_name": u.full_name,
                    "request_id": str(row["id"]),
                    "status_label": f"APPROVED & ASSIGNED ({vehicle.registration_no})",
                    "site_name": req_info["site_name"],
                    "address": req_info["address"],
                    "category": req_info["category"],
                    "est_weight_kg": str(req_info["est_weight_kg"]),
                    "window_start": req_info["window_start"],
                    "window_end": req_info["window_end"],
                    "notes": f"Truck {vehicle.registration_no} | Driver: {driver_name}",
                }
            )

    await db.commit()
    for job in email_jobs:
        await send_request_summary_email(**job)  # type: ignore[arg-type]
    await db.refresh(route)
    return RouteOut.model_validate(route)


@router.get("/fleet/live-trucks")
async def get_live_trucks(
    service_date: date | None = Query(default=None),
    user: User = Depends(
        require_roles(UserRole.FLEET_MANAGER, UserRole.ADMIN, UserRole.SUPER_ADMIN)
    ),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, object]]:
    """Return enriched telemetry for waste collection trucks (distinct from civilian traffic)."""
    settings = get_settings()
    tz = ZoneInfo(settings.timezone)
    target_date = service_date or datetime.now(tz).date()

    veh_stmt = select(Vehicle)
    if user.role == UserRole.FLEET_MANAGER:
        veh_stmt = veh_stmt.where(Vehicle.fleet_id == user.fleet_id)
    vehicles = (await db.execute(veh_stmt)).scalars().all()

    results: list[dict[str, object]] = []
    for v in vehicles:
        route = (
            await db.execute(
                select(Route)
                .where(
                    Route.vehicle_id == v.id,
                    Route.service_date == target_date,
                    Route.status.in_(
                        [RouteStatus.DRAFT, RouteStatus.CONFIRMED, RouteStatus.IN_PROGRESS]
                    ),
                )
                .order_by(Route.created_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()

        driver_info: dict[str, str | None] | None = None
        stops_list: list[dict[str, object]] = []
        if route and route.driver_id:
            drv = (
                await db.execute(select(User).where(User.id == route.driver_id))
            ).scalar_one_or_none()
            if drv:
                driver_info = {"id": str(drv.id), "full_name": drv.full_name, "phone": drv.phone}

        if route:
            stop_rows = (
                await db.execute(
                    text("""
                    SELECT rs.id AS stop_id, rs.seq, rs.eta, rs.arrived_at, rs.completed_at,
                           r.id AS request_id, r.category, r.est_weight_kg, r.status,
                           s.name AS site_name, s.address,
                           ST_Y(s.location::geometry) AS lat, ST_X(s.location::geometry) AS lng
                    FROM route_stops rs
                    JOIN pickup_requests r ON r.id = rs.request_id
                    JOIN pickup_sites s ON s.id = r.site_id
                    WHERE rs.route_id = :route_id
                    ORDER BY rs.seq
                    """),
                    {"route_id": route.id},
                )
            ).mappings().all()
            stops_list = [dict(s) for s in stop_rows]

        next_stop = next((s for s in stops_list if s["completed_at"] is None), None)
        cur_lat = float(str(next_stop["lat"])) if next_stop else settings.depot_lat
        cur_lng = float(str(next_stop["lng"])) if next_stop else settings.depot_lng
        load_kg = route.total_load_kg if route else Decimal("0.00")
        remaining_kg = max(Decimal("0.00"), v.capacity_kg - load_kg)

        results.append(
            {
                "vehicle_id": str(v.id),
                "registration_no": v.registration_no,
                "capacity_kg": float(v.capacity_kg),
                "current_load_kg": float(load_kg),
                "remaining_capacity_kg": float(remaining_kg),
                "vehicle_status": v.status.value,
                "route_id": str(route.id) if route else None,
                "route_status": route.status.value if route else "idle",
                "driver": driver_info,
                "current_lat": cur_lat,
                "current_lng": cur_lng,
                "current_destination": next_stop["site_name"] if next_stop else "Dadar Depot",
                "distance_remaining_m": route.total_distance_m if route else 0,
                "eta": next_stop["eta"] if next_stop else None,
                "assigned_stops": stops_list,
            }
        )

    return results


class RerouteHazardBody(BaseModel):
    service_date: date
    hazard_lat: float
    hazard_lng: float
    hazard_type: str = "roadblock"
    rush_hour: bool = True


@router.post("/fleet/reroute-on-hazard")
async def reroute_on_hazard(
    body: RerouteHazardBody,
    user: User = Depends(
        require_roles(UserRole.FLEET_MANAGER, UserRole.ADMIN, UserRole.SUPER_ADMIN)
    ),
    db: AsyncSession = Depends(get_db),
) -> dict[str, object]:
    """Recalculate active waste routes avoiding a simulated accident or roadblock."""
    settings = get_settings()
    tz = ZoneInfo(settings.timezone)
    shift_start = datetime.combine(
        body.service_date, time(settings.shift_start_hour, 0), tzinfo=tz
    )

    route_stmt = (
        select(Route, Vehicle)
        .join(Vehicle, Vehicle.id == Route.vehicle_id)
        .where(
            Route.service_date == body.service_date,
            Route.status.in_([RouteStatus.DRAFT, RouteStatus.CONFIRMED]),
        )
    )
    if user.role == UserRole.FLEET_MANAGER:
        route_stmt = route_stmt.where(Vehicle.fleet_id == user.fleet_id)
    route_rows = (await db.execute(route_stmt)).all()

    if not route_rows:
        return {"recalculated_routes": 0, "routes": []}

    hz = HazardInput(lat=body.hazard_lat, lng=body.hazard_lng, radius_m=550.0, penalty_factor=3.0)
    updated_summary: list[dict[str, object]] = []

    for route, vehicle in route_rows:
        stop_rows = (
            await db.execute(
                text("""
                SELECT rs.id AS stop_id, r.id AS request_id, r.est_weight_kg,
                       r.window_start, r.window_end,
                       ST_Y(s.location::geometry) AS lat, ST_X(s.location::geometry) AS lng
                FROM route_stops rs
                JOIN pickup_requests r ON r.id = rs.request_id
                JOIN pickup_sites s ON s.id = r.site_id
                WHERE rs.route_id = :route_id
                ORDER BY rs.seq
                """),
                {"route_id": route.id},
            )
        ).mappings().all()
        if not stop_rows:
            continue

        stops_in = [
            StopInput(
                request_id=str(r["request_id"]),
                lat=float(r["lat"]),
                lng=float(r["lng"]),
                demand_kg=Decimal(str(r["est_weight_kg"])),
                window_start_min=max(
                    0, int((r["window_start"] - shift_start).total_seconds() // 60)
                ),
                window_end_min=min(
                    360, int((r["window_end"] - shift_start).total_seconds() // 60)
                ),
            )
            for r in stop_rows
        ]
        solve = solve_cvrptw(
            settings.depot_lat,
            settings.depot_lng,
            stops_in,
            [VehicleInput(vehicle_id=str(vehicle.id), capacity_kg=vehicle.capacity_kg)],
            hazards=[hz],
            rush_hour=body.rush_hour,
        )
        if solve.routes:
            pr = solve.routes[0]
            route.total_distance_m = pr.total_distance_m
            route.solver_status = f"{solve.solver_status}:REROUTED_{body.hazard_type.upper()}"
            for ps in pr.stops:
                await db.execute(
                    text("""
                    UPDATE route_stops
                    SET seq = :seq, eta = :eta
                    WHERE route_id = :route_id AND request_id = :request_id
                    """),
                    {
                        "seq": ps.seq,
                        "eta": shift_start + timedelta(minutes=ps.eta_min),
                        "route_id": route.id,
                        "request_id": uuid.UUID(ps.request_id),
                    },
                )
            updated_summary.append(
                {
                    "route_id": str(route.id),
                    "vehicle_id": str(vehicle.id),
                    "total_distance_m": pr.total_distance_m,
                    "solver_status": route.solver_status,
                }
            )

    await db.commit()
    return {"recalculated_routes": len(updated_summary), "routes": updated_summary}
