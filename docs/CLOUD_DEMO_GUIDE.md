# Live Cloud Demonstration Guide (For Teacher Evaluation)

## 1. Pre-Demo Checklist on Laptop 3 (Cloud Server)
1. **Database running:** `docker ps` shows `waste-cloud-db-1` (`postgis/postgis:16-3.4`) healthy on port `5433`.
2. **Backend running (Terminal 1):**
   ```bash
   cd ~/Downloads/waste-cloud/backend
   ../.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```
3. **Public HTTPS Tunnel running (Terminal 2):**
   ```bash
   cloudflared tunnel --url http://localhost:8000
   ```
   Copy the generated `https://....trycloudflare.com` URL (or open your Vercel URL if deployed with `VITE_API_BASE_URL` pointing to this tunnel).
4. **Verify Health & API Docs live:**
   - `/healthz` → `{"status":"ok","cloud_mode":"self_hosted","timezone":"Asia/Kolkata","region":"ap-south-1"}`
   - `/docs` → Interactive Swagger OpenAPI documentation.

## 2. Live 3-Laptop Demonstration Script

### Part A — Laptop 1 (VM): Request Sender (Resident / Business)
1. Open the live HTTPS URL → **Create Account** → enter a real email ID (e.g. a teammate's/teacher's email) and select **Generator (Flat / Hostel / House)**.
2. Register a property with a Mumbai map pin (e.g. Bandra West `19.0615, 72.8315`).
3. Submit a pickup request (`06:30–11:30 IST` window).
4. **Show the teacher:**
   - Request transitions `submitted → queued` automatically via Laptop 3's background worker.
   - **In-App Bell** shows the confirmation alert.
   - **Gmail Inbox** receives Email #1 with the full request summary.

### Part B — Laptop 2: Request Receiver (Fleet Dispatcher & Driver)
1. Sign in as `fleet1@mumbaiwaste.in`.
2. View the queued request in the Bandra West zone.
3. Click **Run Route Optimisation** (Google OR-Tools CVRPTW) → select driver `driver1@mumbaiwaste.in` → click **Assign Driver / Confirm Route**.
4. **Show the teacher:**
   - The map displays the optimised route and stops.
   - **Gmail Inbox** receives Email #2 (`APPROVED & ASSIGNED` with truck plate & driver name).
5. *(Optional)* Sign in as `driver1@mumbaiwaste.in` to mark the stop **Collected** and upload a proof photo (saved to Laptop 3's local S3-equivalent storage).

### Part C — Laptop 3: Cloud Admin
1. Sign in as `superadmin@mumbaiwaste.in` → open **Analytics**.
2. **Show the teacher:**
   - Collected waste (kg) chart and registered fleets.
   - Click **History** on the resident account created in Part A to show their email, role, status, and full request history.
   - Click **Freeze** on a test account → show that the frozen account is immediately blocked (`403 Forbidden`), then click **Unfreeze** to restore access.
