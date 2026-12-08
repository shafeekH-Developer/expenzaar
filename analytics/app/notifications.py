"""In-app notifications for dues (the bell icon). Plain functions, no Flask."""

OVERDUE, TODAY, SOON = "overdue", "today", "soon"
LEVEL_ORDER = {OVERDUE: 0, TODAY: 1, SOON: 2}
DEFAULT_WINDOW_DAYS = 7


def _days(n):
    return f"{n} day" if n == 1 else f"{n} days"


def _message(title, days_until_due):
    if days_until_due < 0:
        return f"{title} is overdue by {_days(-days_until_due)}"
    if days_until_due == 0:
        return f"{title} is due today"
    if days_until_due == 1:
        return f"{title} is due tomorrow"
    return f"{title} is due in {days_until_due} days"


def compute_notifications(today, dues, window_days=DEFAULT_WINDOW_DAYS):
    """dues: [{"id", "title", "amountPaise", "dueOn", "paid"}].

    A due is shown when it is unpaid and either overdue, due today, or due within
    window_days. Overdue ones stay (and stay red) until the due is marked paid.
    """
    items = []
    for due in dues:
        if due["paid"]:
            continue
        days_until_due = (due["dueOn"] - today).days
        if days_until_due > window_days:
            continue
        if days_until_due < 0:
            level = OVERDUE
        elif days_until_due == 0:
            level = TODAY
        else:
            level = SOON
        items.append(
            {
                "id": due["id"],
                "title": due["title"],
                "amountPaise": due["amountPaise"],
                "dueOn": due["dueOn"].isoformat(),
                "daysUntilDue": days_until_due,
                "level": level,
                "message": _message(due["title"], days_until_due),
            }
        )

    # Most urgent first: overdue (longest overdue first), then today, then soonest.
    items.sort(key=lambda n: (LEVEL_ORDER[n["level"]], n["daysUntilDue"], n["id"]))

    overdue = [n for n in items if n["level"] == OVERDUE]
    return {
        "notifications": items,
        "badgeCount": len(items),
        "overdueCount": len(overdue),
        "overduePaise": sum(n["amountPaise"] for n in overdue),
    }