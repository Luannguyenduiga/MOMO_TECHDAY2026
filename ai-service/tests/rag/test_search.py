import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.rag.corpus import load_scams
from app.rag.search import ScamIndex, normalize
from tests.fakes import TEST_KEY, FakeChat, FakeEmbedder, make_llm, make_settings

SCAMS = [
    {
        "id": "scam_task",
        "title": "Lừa làm nhiệm vụ nhận hoa hồng",
        "signs": ["Yêu cầu nạp tiền để nhận nhiệm vụ lớn hơn"],
        "keywords": ["nhiem vu", "hoa hong", "nap tien"],
        "source": "Bộ Công an",
        "url": None,
    },
    {
        "id": "scam_shipper",
        "title": "Giả shipper giao hàng thu phí",
        "signs": ["Gọi điện báo có đơn hàng cần chuyển phí ship trước"],
        "keywords": ["shipper", "phi ship", "don hang"],
        "source": "Ngân hàng Nhà nước",
        "url": "https://example.vn/canh-bao",
    },
    {
        "id": "scam_loan",
        "title": "App vay tiền giả",
        "signs": ["Bắt đóng phí giải ngân trước khi nhận khoản vay"],
        "keywords": ["vay tien", "giai ngan"],
        "source": "Bộ Công an",
        "url": None,
    },
]
VECTORS = np.eye(3, dtype=np.float32)


def _index(vectors=VECTORS) -> ScamIndex:
    return ScamIndex(SCAMS, vectors)


# ---------- Chuẩn hoá ----------


def test_normalize_strips_vietnamese_accents_and_punctuation():
    assert normalize("Nạp TIỀN để Đặt đơn!!") == "nap tien de dat don"


# ---------- Embedding ----------


async def test_embedding_search_ranks_by_cosine_and_respects_top_k():
    llm = make_llm(FakeChat([]), embedder=FakeEmbedder([[0.1, 0.9, 0.3]]))
    matches = await _index().search("bất kỳ", 2, llm)
    assert [m.id for m in matches] == ["scam_shipper", "scam_loan"]
    assert matches[0].score > matches[1].score
    assert matches[0].source == "Ngân hàng Nhà nước"
    assert matches[0].url == "https://example.vn/canh-bao"


async def test_index_vectors_are_renormalized():
    idx = ScamIndex(SCAMS, VECTORS * 5)
    llm = make_llm(FakeChat([]), embedder=FakeEmbedder([[1.0, 0.0, 0.0]]))
    assert (await idx.search("x", 1, llm))[0].score == pytest.approx(1.0)


async def test_embedding_failure_falls_back_to_keywords():
    embedder = FakeEmbedder(TimeoutError())
    llm = make_llm(FakeChat([]), embedder=embedder)
    matches = await _index().search("Họ bắt tôi nạp tiền để làm nhiệm vụ nhận hoa hồng", 3, llm)
    assert embedder.calls, "phải thử embedding trước"
    assert matches[0].id == "scam_task"


async def test_embedding_dimension_mismatch_falls_back_to_keywords():
    llm = make_llm(FakeChat([]), embedder=FakeEmbedder([[1.0, 0.0]]))
    matches = await _index().search("shipper đòi phí ship", 1, llm)
    assert [m.id for m in matches] == ["scam_shipper"]


async def test_without_vectors_never_calls_embedding():
    embedder = FakeEmbedder([[1.0, 0.0, 0.0]])
    llm = make_llm(FakeChat([]), embedder=embedder)
    matches = await ScamIndex(SCAMS).search("app vay tiền bắt đóng phí giải ngân", 1, llm)
    assert embedder.calls == []
    assert matches[0].id == "scam_loan"


def test_vectors_must_match_corpus_size():
    with pytest.raises(ValueError):
        ScamIndex(SCAMS, np.eye(2, dtype=np.float32))


# ---------- Từ khoá ----------


def test_keyword_search_matches_unaccented_query_and_scores_in_range():
    matches = _index().keyword_search("nap tien lam nhiem vu", 3)
    assert matches[0].id == "scam_task"
    assert all(0 < m.score <= 1 for m in matches)


def test_single_word_keyword_is_not_counted_twice():
    # "shipper" là từ khoá một chữ: chỉ tính trong phần trùng từ (0.5), không cộng thêm 0.25 cụm
    assert _index().keyword_search("shipper", 1)[0].score == pytest.approx(0.5)


def test_rare_words_outweigh_common_words():
    # "phí" có ở 2/3 thủ đoạn, "ship" chỉ có ở shipper → shipper phải đứng đầu dù loan cũng khớp "phí"
    matches = _index().keyword_search("phí ship", 2)
    assert matches[0].id == "scam_shipper"
    assert matches[0].score > matches[1].score


def test_keyword_search_returns_nothing_when_no_overlap():
    assert _index().keyword_search("thời tiết hôm nay đẹp quá", 3) == []
    assert _index().keyword_search("!!! ...", 3) == []


# ---------- Nạp từ file ----------


def test_load_real_index_matches_corpus():
    idx = ScamIndex.load("gemini-embedding-001")
    assert len(idx.scams) == len(load_scams())
    assert idx.vectors is not None, "data/scams_index.npz lệch với scams.json, chạy lại build_index.py"


def test_load_with_other_embedding_model_uses_keywords_only():
    assert ScamIndex.load("bge-m3").vectors is None


def test_load_without_index_file_uses_keywords_only(tmp_path):
    assert ScamIndex.load(index_path=tmp_path / "missing.npz").vectors is None


def test_load_with_mismatched_ids_uses_keywords_only(tmp_path):
    path = tmp_path / "idx.npz"
    np.savez(path, ids=np.array(["other"]), vectors=np.ones((1, 3)), model=np.array("m"))
    assert ScamIndex.load("m", index_path=path).vectors is None


# ---------- Endpoint ----------


@pytest.fixture
def client():
    llm = make_llm(FakeChat([]), embedder=FakeEmbedder([[0.0, 0.0, 1.0]]))
    app = create_app(settings=make_settings(), llm=llm, rag=_index())
    with TestClient(app) as c:
        yield c


def _post(client, body, key=TEST_KEY):
    return client.post("/v1/rag/search", json=body, headers={"X-Internal-Key": key})


def test_endpoint_returns_matches_with_source_and_score(client):
    res = _post(client, {"query": "app vay", "topK": 2})
    assert res.status_code == 200
    matches = res.json()["matches"]
    assert len(matches) == 2
    assert matches[0] == {
        "id": "scam_loan",
        "title": "App vay tiền giả",
        "source": "Bộ Công an",
        "url": None,
        "score": 1.0,
        "via": "embedding",
    }


def test_endpoint_default_top_k_is_3(client):
    assert len(_post(client, {"query": "x"}).json()["matches"]) == 3


@pytest.mark.parametrize("body", [{"query": ""}, {"query": "x", "topK": 0}, {"query": "x", "topK": 11}, {}])
def test_endpoint_rejects_invalid_body(client, body):
    res = _post(client, body)
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "VALIDATION_ERROR"


def test_endpoint_requires_internal_key(client):
    assert _post(client, {"query": "x"}, key="wrong").status_code == 401
