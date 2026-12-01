#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${1:-http://localhost:8000}"
echo "Checking health at $BASE_URL/healthz..."
curl -sf "$BASE_URL/healthz" | grep -q '"status":"ok"'

echo "Fetching dev token for Flat B-402..."
TOKEN=$(curl -sf -X POST "$BASE_URL/api/v1/auth/dev-token" \
  -H "Content-Type: application/json" \
  -d '{"email":"flat.b402@greenwoods.in"}' | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

echo "Listing Flat B-402 sites..."
curl -sf "$BASE_URL/api/v1/sites" -H "Authorization: Bearer $TOKEN" | grep -q "Greenwoods CHS"
echo "Smoke test passed!"
