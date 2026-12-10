from datetime import date

import pytest

from app.budget import GREEN, compute_budget
from app.schemas import ValidationError, parse_summary

TODAY = date(2026, 12, 8)  # 24 days left including today
RS = 100


def run(expenses):
    return compute_budget(
        TODAY,
        saving_target_paise=2000 * RS,
        cover_from_savings=True,
        incomes=[{"amountPaise": 25000 * RS, "receivedOn": date(2026, 12, 1)}],
        bills=[{"amountPaise": 8000 * RS, "active": True}],
        expenses=expenses,
        savings_balance_paise=10000 * RS,
    )


def due(amount, on):
    return {"amountPaise": amount * RS, "spentOn": on, "isDue": True}


def spend(amount, on):
    return {"amountPaise": amount * RS, "spentOn": on}


def test_a_due_paid_today_lowers_the_month_but_not_todays_limit():
    before = run([])
    after = run([due(3000, TODAY)])
    assert after["spentMonthPaise"] == 3000 * RS
    assert after["monthLeftPaise"] == before["monthLeftPaise"] - 3000 * RS
    # Today's limit was fixed this morning, and the due is not "spent today".
    assert after["dailyLimitPaise"] == before["dailyLimitPaise"]
    assert after["spentTodayPaise"] == 0
    assert after["todayStatus"] == GREEN
    assert after["duesPaidTodayPaise"] == 3000 * RS


def test_a_due_paid_yesterday_lowers_todays_limit():
    before = run([])
    after = run([due(2400, date(2026, 12, 7))])
    assert after["dailyLimitPaise"] < before["dailyLimitPaise"]
    # 15,000 - 2,400 = 12,600 shared over 24 days
    assert after["dailyLimitPaise"] == (12600 * RS) // 24
    assert after["duesPaidTodayPaise"] == 0
    assert after["duesPaidMonthPaise"] == 2400 * RS


def test_regular_spending_today_still_counts_against_todays_limit():
    r = run([spend(100, TODAY), due(3000, TODAY)])
    assert r["spentTodayPaise"] == 100 * RS
    assert r["spentMonthPaise"] == 3100 * RS


def test_a_due_bigger_than_the_money_left_is_taken_from_savings():
    r = run([due(18000, TODAY)])  # month allowance is 15,000
    assert r["overspendPaise"] == 3000 * RS
    assert r["coveredFromSavingsPaise"] == 3000 * RS
    assert r["savingsAfterCoverPaise"] == 7000 * RS
    assert r["uncoveredPaise"] == 0


def test_savings_that_are_too_small_leave_part_uncovered():
    r = compute_budget(
        TODAY,
        saving_target_paise=0,
        cover_from_savings=True,
        incomes=[{"amountPaise": 1000 * RS, "receivedOn": date(2026, 12, 1)}],
        bills=[],
        expenses=[due(1800, TODAY)],
        savings_balance_paise=300 * RS,
    )
    assert r["overspendPaise"] == 800 * RS
    assert r["coveredFromSavingsPaise"] == 300 * RS
    assert r["uncoveredPaise"] == 500 * RS


def test_expenses_without_the_flag_behave_as_before():
    r = run([spend(500, TODAY)])
    assert r["spentTodayPaise"] == 500 * RS
    assert r["duesPaidTodayPaise"] == 0


def payload(expense):
    return {
        "today": "2026-12-08",
        "user": {"monthlySavingTargetPaise": 0, "coverOverspendFromSavings": True},
        "savingsBalancePaise": 0,
        "incomes": [],
        "bills": [],
        "expenses": [expense],
        "dues": [],
    }


def test_schema_accepts_a_missing_flag_as_false():
    data = parse_summary(payload({"amountPaise": 100, "category": "tea", "spentOn": "2026-12-08"}))
    assert data["expenses"][0]["isDue"] is False


def test_schema_keeps_a_true_flag():
    data = parse_summary(
        payload({"amountPaise": 100, "category": "dues", "spentOn": "2026-12-08", "isDue": True})
    )
    assert data["expenses"][0]["isDue"] is True


@pytest.mark.parametrize("bad", ["yes", 1, 0, [], {}])
def test_schema_refuses_a_flag_that_is_not_true_or_false(bad):
    with pytest.raises(ValidationError):
        parse_summary(
            payload({"amountPaise": 100, "category": "dues", "spentOn": "2026-12-08", "isDue": bad})
        )

        
def test_when_the_month_is_over_nothing_is_left_to_spend_today():
    r = run([due(18000, TODAY)])  # month allowance is 15,000, so the month is over
    assert r["monthLeftPaise"] < 0
    assert r["todayLeftPaise"] == 0
    assert r["todayStatus"] == "red"


def test_a_month_with_money_left_is_not_capped():
    r = run([due(3000, TODAY)])
    assert r["todayLeftPaise"] == r["dailyLimitPaise"]   




def test_bills_alone_are_not_an_overspend():
    r = compute_budget(
        TODAY,
        saving_target_paise=0,
        cover_from_savings=True,
        incomes=[],
        bills=[{"amountPaise": 4000 * RS, "active": True}],
        expenses=[],
        savings_balance_paise=5000 * RS,
    )
    assert r["overspendPaise"] == 0
    assert r["coveredFromSavingsPaise"] == 0


def test_new_income_clears_the_overspend_first():
    def over(income):
        return compute_budget(
            TODAY,
            saving_target_paise=0,
            cover_from_savings=True,
            incomes=[{"amountPaise": income * RS, "receivedOn": TODAY}],
            bills=[],
            expenses=[spend(1000, TODAY)],
            savings_balance_paise=0,
        )["overspendPaise"]

    assert over(0) == 1000 * RS
    assert over(400) == 600 * RS
    assert over(1000) == 0
    assert over(5000) == 0 

   

def test_today_can_never_be_more_than_the_month_has_left():
    # 25,000 income - 8,000 bills - 2,000 target = 15,000. A 14,800 due paid today leaves 200
    # for the whole month, even though this morning's daily limit was 625.
    r = run([due(14800, TODAY)])
    assert r["dailyLimitPaise"] == (15000 * RS) // 24
    assert r["monthLeftPaise"] == 200 * RS
    assert r["todayLeftPaise"] == 200 * RS         