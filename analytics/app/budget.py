"""Budget calculations. Plain functions, no Flask, so they are easy to test.

All money is whole paise (100 paise = 1 rupee). Dates are datetime.date objects.
"""

from calendar import monthrange

GREEN, AMBER, RED = "green", "amber", "red"


def status_for(spent, limit):
    """green under 80% of the limit, amber from 80% to 100%, red above 100%."""
    if spent <= 0:
        return GREEN
    if limit <= 0 or spent > limit:
        return RED
    if spent * 5 >= limit * 4:  # spent >= 80% of limit, without decimals
        return AMBER
    return GREEN


def _same_month(d, today):
    return d.year == today.year and d.month == today.month


def compute_budget(
    today,
    *,
    saving_target_paise,
    cover_from_savings,
    incomes,
    bills,
    expenses,
    savings_balance_paise,
):
    """How much can be spent this month and today, and how it is going.

    incomes:  [{"amountPaise", "receivedOn"}]   (only this month, up to today, count)
    bills:    [{"amountPaise", "active"}]       (active bills count in full)
    expenses: [{"amountPaise", "spentOn", "isDue"?}]  (only this month, up to today, count)

    A paid due ("isDue") is spent money like any other, so it lowers what is left this
    month. It does not count against today's daily limit, which was fixed this morning:
    it lowers tomorrow's limit instead.
    """
    days_in_month = monthrange(today.year, today.month)[1]
    days_left = days_in_month - today.day + 1  # includes today

    income = sum(
        i["amountPaise"]
        for i in incomes
        if _same_month(i["receivedOn"], today) and i["receivedOn"] <= today
    )
    bills_total = sum(b["amountPaise"] for b in bills if b["active"])

    month_expenses = [
        e for e in expenses if _same_month(e["spentOn"], today) and e["spentOn"] <= today
    ]
    spent_month = sum(e["amountPaise"] for e in month_expenses)
    spent_today_all = sum(e["amountPaise"] for e in month_expenses if e["spentOn"] == today)
    dues_today = sum(
        e["amountPaise"] for e in month_expenses if e["spentOn"] == today and e.get("isDue")
    )
    dues_month = sum(e["amountPaise"] for e in month_expenses if e.get("isDue"))
    spent_today = spent_today_all - dues_today  # what the daily limit is measured against

    # Money available to spend this month, before any spending.
    month_allowance = income - bills_total - saving_target_paise
    month_left = month_allowance - spent_month

    # The daily limit is fixed for the day: what was left this morning, shared over the
    # days remaining. It does not shrink as you spend today, so the red signal is steady.
    left_this_morning = month_allowance - (spent_month - spent_today_all)
    daily_limit = max(0, left_this_morning) // days_left
    today_left = daily_limit - spent_today
    today_status = status_for(spent_today, daily_limit)
    # If the whole month's money is already used up (for example after paying a big due),
    # nothing is safe to spend today, whatever this morning's limit was.
    if month_left <= 0:
        today_left = 0
        if month_left < 0 and spent_month > 0:
            today_status = RED
    else:
        # What you can spend today can never be more than what is left in the whole month
        # (for example after paying a big due today).
        today_left = min(today_left, month_left)

    # Overspending: the extra comes out of savings (shown here, no records are changed).
    # Only money actually spent can be an overspend: bills and the saving target alone are not.
    overspend = max(0, min(spent_month, spent_month - month_allowance))
    covered = min(overspend, max(0, savings_balance_paise)) if cover_from_savings else 0

    return {
        "month": f"{today.year:04d}-{today.month:02d}",
        "daysInMonth": days_in_month,
        "daysLeft": days_left,
        "incomePaise": income,
        "billsPaise": bills_total,
        "savingTargetPaise": saving_target_paise,
        "monthAllowancePaise": month_allowance,
        "spentMonthPaise": spent_month,
        "monthLeftPaise": month_left,
        "monthStatus": status_for(spent_month, month_allowance),
        "dailyLimitPaise": daily_limit,
        "spentTodayPaise": spent_today,
        "duesPaidTodayPaise": dues_today,
        "duesPaidMonthPaise": dues_month,
        "todayLeftPaise": today_left,
        "todayStatus": today_status,
        "overspendPaise": overspend,
        "coveredFromSavingsPaise": covered,
        "uncoveredPaise": overspend - covered,
        "savingsAfterCoverPaise": savings_balance_paise - covered,
    }