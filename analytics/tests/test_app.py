import pytest

from app import create_app

KEY = "test-key-1234567890"


@pytest.fixture
def client():
    app = create_app({"ANALYTICS_KEY": KEY, "TESTING": True})
    return app.test_client()


def test_health_needs_no_key(client):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.get_json() == {"status": "ok", "service": "analytics"}


def test_ping_without_key_is_refused(client):
    assert client.get("/v1/ping").status_code == 401


def test_ping_with_wrong_key_is_refused(client):
    res = client.get("/v1/ping", headers={"X-Analytics-Key": "wrong-key-1234567890"})
    assert res.status_code == 401


def test_ping_with_right_key_works(client):
    res = client.get("/v1/ping", headers={"X-Analytics-Key": KEY})
    assert res.status_code == 200
    assert res.get_json() == {"ok": True}


def test_unknown_route_is_json_404(client):
    res = client.get("/nope")
    assert res.status_code == 404
    assert res.get_json() == {"error": "Not found."}


def test_short_key_stops_startup():
    with pytest.raises(RuntimeError):
        create_app({"ANALYTICS_KEY": "short"})