from datetime import date

from app.budget import AMBER, GREEN, RED, compute_budget, status_for

TODAY = date(2026, 12, 8)  # December has 31 days, so 24 days left including today
RS = 100  # paise per rupee


def run(**over):
    args = dict(
        saving_target_paise=2000 * RS,
        cover_from_savings=True,
        incomes=[{"amountPaise": 25000 * RS, "receivedOn": date(2026, 12, 1)}],
        bills=[{"amountPaise": 8000 * RS, "active": True}],
        expenses=[],
        savings_balance_paise=0,
    )
    args.update(over)
    return compute_budget(TODAY, **args)


def spend(amount_paise, on):
    return {"amountPaise": amount_paise, "spentOn": on}


# ---- status colours -------------------------------------------------------


def test_status_boundaries():
    assert status_for(0, 1000) == GREEN
    assert status_for(799, 1000) == GREEN
    assert status_for(800, 1000) == AMBER  # exactly 80%
    assert status_for(1000, 1000) == AMBER  # exactly 100% is not over
    assert status_for(1001, 1000) == RED


def test_status_with_no_limit():
    assert status_for(0, 0) == GREEN
    assert status_for(1, 0) == RED
    assert status_for(1, -500) == RED


# ---- allowance ------------------------------------------------------------


def test_month_allowance_is_income_minus_bills_minus_saving_target():
    r = run()
    assert r["monthAllowancePaise"] == (25000 - 8000 - 2000) * RS  # 15,000
    assert r["monthLeftPaise"] == 15000 * RS
    assert r["daysInMonth"] == 31 and r["daysLeft"] == 24


def test_daily_limit_shares_what_is_left_over_remaining_days():
    # 700 spent on 1-7 Dec, 40 today: this morning 14,300 was left, over 24 days.
    r = run(expenses=[spend(700 * RS, date(2026, 12, 3)), spend(40 * RS, TODAY)])
    assert r["dailyLimitPaise"] == (14300 * RS) // 24 == 59583
    assert r["spentTodayPaise"] == 4000
    assert r["todayLeftPaise"] == 59583 - 4000
    assert r["spentMonthPaise"] == 74000
    assert r["monthLeftPaise"] == 1500000 - 74000
    assert r["todayStatus"] == GREEN and r["monthStatus"] == GREEN


def test_daily_limit_does_not_shrink_as_you_spend_today():
    a = run(expenses=[spend(100 * RS, TODAY)])
    b = run(expenses=[spend(500 * RS, TODAY)])
    assert a["dailyLimitPaise"] == b["dailyLimitPaise"] == (15000 * RS) // 24


def test_today_status_changes_at_80_and_100_percent():
    def status(spent):
        return run(expenses=[spend(spent, TODAY)])["todayStatus"]

    assert run()["dailyLimitPaise"] == (15000 * RS) // 24 == 62500
    assert status(49999) == GREEN
    assert status(50000) == AMBER  # 80% of 62,500
    assert status(62500) == AMBER
    assert status(62501) == RED


def test_last_day_of_month_gives_the_whole_remainder():
    r = compute_budget(
        date(2026, 12, 31),
        saving_target_paise=0,
        cover_from_savings=True,
        incomes=[{"amountPaise": 3000 * RS, "receivedOn": date(2026, 12, 1)}],
        bills=[],
        expenses=[spend(1000 * RS, date(2026, 12, 20))],
        savings_balance_paise=0,
    )
    assert r["daysLeft"] == 1
    assert r["dailyLimitPaise"] == 2000 * RS


# ---- what counts ----------------------------------------------------------


def test_only_this_months_income_up_to_today_counts():
    r = run(
        incomes=[
            {"amountPaise": 25000 * RS, "receivedOn": date(2026, 12, 1)},
            {"amountPaise": 99999 * RS, "receivedOn": date(2026, 11, 30)},  # last month
            {"amountPaise": 99999 * RS, "receivedOn": date(2026, 12, 20)},  # not received yet
        ]
    )
    assert r["incomePaise"] == 25000 * RS


def test_daily_wage_entries_add_up():
    r = run(
        incomes=[{"amountPaise": 700 * RS, "receivedOn": date(2026, 12, d)} for d in range(1, 9)]
    )
    assert r["incomePaise"] == 8 * 700 * RS


def test_paused_bills_are_ignored():
    r = run(
        bills=[
            {"amountPaise": 8000 * RS, "active": True},
            {"amountPaise": 500 * RS, "active": False},
        ]
    )
    assert r["billsPaise"] == 8000 * RS


def test_other_months_and_future_expenses_do_not_count():
    r = run(
        expenses=[
            spend(300 * RS, date(2026, 11, 30)),
            spend(300 * RS, date(2026, 12, 9)),
            spend(300 * RS, date(2026, 12, 5)),
        ]
    )
    assert r["spentMonthPaise"] == 300 * RS


# ---- overspending and savings --------------------------------------------


def test_overspend_is_taken_from_savings():
    r = run(expenses=[spend(16000 * RS, date(2026, 12, 4))], savings_balance_paise=600 * RS)
    assert r["overspendPaise"] == 1000 * RS  # 16,000 spent, 15,000 allowed
    assert r["coveredFromSavingsPaise"] == 600 * RS
    assert r["uncoveredPaise"] == 400 * RS
    assert r["savingsAfterCoverPaise"] == 0
    assert r["monthStatus"] == RED


def test_savings_cover_the_whole_overspend_when_big_enough():
    r = run(expenses=[spend(16000 * RS, date(2026, 12, 4))], savings_balance_paise=5000 * RS)
    assert r["coveredFromSavingsPaise"] == 1000 * RS
    assert r["uncoveredPaise"] == 0
    assert r["savingsAfterCoverPaise"] == 4000 * RS


def test_cover_can_be_turned_off():
    r = run(
        expenses=[spend(16000 * RS, date(2026, 12, 4))],
        savings_balance_paise=5000 * RS,
        cover_from_savings=False,
    )
    assert r["coveredFromSavingsPaise"] == 0
    assert r["uncoveredPaise"] == 1000 * RS
    assert r["savingsAfterCoverPaise"] == 5000 * RS


def test_no_overspend_means_nothing_taken_from_savings():
    r = run(expenses=[spend(100 * RS, TODAY)], savings_balance_paise=5000 * RS)
    assert r["overspendPaise"] == 0 and r["coveredFromSavingsPaise"] == 0


# ---- nothing received yet -------------------------------------------------


def test_no_income_yet_means_no_allowance():
    r = run(incomes=[])
    assert r["monthAllowancePaise"] == -10000 * RS
    assert r["dailyLimitPaise"] == 0
    assert r["todayStatus"] == GREEN and r["monthStatus"] == GREEN
    r = run(incomes=[], expenses=[spend(50 * RS, TODAY)])
    assert r["todayStatus"] == RED and r["monthStatus"] == RED