import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import AppError
from app.core.security import require_roles
from app.db.session import get_db
from app.models.enums import SiteType, UserRole
from app.models.tables import User
from app.schemas.sites import SiteCreate, SiteOut

router = APIRouter(prefix="/sites", tags=["sites"])


@router.post("", response_model=SiteOut, status_code=status.HTTP_201_CREATED)
async def create_site(
    body: SiteCreate,
    user: User = Depends(require_roles(UserRole.GENERATOR, UserRole.ADMIN, UserRole.SUPER_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> SiteOut:
    if body.site_type == SiteType.SOCIETY_FLAT and not body.flat_number:
        raise AppError(
            "BAD_REQUEST", "flat_number is required when site_type is society_flat", 400
        )

    site_id = uuid.uuid4()
    res = await db.execute(
        text("""
        INSERT INTO pickup_sites
          (id, owner_id, site_type, name, society_name, wing, flat_number,
           address, google_place_id, location, zone_id)
        SELECT
          :id, :owner_id, CAST(:site_type AS site_type), :name, :society_name, :wing, :flat_number,
          :address, :google_place_id,
          ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography,
          (SELECT z.id FROM zones z
           WHERE ST_Covers(z.boundary, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography)
           LIMIT 1)
        RETURNING id, owner_id, site_type, name, society_name, wing, flat_number,
                  address, google_place_id,
                  ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng,
                  zone_id, is_active, created_at
        """),
        {
            "id": site_id,
            "owner_id": user.id,
            "site_type": body.site_type.value,
            "name": body.name,
            "society_name": body.society_name,
            "wing": body.wing,
            "flat_number": body.flat_number,
            "address": body.address,
            "google_place_id": body.google_place_id,
            "lng": body.lng,
            "lat": body.lat,
        },
    )
    row = res.mappings().one()
    await db.commit()
    return SiteOut(**dict(row))


@router.get("", response_model=list[SiteOut])
async def list_my_sites(
    user: User = Depends(require_roles(UserRole.GENERATOR, UserRole.ADMIN, UserRole.SUPER_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[SiteOut]:
    res = await db.execute(
        text("""
        SELECT id, owner_id, site_type, name, society_name, wing, flat_number,
               address, google_place_id,
               ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng,
               zone_id, is_active, created_at
        FROM pickup_sites
        WHERE owner_id = :owner_id AND is_active = true
        ORDER BY created_at DESC
        """),
        {"owner_id": user.id},
    )
    return [SiteOut(**dict(r)) for r in res.mappings().all()]


@router.delete("/{site_id}", status_code=status.HTTP_204_NO_CONTENT)
async def deactivate_site(
    site_id: uuid.UUID,
    user: User = Depends(require_roles(UserRole.GENERATOR, UserRole.ADMIN, UserRole.SUPER_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> None:
    res = await db.execute(
        text("""
        UPDATE pickup_sites
        SET is_active = false
        WHERE id = :site_id AND owner_id = :owner_id
        RETURNING id
        """),
        {"site_id": site_id, "owner_id": user.id},
    )
    if res.first() is None:
        raise AppError("NOT_FOUND", "Site not found", status_code=404)
    await db.commit()
