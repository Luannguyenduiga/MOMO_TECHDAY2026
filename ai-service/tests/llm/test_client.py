import numpy as np
import pytest
from pydantic import BaseModel

from app.llm import LLMError, OutputRejected, parse_json_output
from tests.fakes import FakeChat, FakeEmbedder, make_llm, make_settings


class Answer(BaseModel):
    text: str


MSG = [{"role": "user", "content": "hi"}]


# ---------- parse_json_output ----------


def test_parse_plain_json():
    assert parse_json_output('{"text": "a"}', Answer).text == "a"


def test_parse_json_inside_code_fence():
    assert parse_json_output('```json\n{"text": "a"}\n```', Answer).text == "a"


@pytest.mark.parametrize("raw", [None, "", "   ", "not json", '{"other": 1}', "[1, 2]"])
def test_parse_invalid_output_raises_value_error(raw):
    with pytest.raises(ValueError):
        parse_json_output(raw, Answer)


# ---------- chat_json: retry định dạng ----------


async def test_valid_output_first_try_calls_model_once():
    primary = FakeChat(['{"text": "ok"}'])
    result = await make_llm(primary).chat_json(MSG, Answer)
    assert result.text == "ok"
    assert len(primary.calls) == 1


async def test_invalid_then_valid_output_retries_once():
    primary = FakeChat(["oops", '{"text": "ok"}'])
    result = await make_llm(primary).chat_json(MSG, Answer)
    assert result.text == "ok"
    assert len(primary.calls) == 2


async def test_invalid_output_twice_raises_and_does_not_use_fallback():
    primary = FakeChat(["oops", '{"wrong": 1}'])
    fallback = FakeChat(['{"text": "fb"}'])
    with pytest.raises(LLMError):
        await make_llm(primary, fallback=fallback).chat_json(MSG, Answer)
    assert len(primary.calls) == 2
    assert fallback.calls == []


async def test_validate_rejection_triggers_one_regeneration():
    primary = FakeChat(['{"text": "bad 999"}', '{"text": "good"}'])

    def validate(a: Answer) -> None:
        if "999" in a.text:
            raise OutputRejected("invented number")

    result = await make_llm(primary).chat_json(MSG, Answer, validate=validate)
    assert result.text == "good"
    assert len(primary.calls) == 2


async def test_validate_rejection_twice_raises():
    primary = FakeChat(['{"text": "bad"}', '{"text": "bad"}'])

    def validate(_: Answer) -> None:
        raise OutputRejected("always bad")

    with pytest.raises(LLMError):
        await make_llm(primary).chat_json(MSG, Answer, validate=validate)
    assert len(primary.calls) == 2


# ---------- chat_json: lỗi model và dự phòng ----------


async def test_primary_error_switches_to_fallback():
    primary = FakeChat([TimeoutError("slow")])
    fallback = FakeChat(['{"text": "fb"}'])
    result = await make_llm(primary, fallback=fallback).chat_json(MSG, Answer)
    assert result.text == "fb"
    assert len(primary.calls) == 1
    assert len(fallback.calls) == 1


async def test_primary_error_without_fallback_raises():
    primary = FakeChat([ConnectionError("down")])
    with pytest.raises(LLMError):
        await make_llm(primary).chat_json(MSG, Answer)
    assert len(primary.calls) == 1


async def test_both_providers_error_raises():
    primary = FakeChat([RuntimeError("429")])
    fallback = FakeChat([RuntimeError("500")])
    with pytest.raises(LLMError):
        await make_llm(primary, fallback=fallback).chat_json(MSG, Answer)


async def test_no_time_left_skips_fallback():
    # Lần gọi đầu "tốn" hết ngân sách thời gian -> không gọi dự phòng
    now = [0.0]
    primary = FakeChat([TimeoutError("slow")])
    fallback = FakeChat(['{"text": "fb"}'])
    llm = make_llm(primary, fallback=fallback, clock=lambda: now[0])

    original = primary.chat.completions.create

    async def slow_create(**kwargs):
        now[0] += 3.4
        return await original(**kwargs)

    primary.chat.completions.create = slow_create
    with pytest.raises(LLMError):
        await llm.chat_json(MSG, Answer)
    assert fallback.calls == []


async def test_call_timeout_never_exceeds_remaining_budget():
    now = [0.0]
    primary = FakeChat(["oops", '{"text": "ok"}'])
    llm = make_llm(primary, settings=make_settings(request_budget_seconds=3.6), clock=lambda: now[0])

    original = primary.chat.completions.create

    async def tick_create(**kwargs):
        now[0] += 2.0
        return await original(**kwargs)

    primary.chat.completions.create = tick_create
    await llm.chat_json(MSG, Answer)
    assert primary.calls[0]["timeout"] == pytest.approx(3.0)
    assert primary.calls[1]["timeout"] == pytest.approx(1.6)


async def test_request_uses_json_mode_and_max_tokens():
    primary = FakeChat(['{"text": "ok"}'])
    await make_llm(primary).chat_json(MSG, Answer, max_tokens=200)
    call = primary.calls[0]
    assert call["response_format"] == {"type": "json_object"}
    assert call["max_tokens"] == 200
    assert call["messages"][0]["role"] == "system"
    assert call["messages"][1:] == MSG


async def test_reasoning_effort_sent_only_when_provider_sets_it():
    from app.llm import LLMClient, Provider

    with_effort = FakeChat(['{"text": "ok"}'])
    llm = LLMClient(make_settings(), primary=Provider("p", with_effort, "m", "minimal"),
                    vision=Provider("v", with_effort, "m"), embedder=Provider("e", FakeEmbedder([[1.0]]), "e"))
    await llm.chat_json(MSG, Answer)
    assert with_effort.calls[0]["reasoning_effort"] == "minimal"

    without = FakeChat(['{"text": "ok"}'])
    await make_llm(without).chat_json(MSG, Answer)
    assert "reasoning_effort" not in without.calls[0]


async def test_vision_uses_vision_model_without_text_fallback():
    primary = FakeChat(['{"text": "img"}'])
    fallback = FakeChat([])
    await make_llm(primary, fallback=fallback).chat_json(MSG, Answer, use_vision=True)
    assert primary.calls[0]["model"] == "fake-vision"


# ---------- embed ----------


async def test_embed_returns_l2_normalized_matrix():
    emb = FakeEmbedder([[3.0, 4.0], [0.0, 2.0]])
    vectors = await make_llm(FakeChat([]), embedder=emb).embed(["a", "b"])
    assert vectors.shape == (2, 2)
    np.testing.assert_allclose(np.linalg.norm(vectors, axis=1), [1.0, 1.0], rtol=1e-6)


async def test_embed_provider_error_raises_llm_error():
    emb = FakeEmbedder(ConnectionError("ollama down"))
    with pytest.raises(LLMError):
        await make_llm(FakeChat([]), embedder=emb).embed(["a"])


async def test_embed_wrong_count_raises_llm_error():
    emb = FakeEmbedder([[1.0, 0.0]])
    with pytest.raises(LLMError):
        await make_llm(FakeChat([]), embedder=emb).embed(["a", "b"])
