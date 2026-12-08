from datetime import date

from app.trends import compute_trends

TODAY = date(2026, 12, 8)


def spend(amount, on, category="food"):
    return {"amountPaise": amount, "category": category, "spentOn": on}


def test_daily_has_30_days_oldest_first_with_zeros():
    r = compute_trends(TODAY, [spend(500, TODAY), spend(300, date(2026, 12, 6))])
    daily = r["daily"]
    assert len(daily) == 30
    assert daily[0]["date"] == "2026-11-09"
    assert daily[-1] == {"date": "2026-12-08", "totalPaise": 500}
    assert daily[-3] == {"date": "2026-12-06", "totalPaise": 300}
    assert daily[-2]["totalPaise"] == 0


def test_daily_adds_up_several_expenses_on_one_day():
    r = compute_trends(TODAY, [spend(500, TODAY), spend(250, TODAY, "tea")])
    assert r["daily"][-1]["totalPaise"] == 750


def test_expenses_older_than_30_days_are_not_in_daily():
    r = compute_trends(TODAY, [spend(999, date(2026, 11, 8))])
    assert sum(d["totalPaise"] for d in r["daily"]) == 0


def test_monthly_has_12_months_ending_this_month():
    r = compute_trends(TODAY, [spend(1000, date(2026, 12, 2)), spend(400, date(2026, 1, 15))])
    monthly = r["monthly"]
    assert len(monthly) == 12
    assert monthly[0] == {"month": "2026-01", "totalPaise": 400}
    assert monthly[-1] == {"month": "2026-12", "totalPaise": 1000}


def test_monthly_crosses_the_year_boundary():
    r = compute_trends(date(2026, 2, 10), [spend(700, date(2025, 3, 5))])
    months = [m["month"] for m in r["monthly"]]
    assert months[0] == "2025-03" and months[-1] == "2026-02"
    assert r["monthly"][0]["totalPaise"] == 700


def test_future_expenses_are_ignored_everywhere():
    r = compute_trends(TODAY, [spend(800, date(2026, 12, 9))])
    assert r["monthly"][-1]["totalPaise"] == 0
    assert r["categoriesThisMonth"] == []


def test_today_vs_yesterday():
    r = compute_trends(TODAY, [spend(600, TODAY), spend(400, date(2026, 12, 7))])
    c = r["todayVsYesterday"]
    assert c["todayPaise"] == 600 and c["yesterdayPaise"] == 400
    assert c["differencePaise"] == 200
    assert c["changePercent"] == 50.0


def test_today_vs_yesterday_when_yesterday_was_zero():
    c = compute_trends(TODAY, [spend(600, TODAY)])["todayVsYesterday"]
    assert c["changePercent"] is None and c["differencePaise"] == 600


def test_spending_less_gives_a_negative_change():
    c = compute_trends(TODAY, [spend(300, TODAY), spend(400, date(2026, 12, 7))])["todayVsYesterday"]
    assert c["differencePaise"] == -100 and c["changePercent"] == -25.0


def test_month_vs_last_month_uses_the_same_days_for_fairness():
    r = compute_trends(
        TODAY,
        [
            spend(1000, date(2026, 12, 3)),  # this month
            spend(600, date(2026, 11, 5)),  # last month, inside days 1-8
            spend(900, date(2026, 11, 20)),  # last month, after day 8
        ],
    )
    c = r["monthVsLastMonth"]
    assert c["thisMonthPaise"] == 1000
    assert c["lastMonthPaise"] == 1500
    assert c["lastMonthSameDaysPaise"] == 600
    assert c["differencePaise"] == 400
    assert c["changePercent"] == 66.7


def test_last_month_shorter_than_today_is_capped():
    # On 30 March, last month (February 2026) only has 28 days.
    r = compute_trends(
        date(2026, 3, 30), [spend(500, date(2026, 2, 28)), spend(100, date(2026, 3, 30))]
    )
    assert r["monthVsLastMonth"]["lastMonthSameDaysPaise"] == 500


def test_january_compares_with_december_of_last_year():
    r = compute_trends(date(2026, 1, 10), [spend(250, date(2025, 12, 4))])
    c = r["monthVsLastMonth"]
    assert c["lastMonthPaise"] == 250 and c["lastMonthSameDaysPaise"] == 250


def test_categories_this_month_biggest_first():
    r = compute_trends(
        TODAY,
        [
            spend(300, TODAY, "tea"),
            spend(900, date(2026, 12, 2), "food"),
            spend(400, date(2026, 12, 4), "tea"),
            spend(5000, date(2026, 11, 28), "dress"),  # last month, left out
        ],
    )
    assert r["categoriesThisMonth"] == [
        {"category": "food", "totalPaise": 900},
        {"category": "tea", "totalPaise": 700},
    ]


def test_no_expenses_gives_zeros_not_errors():
    r = compute_trends(TODAY, [])
    assert len(r["daily"]) == 30 and len(r["monthly"]) == 12
    assert r["monthVsLastMonth"]["changePercent"] is None
    assert r["categoriesThisMonth"] == []