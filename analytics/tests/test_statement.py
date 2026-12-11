from datetime import date

import pytest

from app import create_app
from app.schemas import ValidationError, parse_statement
from app.statement import compute_statement

RS = 100


def exp(amount, category, on):
    return {"amountPaise": amount * RS, "category": category, "spentOn": on}


def inc(amount, on):
    return {"amountPaise": amount * RS, "receivedOn": on}


def sav(amount, kind, on):
    return {"amountPaise": amount * RS, "kind": kind, "entryOn": on}


NOV = date(2026, 11, 1)


def november(**over):
    args = dict(
        incomes=[inc(25000, date(2026, 11, 1)), inc(800, date(2026, 11, 20))],
        expenses=[
            exp(300, "Food", date(2026, 11, 3)),
            exp(200, "food", date(2026, 11, 3)),
            exp(1000, "dress", date(2026, 11, 9)),
            exp(100, "tea", date(2026, 11, 10)),
            exp(5000, "dues", date(2026, 11, 15)),
        ],
        savings=[sav(3000, "deposit", date(2026, 11, 2)), sav(500, "withdraw", date(2026, 11, 12))],
        previous_spent_paise=4000 * RS,
    )
    args.update(over)
    return compute_statement(2026, 11, **args)


def test_totals():
    r = november()
    assert r["month"] == "2026-11"
    assert r["daysInMonth"] == 30
    assert r["receivedPaise"] == 25800 * RS
    assert r["spentPaise"] == 6600 * RS
    assert r["keptPaise"] == 19200 * RS
    assert r["savedDepositedPaise"] == 3000 * RS
    assert r["savedWithdrawnPaise"] == 500 * RS
    assert r["savedNetPaise"] == 2500 * RS
    assert r["hasData"] is True


def test_categories_are_joined_ignoring_case_and_sorted_biggest_first():
    cats = november()["categories"]
    assert [(c["category"], c["totalPaise"]) for c in cats] == [
        ("dues", 5000 * RS),
        ("dress", 1000 * RS),
        ("food", 500 * RS),
        ("tea", 100 * RS),
    ]
    assert cats[0]["sharePercent"] == 75.8
    assert sum(c["sharePercent"] for c in cats) == pytest.approx(100, abs=0.5)


def test_biggest_day_average_and_days_without_spending():
    r = november()
    assert r["biggestDay"] == {"date": "2026-11-15", "totalPaise": 5000 * RS}
    assert r["averagePerDayPaise"] == (6600 * RS) // 30
    assert r["noSpendDays"] == 30 - 4  # spent on the 3rd, 9th, 10th and 15th


def test_comparison_with_the_month_before():
    r = november()
    assert r["previousSpentPaise"] == 4000 * RS
    assert r["spentChangePaise"] == 2600 * RS
    assert r["spentChangePercent"] == 65.0
    # nothing spent before: no percentage, just the difference
    r = november(previous_spent_paise=0)
    assert r["spentChangePercent"] is None
    assert r["spentChangePaise"] == 6600 * RS


def test_rows_from_other_months_are_ignored():
    r = november(
        incomes=[inc(25000, date(2026, 10, 31)), inc(100, date(2026, 11, 5))],
        expenses=[exp(999, "food", date(2026, 12, 1)), exp(50, "tea", date(2026, 11, 5))],
        savings=[sav(777, "deposit", date(2026, 10, 30))],
    )
    assert r["receivedPaise"] == 100 * RS
    assert r["spentPaise"] == 50 * RS
    assert r["savedNetPaise"] == 0


def test_an_empty_month():
    r = compute_statement(2026, 2, [], [], [], 0)
    assert r["hasData"] is False
    assert r["daysInMonth"] == 28
    assert r["categories"] == []
    assert r["biggestDay"] is None
    assert r["noSpendDays"] == 28
    assert r["averagePerDayPaise"] == 0
    assert r["keptPaise"] == 0


def test_spending_more_than_received_gives_a_negative_kept():
    r = november(incomes=[inc(100, date(2026, 11, 1))])
    assert r["keptPaise"] == (100 - 6600) * RS


def test_the_biggest_day_tie_goes_to_the_earlier_date():
    r = compute_statement(
        2026, 11, [], [exp(100, "a", date(2026, 11, 20)), exp(100, "b", date(2026, 11, 5))], [], 0
    )
    assert r["biggestDay"]["date"] == "2026-11-05"


KEY = "test-key-1234567890"
HEADERS = {"X-Analytics-Key": KEY}
PAYLOAD = {
    "month": "2026-11",
    "previousSpentPaise": 400000,
    "incomes": [{"amountPaise": 2500000, "receivedOn": "2026-11-01"}],
    "expenses": [{"amountPaise": 30000, "category": "Food", "spentOn": "2026-11-03"}],
    "savings": [{"amountPaise": 300000, "kind": "deposit", "entryOn": "2026-11-02"}],
}


@pytest.fixture
def client():
    return create_app({"ANALYTICS_KEY": KEY, "TESTING": True}).test_client()


def test_route_needs_the_key(client):
    assert client.post("/v1/statement", json=PAYLOAD).status_code == 401


def test_route_returns_the_statement(client):
    res = client.post("/v1/statement", json=PAYLOAD, headers=HEADERS)
    assert res.status_code == 200
    body = res.get_json()
    assert body["month"] == "2026-11"
    assert body["spentPaise"] == 30000
    assert body["categories"][0]["category"] == "food"


@pytest.mark.parametrize(
    "change",
    [
        {"month": "November"},
        {"month": "2026-13"},
        {"month": 202611},
        {"previousSpentPaise": -1},
        {"previousSpentPaise": True},
        {"incomes": "none"},
        {"expenses": [{"amountPaise": 1, "category": "", "spentOn": "2026-11-03"}]},
        {"expenses": [{"amountPaise": 1.5, "category": "x", "spentOn": "2026-11-03"}]},
        {"savings": [{"amountPaise": 1, "kind": "gift", "entryOn": "2026-11-02"}]},
        {"savings": [{"amountPaise": 1, "kind": "deposit", "entryOn": "11/02/2026"}]},
    ],
)
def test_bad_data_is_refused(client, change):
    res = client.post("/v1/statement", json={**PAYLOAD, **change}, headers=HEADERS)
    assert res.status_code == 400
    assert res.get_json()["details"]


def test_not_an_object_is_refused():
    with pytest.raises(ValidationError):
        parse_statement([1, 2])