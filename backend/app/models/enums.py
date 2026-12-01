from enum import StrEnum


class UserRole(StrEnum):
    SUPER_ADMIN = "super_admin"
    ADMIN = "admin"
    FLEET_MANAGER = "fleet_manager"
    DRIVER = "driver"
    GENERATOR = "generator"


class AccountStatus(StrEnum):
    PENDING = "pending"
    ACTIVE = "active"
    SUSPENDED = "suspended"


class SiteType(StrEnum):
    HOUSEHOLD = "household"
    HOSTEL = "hostel"
    SOCIETY_FLAT = "society_flat"


class WasteCategory(StrEnum):
    WET = "wet"
    DRY = "dry"
    RECYCLABLE = "recyclable"
    E_WASTE = "e_waste"
    HAZARDOUS = "hazardous"
    MIXED = "mixed"


class RequestStatus(StrEnum):
    SUBMITTED = "submitted"
    QUEUED = "queued"
    ASSIGNED = "assigned"
    EN_ROUTE = "en_route"
    ARRIVED = "arrived"
    COLLECTED = "collected"
    VERIFIED = "verified"
    MISSED = "missed"
    CANCELLED = "cancelled"


class VehicleStatus(StrEnum):
    AVAILABLE = "available"
    ON_ROUTE = "on_route"
    MAINTENANCE = "maintenance"
    INACTIVE = "inactive"


class RouteStatus(StrEnum):
    DRAFT = "draft"
    CONFIRMED = "confirmed"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class NotificationChannel(StrEnum):
    IN_APP = "in_app"
    WHATSAPP = "whatsapp"
