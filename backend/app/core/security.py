from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import boto3
import httpx
from fastapi import Depends, Header
from jose import JWTError, jwt
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.db.session import get_db
from app.models.enums import AccountStatus, UserRole
from app.models.tables import User

_JWKS_CACHE: dict[str, Any] | None = None


async def _get_cognito_jwks() -> dict[str, Any]:
    global _JWKS_CACHE
    if _JWKS_CACHE is not None:
        return _JWKS_CACHE
    settings = get_settings()
    url = (
        f"https://cognito-idp.{settings.aws_region}.amazonaws.com/"
        f"{settings.cognito_user_pool_id}/.well-known/jwks.json"
    )
    async with httpx.AsyncClient(timeout=5.0) as client:
        resp = await client.get(url)
        resp.raise_for_status()
        _JWKS_CACHE = resp.json()
        assert _JWKS_CACHE is not None
        return _JWKS_CACHE


def create_local_jwt(sub: str, role: str, email: str) -> str:
    settings = get_settings()
    now = datetime.now(UTC)
    payload = {
        "sub": sub,
        "email": email,
        "cognito:groups": [role],
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=12)).timestamp()),
    }
    return jwt.encode(payload, settings.local_jwt_secret, algorithm="HS256")


async def _decode_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    try:
        if settings.auth_mode == "local_dev":
            return jwt.decode(token, settings.local_jwt_secret, algorithms=["HS256"])

        jwks = await _get_cognito_jwks()
        header = jwt.get_unverified_header(token)
        key = next((k for k in jwks.get("keys", []) if k["kid"] == header.get("kid")), None)
        if key is None:
            raise AppError("UNAUTHORIZED", "Invalid token key id", status_code=401)
        issuer = (
            f"https://cognito-idp.{settings.aws_region}.amazonaws.com/"
            f"{settings.cognito_user_pool_id}"
        )
        return jwt.decode(
            token,
            key,
            algorithms=["RS256"],
            audience=settings.cognito_app_client_id,
            issuer=issuer,
        )
    except JWTError as exc:
        raise AppError("UNAUTHORIZED", f"Invalid or expired token: {exc}", status_code=401) from exc


async def get_current_user(
    authorization: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> User:
    if not authorization or not authorization.startswith("Bearer "):
        raise AppError("UNAUTHORIZED", "Missing Bearer token", status_code=401)

    token = authorization.removeprefix("Bearer ").strip()
    claims = await _decode_token(token)
    sub = claims.get("sub")
    if not sub:
        raise AppError("UNAUTHORIZED", "Token missing subject", status_code=401)

    result = await db.execute(select(User).where(User.cognito_sub == sub))
    user = result.scalar_one_or_none()
    if user is None:
        raise AppError("UNAUTHORIZED", "User not registered in platform", status_code=401)
    if user.status != AccountStatus.ACTIVE:
        raise AppError("FORBIDDEN", "User account is not active", status_code=403)

    groups: list[str] = claims.get("cognito:groups", [])
    if groups and user.role.value not in groups:
        raise AppError("FORBIDDEN", "Token role does not match user role", status_code=403)
    return user


def require_roles(*allowed_roles: UserRole) -> Callable[..., Any]:
    async def _checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in allowed_roles:
            raise AppError(
                "FORBIDDEN",
                f"Role '{user.role.value}' is not permitted for this action",
                status_code=403,
            )
        return user

    return _checker


def sync_cognito_group(cognito_sub: str, new_role: UserRole) -> None:
    """Sync user's Cognito group when running in cognito mode."""
    settings = get_settings()
    if settings.auth_mode != "cognito" or not settings.cognito_user_pool_id:
        return
    client = boto3.client("cognito-idp", region_name=settings.aws_region)
    for role in UserRole:
        try:
            if role == new_role:
                client.admin_add_user_to_group(
                    UserPoolId=settings.cognito_user_pool_id,
                    Username=cognito_sub,
                    GroupName=role.value,
                )
            else:
                client.admin_remove_user_from_group(
                    UserPoolId=settings.cognito_user_pool_id,
                    Username=cognito_sub,
                    GroupName=role.value,
                )
        except client.exceptions.ResourceNotFoundException:
            continue
