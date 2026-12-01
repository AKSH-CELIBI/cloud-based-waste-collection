from app.main import app
from fastapi.testclient import TestClient


def test_healthz() -> None:
    client = TestClient(app)
    resp = client.get("/healthz")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["timezone"] == "Asia/Kolkata"
    assert data["region"] == "ap-south-1"
