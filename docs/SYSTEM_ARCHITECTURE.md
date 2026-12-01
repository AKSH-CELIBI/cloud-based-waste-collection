# System Architecture — Cloud-Based Waste Collection & Route Optimisation

![System Architecture Diagram](./architecture-diagram.png)

## End-to-End Request & Dispatch Flow

```mermaid
flowchart LR
    L1["Laptop 1: Request Sender<br/>(House / Society / Hostel / Hotel)"] -->|HTTPS + Idempotency-Key| CF["Cloudflare Tunnel<br/>(Public HTTPS Edge)"]
    L2["Laptop 2: Request Receiver<br/>(Fleet Dispatcher & Driver)"] -->|HTTPS / WSS| CF
    L3["Laptop 3: Cloud Admin<br/>(Monitor / Freeze / Audit)"] -->|HTTPS + JWT| CF

    CF -->|Proxy :8000| API["FastAPI + Uvicorn<br/>(Laptop 3 Cloud Server)"]
    API -->|asyncpg| DB[("PostgreSQL 16 + PostGIS 3.4<br/>Docker :5433")]
    API --> Q["Async Queue Worker<br/>(ST_Covers Zone Match)"]
    API --> OPT["OR-Tools CVRPTW Solver<br/>(06:00-12:00 IST Shift)"]
    API --> S3["Local Object Storage<br/>(/api/v1/uploads/local/*)"]
    API --> WS["WebSocket GPS Hub<br/>(/ws/gps)"]
    Q --> NOTIF["Notification Engine<br/>(In-App DB + Gmail SMTP)"]
    API --> NOTIF
    NOTIF -->|STARTTLS :587| GMAIL["Gmail SMTP Server"]
```

## AWS-to-Self-Hosted Service Mapping (`CLOUD_MODE=self_hosted`)

| Layer | AWS Service | Laptop 3 Self-Hosted Equivalent | Implementation |
|---|---|---|---|
| **Compute & API Edge** | API Gateway + EC2 / Lambda | FastAPI + Uvicorn + Cloudflare Tunnel | `backend/app/main.py` |
| **Relational & Spatial DB** | Amazon RDS PostgreSQL + PostGIS | Docker `postgis/postgis:16-3.4` | `docker-compose.yml` |
| **Async Queue & Worker** | Amazon SQS + Lambda Consumer | In-process asyncio background worker | `backend/app/services/cloud_queue.py` |
| **Route Optimisation** | AWS Lambda Container (OR-Tools) | OR-Tools CVRPTW solver module | `lambdas/optimiser/solver.py` |
| **Object Storage** | Amazon S3 Presigned Uploads | Local disk PUT/GET endpoints | `backend/app/routers/uploads.py` |
| **Live GPS Streaming** | API Gateway WebSocket + DynamoDB | Native FastAPI WebSocket hub | `backend/app/routers/ws_gps.py` |
| **Auth & Access Control** | Amazon Cognito | HS256 JWT + RBAC + Freeze/Unfreeze | `backend/app/core/security.py` |
| **Email Notifications** | Amazon SES | Gmail SMTP (`smtp.gmail.com:587`) | `backend/app/services/email.py` |
