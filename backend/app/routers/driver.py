import uuid
from datetime import UTC, date, datetime
from decimal import Decimal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import require_roles
from app.db.session import get_db
from app.models.enums import RequestStatus, RouteStatus, UserRole
from app.models.tables import PickupRequest, Route, RouteStop, User
from app.services.notifications import notify_user
from app.services.transition import transition_request

router = APIRouter(prefix="/driver", tags=["driver"])


class CollectBody(BaseModel):
    actual_weight_kg: Decimal = Field(gt=Decimal("0"), le=Decimal("5000"))
    proof_photo_key: str | None = None


@router.get("/route/today")
async def get_today_route(
    service_date: date | None = Query(default=None),
    user: User = Depends(require_roles(UserRole.DRIVER)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, object]:
    tz = ZoneInfo(get_settings().timezone)
    target_date = service_date or datetime.now(tz).date()

    route = (
        await db.execute(
            select(Route).where(
                Route.driver_id == user.id,
                Route.service_date == target_date,
                Route.status.in_([RouteStatus.CONFIRMED, RouteStatus.IN_PROGRESS]),
            )
        )
    ).scalar_one_or_none()

    if route is None:
        return {"route": None, "stops": []}

    stops = (
        await db.execute(
            text("""
            SELECT rs.id AS stop_id, rs.seq, rs.eta, rs.arrived_at, rs.completed_at,
                   r.id AS request_id, r.category, r.est_weight_kg, r.status,
                   s.name AS site_name, s.wing, s.flat_number, s.address,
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

    return {
        "route": {
            "id": str(route.id),
            "vehicle_id": str(route.vehicle_id),
            "service_date": route.service_date.isoformat(),
            "status": route.status.value,
            "total_distance_m": route.total_distance_m,
            "total_load_kg": str(route.total_load_kg),
        },
        "stops": [dict(s) for s in stops],
    }


@router.post("/routes/{route_id}/start")
async def start_route(
    route_id: uuid.UUID,
    user: User = Depends(require_roles(UserRole.DRIVER)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    route = (
        await db.execute(
            select(Route).where(Route.id == route_id, Route.driver_id == user.id)
        )
    ).scalar_one_or_none()
    if route is None:
        raise AppError("NOT_FOUND", "Route not found for driver", 404)
    if route.status != RouteStatus.CONFIRMED:
        raise AppError("CONFLICT", f"Route is '{route.status.value}'", 409)

    route.status = RouteStatus.IN_PROGRESS
    stops = (
        await db.execute(select(RouteStop).where(RouteStop.route_id == route.id))
    ).scalars().all()
    for s in stops:
        await transition_request(
            db=db,
            request_id=s.request_id,
            from_status=RequestStatus.ASSIGNED,
            to_status=RequestStatus.EN_ROUTE,
            actor_id=user.id,
            note="Driver started route",
        )
        req = (
            await db.execute(select(PickupRequest).where(PickupRequest.id == s.request_id))
        ).scalar_one()
        gen = (await db.execute(select(User).where(User.id == req.requested_by))).scalar_one()
        await notify_user(
            db=db,
            user_id=gen.id,
            request_id=req.id,
            title="Collection Truck En Route",
            body="Your waste collection truck has started its Mumbai shift and is on the way.",
            whatsapp_number=gen.whatsapp_number or gen.phone,
        )

    await db.commit()
    return {"status": "in_progress"}


@router.post("/stops/{stop_id}/arrive")
async def arrive_at_stop(
    stop_id: uuid.UUID,
    user: User = Depends(require_roles(UserRole.DRIVER)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    row = (
        await db.execute(
            select(RouteStop, Route)
            .join(Route, Route.id == RouteStop.route_id)
            .where(RouteStop.id == stop_id, Route.driver_id == user.id)
        )
    ).first()
    if row is None:
        raise AppError("NOT_FOUND", "Stop not found for driver", 404)
    stop, _route = row

    await transition_request(
        db=db,
        request_id=stop.request_id,
        from_status=RequestStatus.EN_ROUTE,
        to_status=RequestStatus.ARRIVED,
        actor_id=user.id,
        note="Driver arrived at site",
    )
    stop.arrived_at = datetime.now(UTC)

    req = (
        await db.execute(select(PickupRequest).where(PickupRequest.id == stop.request_id))
    ).scalar_one()
    gen = (await db.execute(select(User).where(User.id == req.requested_by))).scalar_one()
    await notify_user(
        db=db,
        user_id=gen.id,
        request_id=req.id,
        title="Truck Arrived",
        body="The waste collection truck has arrived at your building/site.",
        whatsapp_number=gen.whatsapp_number,
    )
    await db.commit()
    return {"status": "arrived"}


@router.post("/stops/{stop_id}/collect")
async def collect_stop(
    stop_id: uuid.UUID,
    body: CollectBody,
    user: User = Depends(require_roles(UserRole.DRIVER)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    row = (
        await db.execute(
            select(RouteStop, Route)
            .join(Route, Route.id == RouteStop.route_id)
            .where(RouteStop.id == stop_id, Route.driver_id == user.id)
        )
    ).first()
    if row is None:
        raise AppError("NOT_FOUND", "Stop not found for driver", 404)
    stop, route = row

    await transition_request(
        db=db,
        request_id=stop.request_id,
        from_status=RequestStatus.ARRIVED,
        to_status=RequestStatus.COLLECTED,
        actor_id=user.id,
        note=f"Collected {body.actual_weight_kg} kg",
    )
    stop.completed_at = datetime.now(UTC)
    stop.actual_weight_kg = body.actual_weight_kg
    stop.proof_photo_key = body.proof_photo_key

    # If all stops on route are completed, mark route completed
    remaining = (
        await db.execute(
            select(RouteStop).where(
                RouteStop.route_id == route.id,
                RouteStop.completed_at.is_(None),
                RouteStop.id != stop.id,
            )
        )
    ).scalars().first()
    if remaining is None:
        route.status = RouteStatus.COMPLETED

    req = (
        await db.execute(select(PickupRequest).where(PickupRequest.id == stop.request_id))
    ).scalar_one()
    gen = (await db.execute(select(User).where(User.id == req.requested_by))).scalar_one()
    await notify_user(
        db=db,
        user_id=gen.id,
        request_id=req.id,
        title="Waste Collected",
        body=f"Collected {body.actual_weight_kg} kg. Please verify and rate your pickup.",
        whatsapp_number=gen.whatsapp_number,
    )

    await db.commit()
    return {"status": "collected"}
