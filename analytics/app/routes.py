from flask import Blueprint, jsonify, request

from .budget import compute_budget
from .notifications import compute_notifications
from .schemas import ValidationError, parse_statement, parse_summary
from .security import require_key
from .statement import compute_statement
from .trends import compute_trends

bp = Blueprint("v1", __name__, url_prefix="/v1")


@bp.get("/ping")
@require_key
def ping():
    return jsonify(ok=True)


@bp.post("/summary")
@require_key
def summary():
    """Everything the dashboard needs, worked out from the data Express sends."""
    try:
        data = parse_summary(request.get_json(silent=True))
    except ValidationError as err:
        return jsonify(error="Invalid data.", details=err.errors), 400

    today = data["today"]
    return jsonify(
        budget=compute_budget(
            today,
            saving_target_paise=data["saving_target_paise"],
            cover_from_savings=data["cover_from_savings"],
            incomes=data["incomes"],
            bills=data["bills"],
            expenses=data["expenses"],
            savings_balance_paise=data["savings_balance_paise"],
        ),
        trends=compute_trends(today, data["expenses"]),
        notifications=compute_notifications(today, data["dues"]),
    )


@bp.post("/statement")
@require_key
def statement():
    """One month's statement: what came in, what went out, and where it went."""
    try:
        data = parse_statement(request.get_json(silent=True))
    except ValidationError as err:
        return jsonify(error="Invalid data.", details=err.errors), 400

    return jsonify(
        compute_statement(
            data["year"],
            data["month"],
            data["incomes"],
            data["expenses"],
            data["savings"],
            data["previous_spent_paise"],
            start=data["start"],
            end=data["end"],
        )
    )