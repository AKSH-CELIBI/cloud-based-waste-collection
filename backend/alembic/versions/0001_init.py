"""Initial PostGIS schema for Mumbai Cloud Waste Management.

Revision ID: 0001_init
Revises:
Create Date: 2026-12-01
"""
from collections.abc import Sequence

from alembic import op

revision: str = "0001_init"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS postgis;")
    op.execute("CREATE EXTENSION IF NOT EXISTS pgcrypto;")

    op.execute("""
    CREATE TYPE user_role            AS ENUM (
        'super_admin','admin','fleet_manager','driver','generator'
    );
    CREATE TYPE account_status       AS ENUM ('pending','active','suspended');
    CREATE TYPE site_type            AS ENUM ('household','hostel','society_flat');
    CREATE TYPE waste_category       AS ENUM (
        'wet','dry','recyclable','e_waste','hazardous','mixed'
    );
    CREATE TYPE request_status       AS ENUM ('submitted','queued','assigned','en_route','arrived',
                                              'collected','verified','missed','cancelled');
    CREATE TYPE vehicle_status       AS ENUM ('available','on_route','maintenance','inactive');
    CREATE TYPE route_status         AS ENUM (
        'draft','confirmed','in_progress','completed','cancelled'
    );
    CREATE TYPE notification_channel AS ENUM ('in_app','whatsapp');
    """)

    op.execute("""
    CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
    BEGIN NEW.updated_at := now(); RETURN NEW; END;
    $$ LANGUAGE plpgsql;
    """)

    op.execute("""
    CREATE TABLE zones (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name        TEXT NOT NULL UNIQUE,
      boundary    GEOGRAPHY(POLYGON, 4326) NOT NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX zones_boundary_gix ON zones USING GIST (boundary);

    CREATE TABLE fleets (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name          TEXT NOT NULL UNIQUE,
      contact_phone TEXT,
      status        account_status NOT NULL DEFAULT 'pending',
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE fleet_zones (
      fleet_id UUID NOT NULL REFERENCES fleets(id) ON DELETE CASCADE,
      zone_id  UUID NOT NULL REFERENCES zones(id)  ON DELETE CASCADE,
      PRIMARY KEY (fleet_id, zone_id)
    );
    CREATE INDEX fleet_zones_zone_idx ON fleet_zones (zone_id);

    CREATE TABLE users (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      cognito_sub     TEXT NOT NULL UNIQUE,
      email           TEXT NOT NULL,
      phone           TEXT,
      whatsapp_number TEXT,
      full_name       TEXT NOT NULL,
      role            user_role NOT NULL DEFAULT 'generator',
      status          account_status NOT NULL DEFAULT 'active',
      fleet_id        UUID REFERENCES fleets(id),
      created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
      CONSTRAINT users_fleet_role_chk
        CHECK ((role IN ('fleet_manager','driver')) = (fleet_id IS NOT NULL))
    );
    CREATE UNIQUE INDEX users_email_lower_uq ON users (lower(email));
    CREATE INDEX users_fleet_idx ON users (fleet_id);
    CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    CREATE TABLE pickup_sites (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      owner_id        UUID NOT NULL REFERENCES users(id),
      site_type       site_type NOT NULL,
      name            TEXT NOT NULL,
      society_name    TEXT,
      wing            TEXT,
      flat_number     TEXT,
      address         TEXT NOT NULL,
      google_place_id TEXT,
      location        GEOGRAPHY(POINT, 4326) NOT NULL,
      zone_id         UUID REFERENCES zones(id),
      is_active       BOOLEAN NOT NULL DEFAULT true,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX pickup_sites_owner_idx ON pickup_sites (owner_id);
    CREATE INDEX pickup_sites_zone_idx  ON pickup_sites (zone_id);
    CREATE INDEX pickup_sites_loc_gix   ON pickup_sites USING GIST (location);

    CREATE TABLE vehicles (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      fleet_id        UUID NOT NULL REFERENCES fleets(id),
      registration_no TEXT NOT NULL UNIQUE,
      capacity_kg     NUMERIC(8,2) NOT NULL CHECK (capacity_kg > 0),
      status          vehicle_status NOT NULL DEFAULT 'available',
      created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX vehicles_fleet_idx ON vehicles (fleet_id);

    CREATE TABLE pickup_schedules (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      site_id       UUID NOT NULL REFERENCES pickup_sites(id) ON DELETE CASCADE,
      category      waste_category NOT NULL,
      est_weight_kg NUMERIC(8,2) NOT NULL CHECK (est_weight_kg > 0),
      days_of_week  SMALLINT[] NOT NULL CHECK (days_of_week <@ ARRAY[1,2,3,4,5,6,7]::SMALLINT[]
                                               AND cardinality(days_of_week) > 0),
      window_start  TIME NOT NULL,
      window_end    TIME NOT NULL,
      is_active     BOOLEAN NOT NULL DEFAULT true,
      CHECK (window_end > window_start)
    );

    CREATE TABLE pickup_requests (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      site_id         UUID NOT NULL REFERENCES pickup_sites(id),
      requested_by    UUID NOT NULL REFERENCES users(id),
      schedule_id     UUID REFERENCES pickup_schedules(id) ON DELETE SET NULL,
      category        waste_category NOT NULL,
      est_weight_kg   NUMERIC(8,2) NOT NULL CHECK (est_weight_kg > 0),
      window_start    TIMESTAMPTZ NOT NULL,
      window_end      TIMESTAMPTZ NOT NULL,
      status          request_status NOT NULL DEFAULT 'submitted',
      notes           TEXT,
      photo_key       TEXT,
      idempotency_key UUID NOT NULL UNIQUE,
      rating          SMALLINT CHECK (rating BETWEEN 1 AND 5),
      created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
      CHECK (window_end > window_start)
    );
    CREATE INDEX pickup_requests_status_window_idx ON pickup_requests (status, window_start);
    CREATE INDEX pickup_requests_site_created_idx  ON pickup_requests (site_id, created_at DESC);
    CREATE UNIQUE INDEX pickup_requests_schedule_day_uq
      ON pickup_requests (schedule_id, window_start) WHERE schedule_id IS NOT NULL;
    CREATE TRIGGER trg_requests_updated BEFORE UPDATE ON pickup_requests
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    CREATE TABLE request_events (
      id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      request_id  UUID NOT NULL REFERENCES pickup_requests(id) ON DELETE CASCADE,
      from_status request_status,
      to_status   request_status NOT NULL,
      actor_id    UUID REFERENCES users(id),
      note        TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX request_events_request_idx ON request_events (request_id, created_at);

    CREATE TABLE routes (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      vehicle_id       UUID NOT NULL REFERENCES vehicles(id),
      driver_id        UUID REFERENCES users(id),
      service_date     DATE NOT NULL,
      status           route_status NOT NULL DEFAULT 'draft',
      optimise_job_id  UUID NOT NULL,
      solver_status    TEXT,
      total_distance_m INT CHECK (total_distance_m >= 0),
      total_load_kg    NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (total_load_kg >= 0),
      polyline         TEXT,
      created_by       UUID NOT NULL REFERENCES users(id),
      created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX routes_job_idx ON routes (optimise_job_id);
    CREATE UNIQUE INDEX routes_one_live_per_vehicle_day
      ON routes (vehicle_id, service_date) WHERE status IN ('confirmed','in_progress');

    CREATE TABLE route_stops (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      route_id         UUID NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
      request_id       UUID NOT NULL REFERENCES pickup_requests(id),
      seq              INT NOT NULL CHECK (seq >= 1),
      eta              TIMESTAMPTZ,
      arrived_at       TIMESTAMPTZ,
      completed_at     TIMESTAMPTZ,
      actual_weight_kg NUMERIC(8,2) CHECK (actual_weight_kg >= 0),
      proof_photo_key  TEXT,
      is_live          BOOLEAN NOT NULL DEFAULT false,
      UNIQUE (route_id, seq)
    );
    CREATE UNIQUE INDEX route_stops_one_live_per_request
      ON route_stops (request_id) WHERE is_live;

    CREATE TABLE notifications (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      request_id      UUID REFERENCES pickup_requests(id) ON DELETE SET NULL,
      channel         notification_channel NOT NULL,
      title           TEXT NOT NULL,
      body            TEXT NOT NULL,
      is_read         BOOLEAN NOT NULL DEFAULT false,
      delivery_status TEXT NOT NULL DEFAULT 'sent',
      external_ref    TEXT,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX notifications_user_created_idx ON notifications (user_id, created_at DESC);

    CREATE TABLE audit_log (
      id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      actor_id   UUID REFERENCES users(id),
      action     TEXT NOT NULL,
      target_id  UUID,
      details    JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX audit_log_created_idx ON audit_log (created_at DESC);
    """)


def downgrade() -> None:
    op.execute("""
    DROP TABLE IF EXISTS audit_log, notifications, route_stops, routes,
        request_events, pickup_requests, pickup_schedules, vehicles,
        pickup_sites, users, fleet_zones, fleets, zones CASCADE;
    DROP FUNCTION IF EXISTS set_updated_at() CASCADE;
    DROP TYPE IF EXISTS notification_channel, route_status, vehicle_status,
        request_status, waste_category, site_type, account_status, user_role CASCADE;
    """)
