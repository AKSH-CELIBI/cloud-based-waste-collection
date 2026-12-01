# Cloud-Based Waste Collection & Route Optimisation

A 3-party commercial and residential waste collection platform built with **FastAPI**, **React + TypeScript**, **PostgreSQL + PostGIS**, and **Google OR-Tools (CVRPTW)** for the **`06:00–12:00` IST** collection shift. Supports both **AWS** and a **Self-Hosted Cloud Server** mode where Laptop 3 provides all cloud services natively over HTTPS.

## 3-Party Architecture

1. **Request Sender (Resident / Business):** Private houses, housing societies, hostels, hotels, and offices register their map pin, submit scheduled waste pickup requests, track truck arrival, and receive **In-App + Gmail summary notifications** (on request submission and on driver assignment).
2. **Request Receiver (Fleet Dispatcher & Driver):** Fleet managers view queued requests by zone, run **OR-Tools CVRPTW** route optimisation, assign drivers, and dispatch trucks (`06:00–12:00 IST`). Drivers record collected weights, upload proof photos, and stream live GPS.
3. **Cloud Admin:** Monitors all users, dispatchers, fleets, analytics, and per-user request history, with **Freeze / Unfreeze** access control and full audit logging.

## Self-Hosted Cloud Mapping (`CLOUD_MODE=self_hosted`)

| Cloud Capability | AWS Mode | Self-Hosted Laptop 3 Mode |
|---|---|---|
| Compute & API | API Gateway + Lambda / EC2 | FastAPI + Uvicorn + Cloudflare Tunnel |
| Database | RDS PostgreSQL + PostGIS | Docker `postgis/postgis:16-3.4` (or Neon/Supabase) |
| Async Queue & Worker | SQS + Lambda | Built-in asyncio background worker (`cloud_queue.py`) |
| Object Storage | S3 Presigned URLs | Local disk storage (`/api/v1/uploads/local/...`) |
| Live GPS WebSocket | API Gateway WS + DynamoDB | Native FastAPI WebSocket hub (`/ws/gps`) |
| Auth & Email | Cognito + SES | Local HS256 JWT + Gmail SMTP (`smtp.gmail.com`) |

## Repository Layout

```text
waste-cloud/
├─ backend/                 FastAPI API, PostGIS models, Alembic migrations, Pytest suite
├─ frontend/                React 19 + Vite + TypeScript + Tailwind + Leaflet/Maps UI
├─ lambdas/
│  ├─ request_worker/       Request validation, PostGIS zone matching, In-App & Gmail alerts
│  ├─ optimiser/            OR-Tools CVRPTW solver (06:00-12:00 IST shift)
│  └─ ws/                   AWS WebSocket GPS handler (for AWS mode)
├─ scripts/                 seed.py, gps_simulator.py, smoke_test.sh
└─ docker-compose.yml       Local PostgreSQL + PostGIS container
```

## Quick Start (Self-Hosted Cloud Server)

```bash
# 1. Configure environment
cp .env.example .env
# Edit .env: set LOCAL_JWT_SECRET, DATABASE_URL/DATABASE_SYNC_URL, and Gmail SMTP_USER/SMTP_PASSWORD

# 2. Start PostGIS database
docker compose up -d db --wait

# 3. Install Python dependencies, migrate & seed
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt
cd backend
../.venv/bin/alembic upgrade head
../.venv/bin/python ../scripts/seed.py

# 4. Build frontend (served by FastAPI at /)
cd ../frontend
npm install && npm run build

# 5. Start server & expose over HTTPS
cd ../backend
../.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
# In a second terminal:
cloudflared tunnel --url http://localhost:8000
```

## Verification

```bash
cd backend && ../.venv/bin/ruff check . ../lambdas
cd ../frontend && npm run typecheck && npm run lint && npm test
```
