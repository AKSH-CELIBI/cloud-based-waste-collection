# Mumbai Cloud Waste Management & Route Optimisation System

A cloud-native, 3-party commercial and residential waste collection platform built on a **100% free-tier stack** for **Mumbai (`Asia/Kolkata`, AWS `ap-south-1`)** with a **`06:00–12:00` IST** collection shift.

## Architecture (3 Parties)
1. **Waste Generators:** Individual society flats (`society_flat` with `wing` & `flat_number`), hostels, and private houses register their Google Maps pin and raise pickup requests.
2. **Collectors:** Fleet managers view queued requests in their assigned Mumbai zones, run the **OR-Tools CVRPTW** route optimiser, and dispatch drivers. Drivers share live GPS via WebSocket and record actual weight + proof photos.
3. **AWS Cloud Middleman (`ap-south-1`):** Cognito RBAC (`super_admin` default cloud owner), FastAPI + Mangum (AWS Lambda / API Gateway HTTP API), SQS + Worker Lambda, **In-App notifications first → WhatsApp**, and PostgreSQL + PostGIS.

## Repository Layout
```
waste-cloud/
├─ backend/                 FastAPI API, PostGIS models, Alembic migrations, Pytest suite, Dockerfile
├─ lambdas/
│  ├─ request_worker/       SQS consumer (submitted -> queued, zone assignment, notifications)
│  ├─ optimiser/            OR-Tools CVRPTW Lambda container (06:00-12:00 shift)
│  └─ ws/                   API Gateway WebSocket GPS handler + DynamoDB fan-out
├─ scripts/                 Mumbai seed.py, gps_simulator.py, smoke_test.sh
├─ docs/HANDOFF_PHASE1.md   Phase 2 frontend & infra handoff guide
└─ .github/workflows/ci.yml Automated CI (PostGIS + ruff + mypy + pytest)
```

## Quick Start (Local)
```bash
# 1. Configure env
cp .env.example .env

# 2. Install backend dependencies
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt ruff mypy pytest pytest-asyncio types-python-jose

# 3. Migrate & seed Mumbai data (Andheri West, Bandra West, Dadar Central)
cd backend
../.venv/bin/alembic upgrade head
../.venv/bin/python ../scripts/seed.py

# 4. Run API locally
../.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
Swagger UI: `http://localhost:8000/docs`

## Verify & Test
```bash
cd backend
../.venv/bin/ruff check .
../.venv/bin/mypy app
../.venv/bin/pytest -v
```

## Cloud Deployment Ready
- **API (`backend/Dockerfile`):** Deploy to AWS Lambda (via Mangum `app.main.handler` + API Gateway HTTP API) or any container host.
- **Optimiser (`lambdas/optimiser/Dockerfile`):** Deploy as an AWS Lambda Container Image (`handler.lambda_handler`).
- **Database:** Point `DATABASE_URL` and `DATABASE_SYNC_URL` to **Neon.tech**, **Supabase**, or **AWS RDS PostgreSQL + PostGIS** (`postgres://` and `postgresql://` URLs are auto-normalized).
