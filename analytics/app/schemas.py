"""Checks the data Express sends before any calculation runs."""

import re
from datetime import date

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
MAX_PAISE = 10**12  # 10,000 crore rupees: far above anything real
MAX_ERRORS = 20
MAX_ITEMS = {"incomes": 2000, "bills": 500, "expenses": 20000, "dues": 2000, "savings": 5000}


class ValidationError(Exception):
    def __init__(self, errors):
        super().__init__("invalid data")
        self.errors = errors[:MAX_ERRORS]


def _date(value, path, errors):
    if isinstance(value, str) and DATE_RE.match(value):
        try:
            return date.fromisoformat(value)
        except ValueError:
            pass
    errors.append(f"{path}: use a real date written as YYYY-MM-DD")
    return None


def _paise(value, path, errors, minimum=0):
    # bool is a kind of int in Python, so it must be refused on its own.
    if isinstance(value, bool) or not isinstance(value, int) or not minimum <= value <= MAX_PAISE:
        errors.append(f"{path}: use a whole number of paise")
        return None
    return value


def _bool(value, path, errors):
    if not isinstance(value, bool):
        errors.append(f"{path}: use true or false")
        return None
    return value


def _optional_bool(value, path, errors):
    """A true/false flag that may be left out (then it is false)."""
    if value is None:
        return False
    return _bool(value, path, errors)


def _id(value, path, errors):
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        errors.append(f"{path}: use a whole number")
        return None
    return value


def _text(value, path, errors, max_length):
    if not isinstance(value, str) or not 1 <= len(value.strip()) <= max_length:
        errors.append(f"{path}: use text of 1 to {max_length} characters")
        return None
    return value.strip()


def _items(payload, key, errors):
    items = payload.get(key)
    if not isinstance(items, list):
        errors.append(f"{key}: send a list")
        return []
    if len(items) > MAX_ITEMS[key]:
        errors.append(f"{key}: too many items (limit {MAX_ITEMS[key]})")
        return []
    return items


def _each(payload, key, errors, build):
    out = []
    for index, item in enumerate(_items(payload, key, errors)):
        path = f"{key}[{index}]"
        if not isinstance(item, dict):
            errors.append(f"{path}: send an object")
            continue
        out.append(build(item, path))
    return out


MONTH_RE = re.compile(r"^(\d{4})-(\d{2})$")


def _kind(value, path, errors):
    if value not in ("deposit", "withdraw"):
        errors.append(f"{path}: use deposit or withdraw")
        return None
    return value


def parse_statement(payload):
    """Checks the data for one monthly statement. Raises ValidationError if anything is wrong."""
    if not isinstance(payload, dict):
        raise ValidationError(["Send a JSON object."])

    errors = []
    year = month = None
    match = MONTH_RE.match(payload.get("month")) if isinstance(payload.get("month"), str) else None
    if match and 2000 <= int(match.group(1)) <= 2100 and 1 <= int(match.group(2)) <= 12:
        year, month = int(match.group(1)), int(match.group(2))
    else:
        errors.append("month: use a month written as YYYY-MM")

    previous = _paise(payload.get("previousSpentPaise"), "previousSpentPaise", errors)

    # A pay cycle: start and end must come together, end not before start, at most 62 days.
    start = end = None
    if payload.get("start") is not None or payload.get("end") is not None:
        start = _date(payload.get("start"), "start", errors)
        end = _date(payload.get("end"), "end", errors)
        if start and end and not 0 <= (end - start).days < 62:
            errors.append("end: must be on or after start, and within 62 days")

    incomes = _each(
        payload,
        "incomes",
        errors,
        lambda i, p: {
            "amountPaise": _paise(i.get("amountPaise"), f"{p}.amountPaise", errors),
            "receivedOn": _date(i.get("receivedOn"), f"{p}.receivedOn", errors),
        },
    )
    expenses = _each(
        payload,
        "expenses",
        errors,
        lambda e, p: {
            "amountPaise": _paise(e.get("amountPaise"), f"{p}.amountPaise", errors),
            "category": _text(e.get("category"), f"{p}.category", errors, 40),
            "spentOn": _date(e.get("spentOn"), f"{p}.spentOn", errors),
        },
    )
    savings = _each(
        payload,
        "savings",
        errors,
        lambda s, p: {
            "amountPaise": _paise(s.get("amountPaise"), f"{p}.amountPaise", errors),
            "kind": _kind(s.get("kind"), f"{p}.kind", errors),
            "entryOn": _date(s.get("entryOn"), f"{p}.entryOn", errors),
        },
    )

    if errors:
        raise ValidationError(errors)

    return {
        "year": year,
        "month": month,
        "previous_spent_paise": previous,
        "start": start,
        "end": end,
        "incomes": incomes,
        "expenses": expenses,
        "savings": savings,
    }


def parse_summary(payload):
    """Returns clean values (dates as date objects). Raises ValidationError if anything is wrong."""
    if not isinstance(payload, dict):
        raise ValidationError(["Send a JSON object."])

    errors = []
    today = _date(payload.get("today"), "today", errors)

    user = payload.get("user")
    if not isinstance(user, dict):
        errors.append("user: send an object")
        user = {}
    saving_target = _paise(user.get("monthlySavingTargetPaise"), "user.monthlySavingTargetPaise", errors)
    cover = _bool(user.get("coverOverspendFromSavings"), "user.coverOverspendFromSavings", errors)
    # A savings balance can dip below zero if an old deposit is deleted, so allow negatives.
    savings = _paise(payload.get("savingsBalancePaise"), "savingsBalancePaise", errors, minimum=-MAX_PAISE)

    incomes = _each(
        payload,
        "incomes",
        errors,
        lambda i, p: {
            "amountPaise": _paise(i.get("amountPaise"), f"{p}.amountPaise", errors),
            "receivedOn": _date(i.get("receivedOn"), f"{p}.receivedOn", errors),
        },
    )
    bills = _each(
        payload,
        "bills",
        errors,
        lambda b, p: {
            "amountPaise": _paise(b.get("amountPaise"), f"{p}.amountPaise", errors),
            "active": _bool(b.get("active"), f"{p}.active", errors),
        },
    )
    expenses = _each(
        payload,
        "expenses",
        errors,
        lambda e, p: {
            "amountPaise": _paise(e.get("amountPaise"), f"{p}.amountPaise", errors),
            "category": _text(e.get("category"), f"{p}.category", errors, 40),
            "spentOn": _date(e.get("spentOn"), f"{p}.spentOn", errors),
            "isDue": _optional_bool(e.get("isDue"), f"{p}.isDue", errors),
        },
    )
    dues = _each(
        payload,
        "dues",
        errors,
        lambda d, p: {
            "id": _id(d.get("id"), f"{p}.id", errors),
            "title": _text(d.get("title"), f"{p}.title", errors, 100),
            "amountPaise": _paise(d.get("amountPaise"), f"{p}.amountPaise", errors),
            "dueOn": _date(d.get("dueOn"), f"{p}.dueOn", errors),
            "paid": _bool(d.get("paid"), f"{p}.paid", errors),
        },
    )

    if errors:
        raise ValidationError(errors)

    return {
        "today": today,
        "saving_target_paise": saving_target,
        "cover_from_savings": cover,
        "savings_balance_paise": savings,
        "incomes": incomes,
        "bills": bills,
        "expenses": expenses,
        "dues": dues,
    }