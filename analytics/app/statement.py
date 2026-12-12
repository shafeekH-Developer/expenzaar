"""The monthly statement: where one month's money came from and where it went.

Plain functions, no Flask. All money is whole paise. Dates are datetime.date objects.
"""

from calendar import monthrange
from collections import defaultdict
from datetime import date

from .trends import _change_percent


def compute_statement(year, month, incomes, expenses, savings, previous_spent_paise, start=None, end=None):
    """incomes: [{"amountPaise", "receivedOn"}]
    expenses: [{"amountPaise", "category", "spentOn"}]   (paid dues count as spending)
    savings:  [{"amountPaise", "kind": "deposit" | "withdraw", "entryOn"}]

    The period is the calendar month, unless start and end (both included) are given: then it is
    that pay cycle, for example 13 December to 12 January. "month" is the month it starts in.
    Anything dated outside the period is ignored, so a wrong row can never leak in.
    """
    if start is None or end is None:
        start = date(year, month, 1)
        end = date(year, month, monthrange(year, month)[1])
    days_in_month = (end - start).days + 1

    def in_month(d):
        return start <= d <= end

    received = sum(i["amountPaise"] for i in incomes if in_month(i["receivedOn"]))

    by_day = defaultdict(int)
    by_category = defaultdict(int)
    for e in expenses:
        if in_month(e["spentOn"]):
            by_day[e["spentOn"]] += e["amountPaise"]
            by_category[e["category"].lower()] += e["amountPaise"]
    spent = sum(by_day.values())

    deposited = sum(s["amountPaise"] for s in savings if s["kind"] == "deposit" and in_month(s["entryOn"]))
    withdrawn = sum(s["amountPaise"] for s in savings if s["kind"] == "withdraw" and in_month(s["entryOn"]))

    categories = [
        {
            "category": name,
            "totalPaise": total,
            # share of everything spent, one decimal (None if nothing was spent)
            "sharePercent": round(total * 100 / spent, 1) if spent else None,
        }
        for name, total in sorted(by_category.items(), key=lambda item: (-item[1], item[0]))
    ]

    biggest_day = None
    if by_day:
        day, total = max(by_day.items(), key=lambda item: (item[1], -item[0].toordinal()))
        biggest_day = {"date": day.isoformat(), "totalPaise": total}

    return {
        "month": f"{year:04d}-{month:02d}",
        "startDate": start.isoformat(),
        "endDate": end.isoformat(),
        "daysInMonth": days_in_month,  # the number of days in the period, whatever its start
        "hasData": bool(received or spent or deposited or withdrawn),
        "receivedPaise": received,
        "spentPaise": spent,
        # money received that was not spent (negative if more was spent than received)
        "keptPaise": received - spent,
        "savedDepositedPaise": deposited,
        "savedWithdrawnPaise": withdrawn,
        "savedNetPaise": deposited - withdrawn,
        "averagePerDayPaise": spent // days_in_month,
        "noSpendDays": days_in_month - len(by_day),
        "biggestDay": biggest_day,
        "categories": categories,
        "previousSpentPaise": previous_spent_paise,
        "spentChangePaise": spent - previous_spent_paise,
        "spentChangePercent": _change_percent(spent, previous_spent_paise),
    }