import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, EmailStr

from app.models.enums import AccountStatus, UserRole


class UserOut(BaseModel):
    id: uuid.UUID
    email: EmailStr
    full_name: str
    phone: str | None = None
    whatsapp_number: str | None = None
    role: UserRole
    status: AccountStatus
    fleet_id: uuid.UUID | None = None

    model_config = {"from_attributes": True}


class UserUpdate(BaseModel):
    full_name: str | None = None
    phone: str | None = None
    whatsapp_number: str | None = None


class DevTokenRequest(BaseModel):
    email: EmailStr


class RegisterRequest(BaseModel):
    email: EmailStr
    full_name: str
    phone: str | None = None
    whatsapp_number: str | None = None
    role: UserRole = UserRole.GENERATOR
    fleet_id: uuid.UUID | None = None


class DevTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class RoleGrantRequest(BaseModel):
    role: UserRole
    fleet_id: uuid.UUID | None = None


class AuditLogOut(BaseModel):
    id: int
    actor_id: uuid.UUID | None
    action: str
    target_id: uuid.UUID | None
    details: dict[str, Any]
    created_at: datetime

    model_config = {"from_attributes": True}
