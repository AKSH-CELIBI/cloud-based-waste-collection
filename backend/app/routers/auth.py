import uuid

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import desc, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import create_local_jwt, get_current_user, require_roles, sync_cognito_group
from app.db.session import get_db
from app.models.enums import AccountStatus, UserRole
from app.models.tables import AuditLog, Fleet, User
from app.schemas.auth import (
    AuditLogOut,
    DevTokenRequest,
    DevTokenResponse,
    RegisterRequest,
    RoleGrantRequest,
    UserOut,
    UserUpdate,
)
from app.services.audit import record_audit

router = APIRouter(tags=["auth & admin"])


@router.post("/auth/dev-token", response_model=DevTokenResponse)
async def issue_dev_token(
    body: DevTokenRequest,
    db: AsyncSession = Depends(get_db),
) -> DevTokenResponse:
    settings = get_settings()
    if settings.auth_mode != "local_dev":
        raise AppError(
            "FORBIDDEN", "Dev token endpoint disabled outside local_dev", status_code=403
        )

    res = await db.execute(select(User).where(User.email.ilike(body.email)))
    user = res.scalar_one_or_none()
    if user is None:
        raise AppError("NOT_FOUND", "User not found", status_code=404)

    token = create_local_jwt(sub=user.cognito_sub, role=user.role.value, email=user.email)
    return DevTokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.get("/auth/fleets")
async def list_public_fleets(db: AsyncSession = Depends(get_db)) -> list[dict[str, str]]:
    res = await db.execute(select(Fleet).where(Fleet.status == AccountStatus.ACTIVE))
    return [{"id": str(f.id), "name": f.name} for f in res.scalars().all()]


@router.post("/auth/register", response_model=DevTokenResponse, status_code=201)
async def register_account(
    body: RegisterRequest,
    db: AsyncSession = Depends(get_db),
) -> DevTokenResponse:
    if body.role in (UserRole.SUPER_ADMIN, UserRole.ADMIN):
        raise AppError(
            "FORBIDDEN",
            "Cannot self-register as admin or super_admin",
            status_code=403,
        )

    existing = await db.execute(select(User).where(User.email.ilike(body.email)))
    if existing.scalar_one_or_none() is not None:
        raise AppError("CONFLICT", "An account with this email already exists", status_code=409)

    if body.role in (UserRole.FLEET_MANAGER, UserRole.DRIVER) and body.fleet_id is None:
        raise AppError(
            "BAD_REQUEST",
            "Please select a fleet for driver or fleet_manager accounts",
            status_code=400,
        )

    fleet_id = body.fleet_id if body.role in (UserRole.FLEET_MANAGER, UserRole.DRIVER) else None
    sub = f"local-{uuid.uuid4()}"
    user = User(
        cognito_sub=sub,
        email=str(body.email).lower(),
        full_name=body.full_name.strip(),
        phone=body.phone,
        whatsapp_number=body.whatsapp_number or body.phone,
        role=body.role,
        status=AccountStatus.ACTIVE,
        fleet_id=fleet_id,
    )
    db.add(user)
    await db.flush()
    await record_audit(
        db=db,
        actor_id=user.id,
        action="user.register",
        target_id=user.id,
        details={"role": user.role.value, "email": user.email},
    )
    await db.commit()
    await db.refresh(user)

    token = create_local_jwt(sub=user.cognito_sub, role=user.role.value, email=user.email)
    return DevTokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
async def get_me(user: User = Depends(get_current_user)) -> UserOut:
    return UserOut.model_validate(user)


@router.patch("/me", response_model=UserOut)
async def update_me(
    body: UserUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    if body.full_name is not None:
        user.full_name = body.full_name
    if body.phone is not None:
        user.phone = body.phone
    if body.whatsapp_number is not None:
        user.whatsapp_number = body.whatsapp_number
    await db.commit()
    await db.refresh(user)
    return UserOut.model_validate(user)


@router.get("/admin/users", response_model=list[UserOut])
async def list_users(
    page: int = Query(default=1, ge=1),
    size: int = Query(default=20, ge=1, le=100),
    _admin: User = Depends(require_roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[UserOut]:
    res = await db.execute(
        select(User).order_by(User.created_at.desc()).offset((page - 1) * size).limit(size)
    )
    return [UserOut.model_validate(u) for u in res.scalars().all()]


@router.post("/admin/users/{user_id}/role", response_model=UserOut)
async def grant_role(
    user_id: uuid.UUID,
    body: RoleGrantRequest,
    actor: User = Depends(require_roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    if body.role in (UserRole.SUPER_ADMIN, UserRole.ADMIN) and actor.role != UserRole.SUPER_ADMIN:
        raise AppError(
            "FORBIDDEN",
            "Only super_admin can grant admin or super_admin roles",
            status_code=403,
        )

    if body.role in (UserRole.FLEET_MANAGER, UserRole.DRIVER) and body.fleet_id is None:
        raise AppError("BAD_REQUEST", "fleet_id is required for fleet_manager or driver", 400)
    if body.role not in (UserRole.FLEET_MANAGER, UserRole.DRIVER) and body.fleet_id is not None:
        raise AppError("BAD_REQUEST", "fleet_id must be null for non-fleet roles", 400)

    res = await db.execute(select(User).where(User.id == user_id))
    target = res.scalar_one_or_none()
    if target is None:
        raise AppError("NOT_FOUND", "Target user not found", status_code=404)

    old_role = target.role.value
    target.role = body.role
    target.fleet_id = body.fleet_id

    await record_audit(
        db=db,
        actor_id=actor.id,
        action="role.grant",
        target_id=target.id,
        details={"from_role": old_role, "to_role": body.role.value, "fleet_id": str(body.fleet_id)},
    )
    await db.commit()
    await db.refresh(target)
    sync_cognito_group(target.cognito_sub, body.role)
    return UserOut.model_validate(target)


@router.get("/admin/audit", response_model=list[AuditLogOut])
async def list_audit_logs(
    page: int = Query(default=1, ge=1),
    size: int = Query(default=50, ge=1, le=100),
    _admin: User = Depends(require_roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[AuditLogOut]:
    res = await db.execute(
        select(AuditLog).order_by(desc(AuditLog.created_at)).offset((page - 1) * size).limit(size)
    )
    return [AuditLogOut.model_validate(a) for a in res.scalars().all()]


class UserStatusUpdate(BaseModel):
    status: AccountStatus


@router.post("/admin/users/{user_id}/status", response_model=UserOut)
async def update_user_status(
    user_id: uuid.UUID,
    body: UserStatusUpdate,
    actor: User = Depends(require_roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    """Freeze/block (suspended) or activate any user or dispatcher."""
    if user_id == actor.id:
        raise AppError("BAD_REQUEST", "Cannot change your own account status", 400)

    target = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if target is None:
        raise AppError("NOT_FOUND", "Target user not found", 404)

    if target.role == UserRole.SUPER_ADMIN and actor.role != UserRole.SUPER_ADMIN:
        raise AppError("FORBIDDEN", "Only super_admin can modify a super_admin", 403)

    old_status = target.status.value
    target.status = body.status
    await record_audit(
        db=db,
        actor_id=actor.id,
        action="user.status_update",
        target_id=target.id,
        details={"from_status": old_status, "to_status": body.status.value},
    )
    await db.commit()
    await db.refresh(target)
    return UserOut.model_validate(target)


@router.get("/admin/users/{user_id}/requests")
async def list_user_requests_for_admin(
    user_id: uuid.UUID,
    _admin: User = Depends(require_roles(UserRole.SUPER_ADMIN, UserRole.ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, object]]:
    """List all previous pickup requests for a specific user (Cloud Admin monitoring)."""
    res = await db.execute(
        text("""
        SELECT r.id, r.category::text AS category, r.est_weight_kg, r.status::text AS status,
               r.window_start, r.window_end, r.notes, r.created_at,
               s.name AS site_name, s.address
        FROM pickup_requests r
        JOIN pickup_sites s ON s.id = r.site_id
        WHERE r.requested_by = :user_id
        ORDER BY r.created_at DESC
        LIMIT 100
        """),
        {"user_id": user_id},
    )
    return [dict(row) for row in res.mappings().all()]
