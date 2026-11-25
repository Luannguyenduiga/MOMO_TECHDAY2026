import pytest

from app.guard import (
    collect_numbers,
    count_sentences,
    find_numbers,
    format_vnd,
    require_grounded_numbers,
    unsupported_numbers,
)
from app.llm import OutputRejected

ALLOWED = collect_numbers(
    {"amount": 4200000, "evidence": "500.000đ → 2.000.000đ", "month": "2026-11", "pct": -5,
     "budget": 13000000, "out": 12400000}
)


@pytest.mark.parametrize(
    "text",
    [
        "Bạn chi 4.200.000đ trong tháng 11.",
        "Khoảng 4,2 triệu, giảm 5%.",
        "Từ 500.000đ lên 2 triệu.",
        "Bạn đã chuyển 3 lần.",  # số trơn nhỏ không bị kiểm
    ],
)
def test_grounded_numbers_pass(text):
    assert unsupported_numbers(text, ALLOWED) == []


@pytest.mark.parametrize("text", ["Bạn chi 3,5 triệu.", "Lãi 30%.", "Còn 600.000đ.", "Tổng 9999"])
def test_made_up_numbers_are_caught(text):
    assert unsupported_numbers(text, ALLOWED)


def test_derived_allows_sum_and_difference():
    # 13.000.000 − 12.400.000 = 600.000
    assert unsupported_numbers("Còn 600.000đ.", ALLOWED, derived=True) == []
    assert unsupported_numbers("Lãi 30%.", ALLOWED, derived=True) == ["30%"]


def test_require_grounded_raises_output_rejected():
    with pytest.raises(OutputRejected):
        require_grounded_numbers("Bạn chi 7.777.000đ", ALLOWED)


def test_number_formats():
    values = {n.text: n.value for n in find_numbers("4.200.000đ, 4,2 triệu, 1,500,000 VND, 5k, 2 tỷ")}
    assert values == {
        "4.200.000đ": 4_200_000,
        "4,2 triệu": 4_200_000,
        "1,500,000 VND": 1_500_000,
        "5k": 5_000,
        "2 tỷ": 2_000_000_000,
    }


def test_sentence_count_ignores_number_separators():
    assert count_sentences("Bạn chi 4.200.000đ. Tăng 4,2%! Ổn nhé.") == 3


def test_format_vnd_matches_backend():
    assert format_vnd(1290000) == "1.290.000đ"
    assert format_vnd(0) == "0đ"
