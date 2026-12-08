import copy

import pytest

from app import create_app

KEY = "test-key-1234567890"
HEADERS = {"X-Analytics-Key": KEY}

PAYLOAD = {
    "today": "2026-12-08",
    "user": {"monthlySavingTargetPaise": 200000, "coverOverspendFromSavings": True},
    "savingsBalancePaise": 70000,
    "incomes": [{"amountPaise": 2500000, "receivedOn": "2026-12-01"}],
    "bills": [{"amountPaise": 800000, "active": True}],
    "expenses": [
        {"amountPaise": 70000, "category": "food", "spentOn": "2026-12-03"},
        {"amountPaise": 4000, "category": "tea", "spentOn": "2026-12-08"},
        {"amountPaise": 60000, "category": "dress", "spentOn": "2026-11-20"},
    ],
    "dues": [
        {"id": 1, "title": "Credit card", "amountPaise": 520000, "dueOn": "2026-12-05", "paid": False},
        {"id": 2, "title": "Fee", "amountPaise": 10000, "dueOn": "2026-12-10", "paid": False},
        {"id": 3, "title": "Old", "amountPaise": 100, "dueOn": "2026-11-01", "paid": True},
    ],
}


@pytest.fixture
def client():
    return create_app({"ANALYTICS_KEY": KEY, "TESTING": True}).test_client()


def post(client, payload, headers=HEADERS):
    return client.post("/v1/summary", json=payload, headers=headers)


def changed(**changes):
    payload = copy.deepcopy(PAYLOAD)
    payload.update(changes)
    return payload


def test_needs_the_key(client):
    assert post(client, PAYLOAD, headers={}).status_code == 401
    assert post(client, PAYLOAD, headers={"X-Analytics-Key": "wrong-key-1234567890"}).status_code == 401


def test_full_summary(client):
    res = post(client, PAYLOAD)
    assert res.status_code == 200
    body = res.get_json()

    budget = body["budget"]
    assert budget["monthAllowancePaise"] == 1500000
    assert budget["spentMonthPaise"] == 74000
    assert budget["spentTodayPaise"] == 4000
    assert budget["dailyLimitPaise"] == (1500000 - 70000) // 24
    assert budget["todayStatus"] == "green"

    trends = body["trends"]
    assert len(trends["daily"]) == 30 and len(trends["monthly"]) == 12
    assert trends["monthVsLastMonth"]["lastMonthPaise"] == 60000
    assert [c["category"] for c in trends["categoriesThisMonth"]] == ["food", "tea"]

    notes = body["notifications"]
    assert [n["id"] for n in notes["notifications"]] == [1, 2]  # paid due left out
    assert notes["badgeCount"] == 2 and notes["overdueCount"] == 1


def test_empty_lists_are_fine(client):
    res = post(client, changed(incomes=[], bills=[], expenses=[], dues=[]))
    assert res.status_code == 200
    assert res.get_json()["notifications"]["badgeCount"] == 0


def test_body_must_be_a_json_object(client):
    assert client.post("/v1/summary", data="not json", headers=HEADERS).status_code == 400
    assert post(client, [1, 2, 3]).status_code == 400
    assert client.post("/v1/summary", headers=HEADERS).status_code == 400


def test_get_is_not_allowed(client):
    assert client.get("/v1/summary", headers=HEADERS).status_code == 405


@pytest.mark.parametrize(
    "payload",
    [
        changed(today="08-12-2026"),
        changed(today="2026-02-30"),
        changed(today=20261208),
        changed(user={"monthlySavingTargetPaise": -1, "coverOverspendFromSavings": True}),
        changed(user={"monthlySavingTargetPaise": 12.5, "coverOverspendFromSavings": True}),
        changed(user={"monthlySavingTargetPaise": 0, "coverOverspendFromSavings": "yes"}),
        changed(savingsBalancePaise="100"),
        changed(incomes=[{"amountPaise": True, "receivedOn": "2026-12-01"}]),
        changed(incomes=[{"amountPaise": 100, "receivedOn": "yesterday"}]),
        changed(bills=[{"amountPaise": 100}]),
        changed(expenses=[{"amountPaise": 100, "category": "", "spentOn": "2026-12-01"}]),
        changed(expenses=[{"amountPaise": 100, "category": "x" * 41, "spentOn": "2026-12-01"}]),
        changed(expenses="none"),
        changed(expenses=["a string"]),
        changed(dues=[{"id": "1", "title": "x", "amountPaise": 1, "dueOn": "2026-12-01", "paid": False}]),
        changed(dues=[{"id": 1, "title": "x", "amountPaise": 10**13, "dueOn": "2026-12-01", "paid": False}]),
    ],
)
def test_bad_data_is_refused_with_a_clear_message(client, payload):
    res = post(client, payload)
    assert res.status_code == 400
    body = res.get_json()
    assert body["error"] == "Invalid data."
    assert len(body["details"]) >= 1


def test_missing_fields_are_listed(client):
    res = post(client, {})
    details = res.get_json()["details"]
    assert any(d.startswith("today") for d in details)
    assert any(d.startswith("user") for d in details)
    assert any(d.startswith("expenses") for d in details)


def test_error_list_is_capped(client):
    bad = [{"amountPaise": "x", "category": "", "spentOn": "no"}] * 500
    details = post(client, changed(expenses=bad)).get_json()["details"]
    assert len(details) == 20


def test_negative_savings_balance_is_allowed(client):
    assert post(client, changed(savingsBalancePaise=-500)).status_code == 200


def test_too_many_items_is_refused(client):
    many = [{"amountPaise": 1, "active": True}] * 501
    assert post(client, changed(bills=many)).status_code == 400