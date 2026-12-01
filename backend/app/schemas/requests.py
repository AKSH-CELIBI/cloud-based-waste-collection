import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field, model_validator

from app.models.enums import RequestStatus, WasteCategory


class RequestCreate(BaseModel):
    site_id: uuid.UUID
    category: WasteCategory
    est_weight_kg: Decimal = Field(gt=Decimal("0"), le=Decimal("5000"))
    window_start: datetime
    window_end: datetime
    notes: str | None = Field(default=None, max_length=500)
    photo_key: str | None = None

    @model_validator(mode="after")
    def check_window(self) -> "RequestCreate":
        if self.window_end <= self.window_start:
            raise ValueError("window_end must be after window_start")
        return self


class RequestRate(BaseModel):
    rating: int = Field(ge=1, le=5)


class RequestOut(BaseModel):
    id: uuid.UUID
    site_id: uuid.UUID
    requested_by: uuid.UUID
    category: WasteCategory
    est_weight_kg: Decimal
    window_start: datetime
    window_end: datetime
    status: RequestStatus
    notes: str | None
    photo_key: str | None
    idempotency_key: uuid.UUID
    rating: int | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
