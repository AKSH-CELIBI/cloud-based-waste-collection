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
from app.services.notifications import notify_user
from app.services.transition import transition_request

LAMBDAS_DIR = Path(__file__).resolve().parents[3] / "lambdas"
if str(LAMBDAS_DIR) not in sys.path:
    sys.path.insert(0, str(LAMBDAS_DIR))

from optimiser.solver import StopInput, VehicleInput, solve_cvrptw  # noqa: E402
from optimiser.traffic import get_traffic_corridors  # noqa: E402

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
    traffic_mode: str = "peak"
    avoid_traffic: bool = True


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


@router.get("/fleet/traffic")
async def get_mumbai_traffic(
    mode: str = Query(default="peak", pattern="^(peak|normal)$"),
    _user: User = Depends(
        require_roles(
            UserRole.FLEET_MANAGER, UserRole.DRIVER, UserRole.ADMIN, UserRole.SUPER_ADMIN
        )
    ),
) -> list[dict[str, object]]:
    corridors = get_traffic_corridors(mode)
    return [
        {
            "id": c.id,
            "name": c.name,
            "level": c.level,
            "multiplier": c.multiplier,
            "points": [{"lat": p[0], "lng": p[1]} for p in c.points],
            "center": {"lat": c.center[0], "lng": c.center[1]},
            "radius_m": c.radius_m,
        }
        for c in corridors
    ]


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

    solve = solve_cvrptw(
        settings.depot_lat,
        settings.depot_lng,
        stops_in,
        vehs_in,
        traffic_mode=body.traffic_mode,
        avoid_traffic=body.avoid_traffic,
    )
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


@router.get("/fleet/routes")
async def list_fleet_routes(
    service_date: date = Query(...),
    user: User = Depends(require_roles(UserRole.FLEET_MANAGER)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, object]]:
    res = await db.execute(
        select(Route)
        .join(Vehicle, Vehicle.id == Route.vehicle_id)
        .where(Vehicle.fleet_id == user.fleet_id, Route.service_date == service_date)
        .order_by(Route.created_at.desc())
    )
    routes = res.scalars().all()
    out: list[dict[str, object]] = []
    for r in routes:
        stops_res = await db.execute(
            text("""
            SELECT rs.seq, rs.eta, s.name AS site_name,
                   ST_Y(s.location::geometry) AS lat, ST_X(s.location::geometry) AS lng
            FROM route_stops rs
            JOIN pickup_requests pr ON pr.id = rs.request_id
            JOIN pickup_sites s ON s.id = pr.site_id
            WHERE rs.route_id = :route_id
            ORDER BY rs.seq
            """),
            {"route_id": r.id},
        )
        out.append(
            {
                "id": str(r.id),
                "vehicle_id": str(r.vehicle_id),
                "driver_id": str(r.driver_id) if r.driver_id else None,
                "service_date": r.service_date.isoformat(),
                "status": r.status.value,
                "optimise_job_id": str(r.optimise_job_id),
                "solver_status": r.solver_status,
                "total_distance_m": r.total_distance_m,
                "total_load_kg": str(r.total_load_kg),
                "stops": [dict(s) for s in stops_res.mappings().all()],
            }
        )
    return out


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

    # Notify each flat/generator: In-App first, then WhatsApp
    for row in locked:
        u = (await db.execute(select(User).where(User.id == row["requested_by"]))).scalar_one()
        await notify_user(
            db=db,
            user_id=u.id,
            request_id=row["id"],
            title="Truck Assigned for Today's Pickup",
            body=f"Vehicle {vehicle.registration_no} is assigned for your 06:00-12:00 pickup.",
            whatsapp_number=u.whatsapp_number,
        )

    await db.commit()
    await db.refresh(route)
    return RouteOut.model_validate(route)
