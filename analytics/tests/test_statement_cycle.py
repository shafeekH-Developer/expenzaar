from datetime import date

import pytest

from app import create_app
from app.schemas import ValidationError, parse_statement
from app.statement import compute_statement

RS = 100
KEY = "testkey-testkey-1234"


def exp(amount, category, on):
    return {"amountPaise": amount * RS, "category": category, "spentOn": on}


def inc(amount, on):
    return {"amountPaise": amount * RS, "receivedOn": on}


def sav(amount, kind, on):
    return {"amountPaise": amount * RS, "kind": kind, "entryOn": on}


# Pay cycles: a statement from the 13th to the 12th instead of a calendar month.

def test_a_pay_cycle_counts_only_its_own_days():
    result = compute_statement(
        2026,
        12,
        incomes=[inc(30000, date(2026, 12, 13)), inc(500, date(2026, 12, 12))],  # 12th is the old cycle
        expenses=[
            exp(100, "food", date(2026, 12, 12)),  # old cycle
            exp(200, "food", date(2026, 12, 13)),  # first day
            exp(300, "tea", date(2027, 1, 12)),  # last day
            exp(400, "food", date(2027, 1, 13)),  # next cycle
        ],
        savings=[sav(1000, "deposit", date(2027, 1, 1))],
        previous_spent_paise=0,
        start=date(2026, 12, 13),
        end=date(2027, 1, 12),
    )
    assert result["month"] == "2026-12"
    assert result["startDate"] == "2026-12-13"
    assert result["endDate"] == "2027-01-12"
    assert result["daysInMonth"] == 31
    assert result["receivedPaise"] == 30000 * RS
    assert result["spentPaise"] == 500 * RS
    assert result["savedNetPaise"] == 1000 * RS
    assert result["averagePerDayPaise"] == 500 * RS // 31
    assert result["noSpendDays"] == 29


def test_without_a_cycle_it_is_the_calendar_month():
    result = compute_statement(2026, 2, [], [], [], 0)
    assert result["startDate"] == "2026-02-01"
    assert result["endDate"] == "2026-02-28"
    assert result["daysInMonth"] == 28


def _payload(**over):
    body = {"month": "2026-12", "previousSpentPaise": 0, "incomes": [], "expenses": [], "savings": []}
    body.update(over)
    return body


def test_cycle_dates_are_checked():
    ok = parse_statement(_payload(start="2026-12-13", end="2027-01-12"))
    assert ok["start"] == date(2026, 12, 13) and ok["end"] == date(2027, 1, 12)
    assert parse_statement(_payload())["start"] is None
    for bad in (
        {"start": "2026-12-13"},  # end missing
        {"end": "2027-01-12"},  # start missing
        {"start": "2027-01-12", "end": "2026-12-13"},  # backwards
        {"start": "2026-01-01", "end": "2026-12-31"},  # far too long
        {"start": "13/12/2026", "end": "2027-01-12"},
    ):
        with pytest.raises(ValidationError):
            parse_statement(_payload(**bad))


def test_the_route_accepts_a_cycle():
    app = create_app({"TESTING": True, "ANALYTICS_KEY": KEY})
    client = app.test_client()
    res = client.post(
        "/v1/statement",
        json=_payload(start="2026-12-13", end="2027-01-12"),
        headers={"X-Analytics-Key": KEY},
    )
    assert res.status_code == 200
    assert res.get_json()["startDate"] == "2026-12-13"