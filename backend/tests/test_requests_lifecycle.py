import uuid
from datetime import UTC, datetime, timedelta

from httpx import AsyncClient

from tests.test_auth_rbac import get_token


async def test_flat_site_and_request_lifecycle(client: AsyncClient) -> None:
    flat_tok = await get_token(client, "flat.b402@greenwoods.in")
    other_tok = await get_token(client, "flat.a101@greenwoods.in")

    # 1. Create a flat-level site in Bandra West (Mumbai)
    site_resp = await client.post(
        "/api/v1/sites",
        headers={"Authorization": f"Bearer {flat_tok}"},
        json={
            "site_type": "society_flat",
            "name": "Sea Breeze CHS - Wing C, Flat 301",
            "society_name": "Sea Breeze CHS",
            "wing": "C",
            "flat_number": "301",
            "address": "Carter Road, Bandra West, Mumbai 400050",
            "lat": 19.0650,
            "lng": 72.8250,
        },
    )
    assert site_resp.status_code == 201, site_resp.text
    site_data = site_resp.json()
    assert site_data["zone_id"] == "11111111-1111-1111-1111-111111111102"  # Bandra West

    # 2. Submit pickup request with Idempotency-Key
    idem_key = str(uuid.uuid4())
    now = datetime.now(UTC)
    payload = {
        "site_id": site_data["id"],
        "category": "wet",
        "est_weight_kg": "4.50",
        "window_start": (now + timedelta(hours=1)).isoformat(),
        "window_end": (now + timedelta(hours=3)).isoformat(),
        "notes": "Kitchen wet waste",
    }
    r1 = await client.post(
        "/api/v1/requests",
        headers={"Authorization": f"Bearer {flat_tok}", "Idempotency-Key": idem_key},
        json=payload,
    )
    assert r1.status_code == 202, r1.text
    req_id = r1.json()["id"]
    assert r1.json()["status"] in ("submitted", "queued")

    # Retry with same Idempotency-Key -> returns same request
    r2 = await client.post(
        "/api/v1/requests",
        headers={"Authorization": f"Bearer {flat_tok}", "Idempotency-Key": idem_key},
        json=payload,
    )
    assert r2.status_code == 202
    assert r2.json()["id"] == req_id

    # Cross-user isolation: another flat cannot read this request
    r_other = await client.get(
        f"/api/v1/requests/{req_id}",
        headers={"Authorization": f"Bearer {other_tok}"},
    )
    assert r_other.status_code == 404

    # 3. Cancel request & verify 409 on double-cancel
    r_cancel = await client.post(
        f"/api/v1/requests/{req_id}/cancel",
        headers={"Authorization": f"Bearer {flat_tok}"},
    )
    assert r_cancel.status_code == 200
    assert r_cancel.json()["status"] == "cancelled"

    r_double = await client.post(
        f"/api/v1/requests/{req_id}/cancel",
        headers={"Authorization": f"Bearer {flat_tok}"},
    )
    assert r_double.status_code == 409
