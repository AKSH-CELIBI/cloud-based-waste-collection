from app.core.config import get_settings
from sqlalchemy import create_engine, text


def test_postgis_and_mumbai_seed() -> None:
    settings = get_settings()
    sync_url = settings.test_database_url.replace("+asyncpg", "+psycopg")
    engine = create_engine(sync_url)

    # Import and run seed idempotently on test DB
    import sys
    from pathlib import Path

    scripts_dir = Path(__file__).resolve().parents[2] / "scripts"
    if str(scripts_dir) not in sys.path:
        sys.path.insert(0, str(scripts_dir))
    from seed import run_seed

    run_seed(sync_url)
    run_seed(sync_url)  # verify idempotency

    with engine.connect() as conn:
        zones_cnt = conn.execute(text("SELECT count(*) FROM zones")).scalar_one()
        sites_cnt = conn.execute(text("SELECT count(*) FROM pickup_sites")).scalar_one()
        assigned_cnt = conn.execute(
            text("SELECT count(*) FROM pickup_sites WHERE zone_id IS NOT NULL")
        ).scalar_one()
        flats_cnt = conn.execute(
            text("SELECT count(*) FROM pickup_sites WHERE site_type = 'society_flat'")
        ).scalar_one()

    assert zones_cnt >= 3
    assert sites_cnt >= 5
    assert assigned_cnt == sites_cnt
    assert flats_cnt >= 3
