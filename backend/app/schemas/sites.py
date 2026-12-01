import uuid
from datetime import datetime

from pydantic import BaseModel, Field

from app.models.enums import SiteType


class SiteCreate(BaseModel):
    site_type: SiteType
    name: str = Field(min_length=2, max_length=120)
    society_name: str | None = None
    wing: str | None = None
    flat_number: str | None = None
    address: str = Field(min_length=4, max_length=300)
    google_place_id: str | None = None
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class SiteOut(BaseModel):
    id: uuid.UUID
    owner_id: uuid.UUID
    site_type: SiteType
    name: str
    society_name: str | None
    wing: str | None
    flat_number: str | None
    address: str
    google_place_id: str | None
    lat: float
    lng: float
    zone_id: uuid.UUID | None
    is_active: bool
    created_at: datetime
