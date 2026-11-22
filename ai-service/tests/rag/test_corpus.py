from app.rag.corpus import load_scams, scam_text

REQUIRED_GROUPS = {"task", "investment", "fake_shop", "fake_loan", "fake_shipper", "impersonation", "recovery"}


def test_scams_file_is_valid_and_ids_unique():
    scams = load_scams()  # ném lỗi nếu thiếu trường hoặc trùng id
    assert 40 <= len(scams) <= 100


def test_every_scam_has_source_and_list_fields():
    for s in load_scams():
        assert s["source"].strip(), s["id"]
        assert isinstance(s["signs"], list) and s["signs"], s["id"]
        assert isinstance(s["whatToDo"], list) and s["whatToDo"], s["id"]


def test_required_groups_are_covered():
    groups = {s["group"] for s in load_scams()}
    assert REQUIRED_GROUPS <= groups


def test_contract_example_id_exists():
    # API.md dùng "scam_task" làm ví dụ scamMatch
    assert "scam_task" in {s["id"] for s in load_scams()}


def test_scam_text_contains_title_and_signs():
    s = load_scams()[0]
    text = scam_text(s)
    assert s["title"] in text and s["signs"][0] in text
