import os
import sys
from collections.abc import AsyncGenerator
from pathlib import Path

os.environ["WHATSAPP_PROVIDER"] = "mock"

import pytest
from app.core.config import get_settings
from app.db.session import get_db
from app.main import app
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine


@pytest.fixture(scope="session", autouse=True)
def seed_test_db() -> None:
    settings = get_settings()
    sync_url = settings.test_database_url.replace("+asyncpg", "+psycopg")
    scripts_dir = Path(__file__).resolve().parents[2] / "scripts"
    if str(scripts_dir) not in sys.path:
        sys.path.insert(0, str(scripts_dir))
    from sqlalchemy import create_engine, text

    from seed import run_seed

    engine = create_engine(sync_url)
    with engine.begin() as conn:
        conn.execute(
            text(
                "TRUNCATE notifications, route_stops, routes, request_events, "
                "pickup_requests, audit_log CASCADE"
            )
        )
    engine.dispose()

    run_seed(sync_url)


@pytest.fixture
async def db_session() -> AsyncGenerator[AsyncSession, None]:
    settings = get_settings()
    engine = create_async_engine(settings.test_database_url, echo=False)
    session_factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
    async with session_factory() as session:
        yield session
    await engine.dispose()


@pytest.fixture
async def client() -> AsyncGenerator[AsyncClient, None]:
    settings = get_settings()
    engine = create_async_engine(settings.test_database_url, echo=False)
    session_factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)

    async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = _override_get_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()
    await engine.dispose()
