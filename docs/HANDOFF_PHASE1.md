# Phase 1 Handoff Package — Mumbai Cloud Waste Management

## 1. Overview
Phase 1 (Backend, PostGIS Database, Auth/RBAC, SQS Worker, OR-Tools 06:00–12:00 Optimiser, In-App + WhatsApp Notifications, and WebSocket GPS Handler) is complete and verified.

- **OpenAPI Spec:** `backend/openapi.json`
- **City / Region / Shift:** Mumbai (`Asia/Kolkata`, `ap-south-1`), `06:00–12:00` IST
- **Database:** PostgreSQL + PostGIS (`alembic upgrade head` via `0001_init.py`)

## 2. How to Start Locally (for AI #2 / Frontend Dev)
```bash
cd backend
../.venv/bin/alembic upgrade head
../.venv/bin/python ../scripts/seed.py
../.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
Swagger UI: `http://localhost:8000/docs`

## 3. Seeded Mumbai Test Accounts (`AUTH_MODE=local_dev`)
Use `POST /api/v1/auth/dev-token` with `{"email": "<email>"}` to get a Bearer JWT:

| Role | Email | Notes |
|---|---|---|
| `super_admin` | `superadmin@mumbaiwaste.in` | Default AWS Cloud owner; can grant any role |
| `admin` | `ops@mumbaiwaste.in` | Mumbai Ops Admin; zones, fleets, analytics |
| `fleet_manager` | `fleet1@mumbaiwaste.in` | Mumbai Green Fleet (Bandra West + Dadar Central) |
| `fleet_manager` | `fleet2@mumbaiwaste.in` | Western Suburbs Collectors (Andheri West) |
| `driver` | `driver1@mumbaiwaste.in` | Driver for Mumbai Green Fleet |
| `generator` | `flat.a101@greenwoods.in` | Greenwoods CHS Wing A, Flat 101 |
| `generator` | `flat.b402@greenwoods.in` | Greenwoods CHS Wing B, Flat 402 |
| `generator` | `warden@dadarhostel.in` | Dadar Student Hostel |
| `generator` | `house.pali@mumbai.in` | Pali Hill Villa |

## 4. WebSocket Message Schemas (`lambdas/ws/handler.py`)
- **Connect:** `wss://<ws-url>?channel=vehicle:<vehicle_id>`
- **Driver GPS Publish (every 10s):**
  ```json
  {"action": "gps", "vehicle_id": "<uuid>", "lat": 19.0615, "lng": 72.8315, "speed": 24, "heading": 340}
  ```
- **Live GPS Broadcast to Map Subscribers:**
  ```json
  {"type": "gps", "vehicle_id": "<uuid>", "lat": 19.0615, "lng": 72.8315, "ts": 1764570000000}
  ```

## 5. Notification Order Guarantee
Every status notification (`notify_user` in `backend/app/services/notifications.py`) writes the **In-App** notification (`channel = "in_app"`) first, then dispatches **WhatsApp** (`channel = "whatsapp"`). Both are visible via `GET /api/v1/notifications`.
