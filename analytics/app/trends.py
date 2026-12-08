"""Numbers for the charts and the comparison cards. Plain functions, no Flask.

All money is whole paise. Dates are datetime.date objects.
"""

from calendar import monthrange
from collections import defaultdict
from datetime import timedelta


def _add_months(year, month, delta):
    index = year * 12 + (month - 1) + delta
    return index // 12, index % 12 + 1


def _change_percent(now, before):
    """How much 'now' is above (+) or below (-) 'before', in percent. None if before is 0."""
    if before == 0:
        return None
    return round((now - before) * 100 / before, 1)


def compute_trends(today, expenses):
    """expenses: [{"amountPaise", "category", "spentOn"}]. Future dates are ignored."""
    by_day = defaultdict(int)
    by_month = defaultdict(int)
    by_category = defaultdict(int)  # this month only

    for e in expenses:
        d = e["spentOn"]
        if d > today:
            continue
        by_day[d] += e["amountPaise"]
        by_month[(d.year, d.month)] += e["amountPaise"]
        if (d.year, d.month) == (today.year, today.month):
            by_category[e["category"]] += e["amountPaise"]

    # Last 30 days, oldest first, with 0 on days nothing was spent.
    daily = []
    for back in range(29, -1, -1):
        d = today - timedelta(days=back)
        daily.append({"date": d.isoformat(), "totalPaise": by_day.get(d, 0)})

    # Last 12 months, oldest first, ending with this month.
    monthly = []
    for back in range(11, -1, -1):
        y, m = _add_months(today.year, today.month, -back)
        monthly.append({"month": f"{y:04d}-{m:02d}", "totalPaise": by_month.get((y, m), 0)})

    # Today against yesterday.
    yesterday = today - timedelta(days=1)
    today_total = by_day.get(today, 0)
    yesterday_total = by_day.get(yesterday, 0)

    # This month so far against last month. Last month is also given up to the same
    # day number, because comparing 8 days with a full month is not fair.
    ly, lm = _add_months(today.year, today.month, -1)
    cap = min(today.day, monthrange(ly, lm)[1])
    last_full = by_month.get((ly, lm), 0)
    last_to_date = sum(
        total for d, total in by_day.items() if (d.year, d.month) == (ly, lm) and d.day <= cap
    )
    this_month = by_month.get((today.year, today.month), 0)

    categories = sorted(
        ({"category": c, "totalPaise": t} for c, t in by_category.items()),
        key=lambda item: (-item["totalPaise"], item["category"]),
    )

    return {
        "daily": daily,
        "monthly": monthly,
        "todayVsYesterday": {
            "todayPaise": today_total,
            "yesterdayPaise": yesterday_total,
            "differencePaise": today_total - yesterday_total,
            "changePercent": _change_percent(today_total, yesterday_total),
        },
        "monthVsLastMonth": {
            "thisMonthPaise": this_month,
            "lastMonthPaise": last_full,
            "lastMonthSameDaysPaise": last_to_date,
            "differencePaise": this_month - last_to_date,
            "changePercent": _change_percent(this_month, last_to_date),
        },
        "categoriesThisMonth": categories,
    }