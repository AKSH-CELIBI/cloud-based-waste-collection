"""Idempotent seed script for Mumbai Cloud Waste Management."""

from __future__ import annotations

import os
import sys
import uuid
from pathlib import Path

from sqlalchemy import create_engine, text

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings  # noqa: E402

MUMBAI_ZONES = [
    (
        uuid.UUID("11111111-1111-1111-1111-111111111101"),
        "Andheri West",
        "POLYGON((72.810 19.110, 72.855 19.110, 72.855 19.155, 72.810 19.155, 72.810 19.110))",
    ),
    (
        uuid.UUID("11111111-1111-1111-1111-111111111102"),
        "Bandra West",
        "POLYGON((72.815 19.045, 72.850 19.045, 72.850 19.080, 72.815 19.080, 72.815 19.045))",
    ),
    (
        uuid.UUID("11111111-1111-1111-1111-111111111103"),
        "Dadar Central",
        "POLYGON((72.830 19.005, 72.865 19.005, 72.865 19.035, 72.830 19.035, 72.830 19.005))",
    ),
]

FLEETS = [
    (
        uuid.UUID("22222222-2222-2222-2222-222222222201"),
        "Mumbai Green Fleet",
        "+919820011101",
        "active",
    ),
    (
        uuid.UUID("22222222-2222-2222-2222-222222222202"),
        "Western Suburbs Collectors",
        "+919820011102",
        "active",
    ),
]

FLEET_ZONES = [
    (
        uuid.UUID("22222222-2222-2222-2222-222222222201"),
        uuid.UUID("11111111-1111-1111-1111-111111111102"),
    ),
    (
        uuid.UUID("22222222-2222-2222-2222-222222222201"),
        uuid.UUID("11111111-1111-1111-1111-111111111103"),
    ),
    (
        uuid.UUID("22222222-2222-2222-2222-222222222202"),
        uuid.UUID("11111111-1111-1111-1111-111111111101"),
    ),
]

USERS = [
    (
        uuid.UUID("33333333-3333-3333-3333-333333333301"),
        "local-super-admin",
        "superadmin@mumbaiwaste.in",
        "+919820000001",
        "AWS Cloud Super Admin",
        "super_admin",
        None,
    ),
    (
        uuid.UUID("33333333-3333-3333-3333-333333333302"),
        "local-admin-1",
        "ops@mumbaiwaste.in",
        "+919820000002",
        "Mumbai Ops Admin",
        "admin",
        None,
    ),
    (
        uuid.UUID("33333333-3333-3333-3333-333333333303"),
        "local-fm-1",
        "fleet1@mumbaiwaste.in",
        "+919820000003",
        "Ramesh Kulkarni (Green Fleet)",
        "fleet_manager",
        uuid.UUID("22222222-2222-2222-2222-222222222201"),
    ),
    (
        uuid.UUID("33333333-3333-3333-3333-333333333304"),
        "local-fm-2",
        "fleet2@mumbaiwaste.in",
        "+919820000004",
        "Suresh Patil (Western Fleet)",
        "fleet_manager",
        uuid.UUID("22222222-2222-2222-2222-222222222202"),
    ),
    (
        uuid.UUID("33333333-3333-3333-3333-333333333305"),
        "local-driver-1",
        "driver1@mumbaiwaste.in",
        "+919820000005",
        "Vikram Shinde",
        "driver",
        uuid.UUID("22222222-2222-2222-2222-222222222201"),
    ),
    (
        uuid.UUID("33333333-3333-3333-3333-333333333306"),
        "local-driver-2",
        "driver2@mumbaiwaste.in",
        "+919820000006",
        "Mahesh Sawant",
        "driver",
        uuid.UUID("22222222-2222-2222-2222-222222222201"),
    ),
    (
        uuid.UUID("33333333-3333-3333-3333-333333333307"),
        "local-driver-3",
        "driver3@mumbaiwaste.in",
        "+919820000007",
        "Ganesh More",
        "driver",
        uuid.UUID("22222222-2222-2222-2222-222222222202"),
    ),
    (
        uuid.UUID("33333333-3333-3333-3333-333333333308"),
        "local-flat-a101",
        "flat.a101@greenwoods.in",
        "+919820000008",
        "Ananya Desai (Flat A-101)",
        "generator",
        None,
    ),
    (
        uuid.UUID("33333333-3333-3333-3333-333333333309"),
        "local-flat-b402",
        "flat.b402@greenwoods.in",
        "+919820000009",
        "Rohan Mehta (Flat B-402)",
        "generator",
        None,
    ),
    (
        uuid.UUID("33333333-3333-3333-3333-333333333310"),
        "local-hostel-1",
        "warden@dadarhostel.in",
        "+919820000010",
        "Dadar Student Hostel",
        "generator",
        None,
    ),
    (
        uuid.UUID("33333333-3333-3333-3333-333333333311"),
        "local-house-1",
        "house.pali@mumbai.in",
        "+919820000011",
        "Pali Hill Villa",
        "generator",
        None,
    ),
]

VEHICLES = [
    (
        uuid.UUID("44444444-4444-4444-4444-444444444401"),
        uuid.UUID("22222222-2222-2222-2222-222222222201"),
        "MH-01-CV-1001",
        600.00,
    ),
    (
        uuid.UUID("44444444-4444-4444-4444-444444444402"),
        uuid.UUID("22222222-2222-2222-2222-222222222201"),
        "MH-01-CV-1002",
        800.00,
    ),
    (
        uuid.UUID("44444444-4444-4444-4444-444444444403"),
        uuid.UUID("22222222-2222-2222-2222-222222222202"),
        "MH-02-CV-2001",
        500.00,
    ),
    (
        uuid.UUID("44444444-4444-4444-4444-444444444404"),
        uuid.UUID("22222222-2222-2222-2222-222222222202"),
        "MH-02-CV-2002",
        750.00,
    ),
]

SITES = [
    # Two separate flats in the same Bandra society
    (
        uuid.UUID("55555555-5555-5555-5555-555555555501"),
        uuid.UUID("33333333-3333-3333-3333-333333333308"),
        "society_flat",
        "Greenwoods CHS - Wing A, Flat 101",
        "Greenwoods CHS",
        "A",
        "101",
        "14th Road, Bandra West, Mumbai 400050",
        72.8315,
        19.0615,
    ),
    (
        uuid.UUID("55555555-5555-5555-5555-555555555502"),
        uuid.UUID("33333333-3333-3333-3333-333333333309"),
        "society_flat",
        "Greenwoods CHS - Wing B, Flat 402",
        "Greenwoods CHS",
        "B",
        "402",
        "14th Road, Bandra West, Mumbai 400050",
        72.8316,
        19.0616,
    ),
    # Hostel in Dadar Central
    (
        uuid.UUID("55555555-5555-5555-5555-555555555503"),
        uuid.UUID("33333333-3333-3333-3333-333333333310"),
        "hostel",
        "Dadar Student Hostel",
        None,
        None,
        None,
        "Shivaji Park Road, Dadar West, Mumbai 400028",
        72.8390,
        19.0265,
    ),
    # Private house in Bandra West
    (
        uuid.UUID("55555555-5555-5555-5555-555555555504"),
        uuid.UUID("33333333-3333-3333-3333-333333333311"),
        "household",
        "Pali Hill Villa",
        None,
        None,
        None,
        "Pali Hill, Bandra West, Mumbai 400050",
        72.8260,
        19.0600,
    ),
    # Flat in Andheri West
    (
        uuid.UUID("55555555-5555-5555-5555-555555555505"),
        uuid.UUID("33333333-3333-3333-3333-333333333308"),
        "society_flat",
        "Lokhandwala Residency - Wing C, Flat 704",
        "Lokhandwala Residency",
        "C",
        "704",
        "Lokhandwala Complex, Andheri West, Mumbai 400053",
        72.8280,
        19.1380,
    ),
]


def run_seed(db_url: str) -> None:
    engine = create_engine(db_url)
    with engine.begin() as conn:
        for zid, zname, wkt in MUMBAI_ZONES:
            conn.execute(
                text("""
                INSERT INTO zones (id, name, boundary)
                VALUES (:id, :name, ST_GeogFromText(:wkt))
                ON CONFLICT (id) DO NOTHING
                """),
                {"id": zid, "name": zname, "wkt": wkt},
            )

        for fid, fname, phone, status in FLEETS:
            conn.execute(
                text("""
                INSERT INTO fleets (id, name, contact_phone, status)
                VALUES (:id, :name, :phone, CAST(:status AS account_status))
                ON CONFLICT (id) DO NOTHING
                """),
                {"id": fid, "name": fname, "phone": phone, "status": status},
            )

        for fid, zid in FLEET_ZONES:
            conn.execute(
                text("""
                INSERT INTO fleet_zones (fleet_id, zone_id)
                VALUES (:fid, :zid)
                ON CONFLICT DO NOTHING
                """),
                {"fid": fid, "zid": zid},
            )

        for uid, sub, email, phone, full_name, role, fleet_id in USERS:
            conn.execute(
                text("""
                INSERT INTO users
                  (id, cognito_sub, email, phone, whatsapp_number,
                   full_name, role, status, fleet_id)
                VALUES
                  (:id, :sub, :email, :phone, :phone,
                   :full_name, CAST(:role AS user_role), 'active', :fleet_id)
                ON CONFLICT (id) DO NOTHING
                """),
                {
                    "id": uid,
                    "sub": sub,
                    "email": email,
                    "phone": phone,
                    "full_name": full_name,
                    "role": role,
                    "fleet_id": fleet_id,
                },
            )

        for vid, fid, reg, cap in VEHICLES:
            conn.execute(
                text("""
                INSERT INTO vehicles (id, fleet_id, registration_no, capacity_kg, status)
                VALUES (:id, :fid, :reg, :cap, 'available')
                ON CONFLICT (id) DO NOTHING
                """),
                {"id": vid, "fid": fid, "reg": reg, "cap": cap},
            )

        for sid, owner_id, stype, name, soc, wing, flat, addr, lng, lat in SITES:
            conn.execute(
                text("""
                INSERT INTO pickup_sites
                  (id, owner_id, site_type, name, society_name, wing,
                   flat_number, address, location, zone_id)
                SELECT
                  :id, :owner_id, CAST(:stype AS site_type), :name, :soc, :wing, :flat, :addr,
                  ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography,
                  (SELECT z.id FROM zones z
                   WHERE ST_Covers(
                     z.boundary,
                     ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography
                   )
                   LIMIT 1)
                ON CONFLICT (id) DO NOTHING
                """),
                {
                    "id": sid,
                    "owner_id": owner_id,
                    "stype": stype,
                    "name": name,
                    "soc": soc,
                    "wing": wing,
                    "flat": flat,
                    "addr": addr,
                    "lng": lng,
                    "lat": lat,
                },
            )


if __name__ == "__main__":
    settings = get_settings()
    url = os.environ.get("DATABASE_SYNC_URL", settings.database_sync_url)
    run_seed(url)
    print("Mumbai seed completed successfully.")
