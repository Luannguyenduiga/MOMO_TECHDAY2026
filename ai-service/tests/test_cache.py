"""Cache trong bộ nhớ (app/cache.py) và cách router dùng nó."""

import json

from fastapi.testclient import TestClient

from app import cache as cache_mod
from app.cache import MemoryTTLCache
from app.main import create_app
from app.rag.search import ScamIndex
from tests.fakes import TEST_KEY, FakeChat, FakeEmbedder, make_llm, make_settings

H = {"X-Internal-Key": TEST_KEY}

STATS = {
    "month": "2026-11",
    "totalOut": 12400000,
    "totalIn": 15000000,
    "monthlyBudget": 13000000,
    "budgetRemaining": 600000,
    "byCategory": [{"category": "shopping", "amount": 3000000, "changePct": 40}],
    "changeVsLastMonth": 12,
}
SUMMARY = "Tháng 11 bạn chi 12.400.000đ, tăng 12%. Mua sắm tăng 40%. Bạn còn 600.000đ trong ngân sách."


def j(obj) -> str:
    return json.dumps(obj, ensure_ascii=False)


def _client(outputs, **settings):
    fake = FakeChat(outputs)
    llm = make_llm(fake, embedder=FakeEmbedder(RuntimeError("no network")))
    app = create_app(settings=make_settings(**settings), llm=llm, rag=ScamIndex([]))
    return TestClient(app), fake, app


# ---------- MemoryTTLCache ----------


def test_make_key_is_stable_and_depends_on_endpoint_and_body():
    k = MemoryTTLCache.make_key
    assert k("/chat", {"a": 1, "b": 2}) == k("/chat", {"b": 2, "a": 1})  # thứ tự khoá không quan trọng
    assert k("/chat", {"a": 1}) != k("/summarize-month", {"a": 1})
    assert k("/chat", {"a": 1}) != k("/chat", {"a": 2})


def test_get_set_and_expiry(monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(cache_mod.time, "monotonic", lambda: now[0])
    c = MemoryTTLCache(make_settings(cache_ttl_seconds=10))

    assert c.get("k") == (False, None)
    c.set("k", "v")
    assert c.get("k") == (True, "v")

    now[0] += 10  # đúng hạn là hết
    assert c.get("k") == (False, None)
    assert c.stats()["hits"] == 1 and c.stats()["misses"] == 2


def test_evicts_least_recently_used_when_full():
    c = MemoryTTLCache(make_settings(cache_max_items=2))
    c.set("a", 1)
    c.set("b", 2)
    c.get("a")  # a vừa dùng, b là cũ nhất
    c.set("c", 3)
    assert c.get("b") == (False, None)
    assert c.get("a") == (True, 1)
    assert c.get("c") == (True, 3)


def test_disabled_cache_never_stores():
    c = MemoryTTLCache(make_settings(cache_enabled=False))
    c.set("k", "v")
    assert c.get("k") == (False, None)


# ---------- qua endpoint ----------


def test_same_request_twice_calls_llm_once():
    c, fake, app = _client([j({"summary": SUMMARY})])
    first = c.post("/v1/summarize-month", json={"stats": STATS}, headers=H)
    second = c.post("/v1/summarize-month", json={"stats": STATS}, headers=H)
    assert first.status_code == second.status_code == 200
    assert first.json() == second.json() == {"summary": SUMMARY}
    assert len(fake.calls) == 1
    assert app.state.cache.stats()["hits"] == 1


def test_different_body_is_not_a_cache_hit():
    other = {**STATS, "totalOut": 12500000}
    summary2 = "Tháng 11 bạn chi 12.500.000đ, tăng 12%. Mua sắm tăng 40%. Bạn còn 600.000đ trong ngân sách."
    c, fake, _ = _client([j({"summary": SUMMARY}), j({"summary": summary2})])
    c.post("/v1/summarize-month", json={"stats": STATS}, headers=H)
    res = c.post("/v1/summarize-month", json={"stats": other}, headers=H)
    assert res.json() == {"summary": summary2}
    assert len(fake.calls) == 2


def test_errors_are_not_cached():
    bad = j({"summary": "Bạn chi 99.000.000đ. Hết tiền rồi."})  # số bịa → 502 sau 2 lần
    c, fake, app = _client([bad, bad, j({"summary": SUMMARY})])
    assert c.post("/v1/summarize-month", json={"stats": STATS}, headers=H).status_code == 502
    res = c.post("/v1/summarize-month", json={"stats": STATS}, headers=H)
    assert res.status_code == 200
    assert res.json() == {"summary": SUMMARY}
    assert len(fake.calls) == 3
    assert app.state.cache.stats()["items"] == 1


def test_each_app_has_its_own_cache():
    c1, fake1, _ = _client([j({"summary": SUMMARY})])
    c2, fake2, _ = _client([j({"summary": SUMMARY})])
    c1.post("/v1/summarize-month", json={"stats": STATS}, headers=H)
    c2.post("/v1/summarize-month", json={"stats": STATS}, headers=H)
    assert len(fake1.calls) == 1 and len(fake2.calls) == 1
