from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from mangum import Mangum

from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers
from app.routers import admin_ops, auth, driver, fleet, notifications, requests, sites

settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    description="Mumbai Cloud Waste Management & Route Optimisation API (Free-Tier Stack)",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

register_exception_handlers(app)
app.include_router(auth.router, prefix="/api/v1")
app.include_router(sites.router, prefix="/api/v1")
app.include_router(requests.router, prefix="/api/v1")
app.include_router(notifications.router, prefix="/api/v1")
app.include_router(fleet.router, prefix="/api/v1")
app.include_router(driver.router, prefix="/api/v1")
app.include_router(admin_ops.router, prefix="/api/v1")


@app.get("/healthz", tags=["health"])
async def healthz() -> dict[str, str]:
    return {
        "status": "ok",
        "timezone": settings.timezone,
        "region": settings.aws_region,
    }


handler = Mangum(app)
