import uuid

import boto3
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import require_roles
from app.db.session import get_db
from app.models.enums import AccountStatus, UserRole
from app.models.tables import Fleet, User
from app.services.audit import record_audit

router = APIRouter(tags=["admin & uploads"])


class ZoneCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    wkt_polygon: str


class PresignRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=120)
    content_type: str = Field(pattern=r"^image/")


@router.get("/admin/zones")
async def list_zones(
    _user: User = Depends(
        require_roles(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FLEET_MANAGER)
    ),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, object]]:
    res = await db.execute(
        text("""
        SELECT id, name, ST_AsGeoJSON(boundary::geometry)::json AS geojson, created_at
        FROM zones
        ORDER BY name
        """)
    )
    return [dict(r) for r in res.mappings().all()]


@router.post("/admin/zones", status_code=201)
async def create_zone(
    body: ZoneCreate,
    actor: User = Depends(require_roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, object]:
    zid = uuid.uuid4()
    res = await db.execute(
        text("""
        INSERT INTO zones (id, name, boundary)
        VALUES (:id, :name, ST_GeogFromText(:wkt))
        RETURNING id, name, ST_AsGeoJSON(boundary::geometry)::json AS geojson, created_at
        """),
        {"id": zid, "name": body.name, "wkt": body.wkt_polygon},
    )
    row = dict(res.mappings().one())
    await record_audit(db, actor.id, "zone.create", zid, {"name": body.name})
    await db.commit()
    return row


@router.get("/admin/fleets")
async def list_fleets(
    _actor: User = Depends(require_roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, object]]:
    res = await db.execute(select(Fleet).order_by(Fleet.created_at.desc()))
    return [
        {
            "id": str(f.id),
            "name": f.name,
            "contact_phone": f.contact_phone,
            "status": f.status.value,
            "created_at": f.created_at,
        }
        for f in res.scalars().all()
    ]


@router.post("/admin/fleets/{fleet_id}/approve")
async def approve_fleet(
    fleet_id: uuid.UUID,
    actor: User = Depends(require_roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    fleet = (await db.execute(select(Fleet).where(Fleet.id == fleet_id))).scalar_one_or_none()
    if fleet is None:
        raise AppError("NOT_FOUND", "Fleet not found", 404)
    fleet.status = AccountStatus.ACTIVE
    await record_audit(db, actor.id, "fleet.approve", fleet.id, {"name": fleet.name})
    await db.commit()
    return {"status": "active"}


@router.get("/admin/analytics")
async def get_analytics(
    _actor: User = Depends(require_roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> dict[str, object]:
    by_status = (
        await db.execute(
            text("SELECT status::text, count(*) AS cnt FROM pickup_requests GROUP BY status")
        )
    ).mappings().all()
    by_category = (
        await db.execute(
            text("""
            SELECT r.category::text, COALESCE(SUM(rs.actual_weight_kg), 0) AS total_kg
            FROM pickup_requests r
            LEFT JOIN route_stops rs ON rs.request_id = r.id AND rs.completed_at IS NOT NULL
            GROUP BY r.category
            """)
        )
    ).mappings().all()

    # Carbon impact: recyclables ~1.45 kg CO2e/kg, wet composting ~0.45 kg CO2e/kg
    total_collected_kg = 0.0
    co2_saved_kg = 0.0
    for row in by_category:
        kg = float(row["total_kg"])
        total_collected_kg += kg
        if row["category"] in ("dry", "recyclable", "e_waste"):
            co2_saved_kg += kg * 1.45
        elif row["category"] == "wet":
            co2_saved_kg += kg * 0.45
        else:
            co2_saved_kg += kg * 0.25

    # Truck capacity utilisation across latest active/completed routes
    truck_rows = (
        await db.execute(
            text("""
            SELECT v.registration_no,
                   v.capacity_kg,
                   COALESCE(MAX(rt.total_load_kg), 0) AS load_kg
            FROM vehicles v
            LEFT JOIN routes rt ON rt.vehicle_id = v.id
              AND rt.status IN ('confirmed', 'in_progress', 'completed')
            GROUP BY v.id, v.registration_no, v.capacity_kg
            ORDER BY v.registration_no
            """)
        )
    ).mappings().all()

    truck_utilisation = []
    for tr in truck_rows:
        cap = float(tr["capacity_kg"])
        load = float(tr["load_kg"])
        pct = round(min(100.0, (load / cap) * 100.0), 1) if cap > 0 else 0.0
        truck_utilisation.append(
            {
                "registration_no": tr["registration_no"],
                "capacity_kg": cap,
                "load_kg": load,
                "utilisation_pct": pct,
            }
        )

    avg_util = (
        round(sum(t["utilisation_pct"] for t in truck_utilisation) / len(truck_utilisation), 1)
        if truck_utilisation
        else 0.0
    )

    return {
        "requests_by_status": [dict(r) for r in by_status],
        "collected_kg_by_category": [dict(r) for r in by_category],
        "carbon_impact": {
            "total_collected_kg": round(total_collected_kg, 2),
            "estimated_co2_saved_kg": round(co2_saved_kg, 2),
            "avg_fleet_utilisation_pct": avg_util,
        },
        "truck_utilisation": truck_utilisation,
    }


@router.post("/uploads/presign")
async def presign_upload(
    body: PresignRequest,
    user: User = Depends(require_roles(UserRole.GENERATOR, UserRole.DRIVER)),
) -> dict[str, str]:
    settings = get_settings()
    key = f"uploads/{user.id}/{uuid.uuid4()}-{body.filename}"
    if settings.app_env == "local" or not settings.s3_bucket_name:
        return {"url": f"https://mock-s3.local/{key}", "key": key}

    s3 = boto3.client("s3", region_name=settings.aws_region)
    url = s3.generate_presigned_url(
        "put_object",
        Params={
            "Bucket": settings.s3_bucket_name,
            "Key": key,
            "ContentType": body.content_type,
        },
        ExpiresIn=300,
    )
    return {"url": str(url), "key": key}
