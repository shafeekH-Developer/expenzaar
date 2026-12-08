from datetime import date

from app.notifications import compute_notifications

TODAY = date(2026, 12, 8)


def due(id, title, on, amount=1000, paid=False):
    return {"id": id, "title": title, "amountPaise": amount, "dueOn": on, "paid": paid}


def test_levels_and_messages():
    r = compute_notifications(
        TODAY,
        [
            due(1, "Credit card", date(2026, 12, 5)),
            due(2, "Fee", date(2026, 12, 8)),
            due(3, "Loan", date(2026, 12, 9)),
            due(4, "Rent", date(2026, 12, 12)),
        ],
    )
    by_id = {n["id"]: n for n in r["notifications"]}
    assert by_id[1]["level"] == "overdue" and by_id[1]["message"] == "Credit card is overdue by 3 days"
    assert by_id[2]["level"] == "today" and by_id[2]["message"] == "Fee is due today"
    assert by_id[3]["level"] == "soon" and by_id[3]["message"] == "Loan is due tomorrow"
    assert by_id[4]["level"] == "soon" and by_id[4]["message"] == "Rent is due in 4 days"
    assert by_id[1]["daysUntilDue"] == -3 and by_id[4]["daysUntilDue"] == 4


def test_one_day_overdue_is_singular():
    r = compute_notifications(TODAY, [due(1, "Fee", date(2026, 12, 7))])
    assert r["notifications"][0]["message"] == "Fee is overdue by 1 day"


def test_paid_dues_are_not_shown():
    r = compute_notifications(TODAY, [due(1, "Fee", date(2026, 12, 1), paid=True)])
    assert r["notifications"] == [] and r["badgeCount"] == 0


def test_dues_far_in_the_future_are_not_shown():
    r = compute_notifications(
        TODAY, [due(1, "Later", date(2026, 12, 16)), due(2, "Edge", date(2026, 12, 15))]
    )
    assert [n["id"] for n in r["notifications"]] == [2]  # 7 days ahead is the last one shown


def test_window_can_be_changed():
    r = compute_notifications(TODAY, [due(1, "Later", date(2026, 12, 16))], window_days=10)
    assert len(r["notifications"]) == 1


def test_overdue_stays_however_old():
    r = compute_notifications(TODAY, [due(1, "Ancient", date(2025, 1, 1))])
    assert r["notifications"][0]["level"] == "overdue"


def test_most_urgent_first():
    r = compute_notifications(
        TODAY,
        [
            due(1, "Soon", date(2026, 12, 10)),
            due(2, "Today", date(2026, 12, 8)),
            due(3, "Overdue a little", date(2026, 12, 7)),
            due(4, "Overdue a lot", date(2026, 12, 1)),
            due(5, "Tomorrow", date(2026, 12, 9)),
        ],
    )
    assert [n["id"] for n in r["notifications"]] == [4, 3, 2, 5, 1]


def test_badge_and_overdue_totals():
    r = compute_notifications(
        TODAY,
        [
            due(1, "A", date(2026, 12, 1), amount=5000),
            due(2, "B", date(2026, 12, 6), amount=2500),
            due(3, "C", date(2026, 12, 9), amount=999),
        ],
    )
    assert r["badgeCount"] == 3
    assert r["overdueCount"] == 2
    assert r["overduePaise"] == 7500


def test_no_dues():
    r = compute_notifications(TODAY, [])
    assert r == {"notifications": [], "badgeCount": 0, "overdueCount": 0, "overduePaise": 0}