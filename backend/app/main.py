from pathlib import Path

from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from mangum import Mangum

from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers
from app.routers import (
    admin_ops,
    auth,
    driver,
    fleet,
    notifications,
    requests,
    sites,
    uploads,
    ws_gps,
)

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
app.include_router(uploads.router, prefix="/api/v1")
app.include_router(ws_gps.router)


@app.get("/healthz", tags=["health"])
async def healthz() -> dict[str, str]:
    return {
        "status": "ok",
        "cloud_mode": settings.cloud_mode,
        "timezone": settings.timezone,
        "region": settings.aws_region,
    }


_FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if _FRONTEND_DIST.is_dir():
    _assets_dir = _FRONTEND_DIST / "assets"
    if _assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_assets_dir)), name="frontend-assets")

    @app.get("/{full_path:path}", include_in_schema=False, response_model=None)
    async def serve_spa(full_path: str) -> Response:
        if full_path.startswith(("api/", "ws/")):
            return JSONResponse({"detail": "Not Found"}, status_code=404)
        candidate = (_FRONTEND_DIST / full_path).resolve()
        if full_path and _FRONTEND_DIST.resolve() in candidate.parents and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(_FRONTEND_DIST / "index.html")


handler = Mangum(app)
