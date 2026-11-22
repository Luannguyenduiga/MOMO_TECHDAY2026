import pytest
from fastapi.testclient import TestClient

from app.llm import LLMError
from app.main import create_app
from tests.fakes import TEST_KEY, FakeChat, make_llm, make_settings


@pytest.fixture
def client():
    app = create_app(settings=make_settings(), llm=make_llm(FakeChat([])))

    @app.get("/v1/_boom")
    async def boom():
        raise LLMError("primary: TimeoutError")

    @app.get("/v1/_ok")
    async def ok():
        return {"ok": True}

    with TestClient(app) as c:
        yield c


def test_health_without_key_returns_ok(client):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_protected_route_without_key_returns_401(client):
    res = client.get("/v1/_ok")
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "UNAUTHORIZED"


def test_protected_route_with_wrong_key_returns_401(client):
    res = client.get("/v1/_ok", headers={"X-Internal-Key": "wrong"})
    assert res.status_code == 401


def test_protected_route_with_correct_key_passes(client):
    res = client.get("/v1/_ok", headers={"X-Internal-Key": TEST_KEY})
    assert res.status_code == 200
    assert res.json() == {"ok": True}


def test_unknown_route_without_key_is_still_401_not_404(client):
    # Không để lộ route nào tồn tại cho request chưa xác thực
    assert client.get("/v1/does-not-exist").status_code == 401


def test_llm_error_becomes_502_without_leaking_details(client):
    res = client.get("/v1/_boom", headers={"X-Internal-Key": TEST_KEY})
    assert res.status_code == 502
    body = res.json()
    assert body["error"]["code"] == "AI_UNAVAILABLE"
    assert "TimeoutError" not in body["error"]["message"]
