from httpx import AsyncClient


async def get_token(client: AsyncClient, email: str) -> str:
    resp = await client.post("/api/v1/auth/dev-token", json={"email": email})
    assert resp.status_code == 200, resp.text
    return str(resp.json()["access_token"])


async def test_super_admin_and_rbac(client: AsyncClient) -> None:
    super_tok = await get_token(client, "superadmin@mumbaiwaste.in")
    admin_tok = await get_token(client, "ops@mumbaiwaste.in")
    flat_tok = await get_token(client, "flat.a101@greenwoods.in")

    # Generator cannot view admin users or audit logs
    r_forbid = await client.get(
        "/api/v1/admin/users", headers={"Authorization": f"Bearer {flat_tok}"}
    )
    assert r_forbid.status_code == 403

    # Admin cannot grant admin/super_admin role
    r_esc = await client.post(
        "/api/v1/admin/users/33333333-3333-3333-3333-333333333308/role",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={"role": "admin"},
    )
    assert r_esc.status_code == 403

    # Super admin can grant and audit log records it
    r_grant = await client.post(
        "/api/v1/admin/users/33333333-3333-3333-3333-333333333311/role",
        headers={"Authorization": f"Bearer {super_tok}"},
        json={"role": "generator"},
    )
    assert r_grant.status_code == 200
    assert r_grant.json()["role"] == "generator"

    r_audit = await client.get(
        "/api/v1/admin/audit", headers={"Authorization": f"Bearer {super_tok}"}
    )
    assert r_audit.status_code == 200
    assert any(a["action"] == "role.grant" for a in r_audit.json())
