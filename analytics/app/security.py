import hmac
from functools import wraps

from flask import current_app, jsonify, request

KEY_HEADER = "X-Analytics-Key"


def require_key(view):
    """Only the Express API knows the shared key. Everyone else gets 401."""

    @wraps(view)
    def wrapper(*args, **kwargs):
        sent = request.headers.get(KEY_HEADER, "")
        expected = current_app.config["ANALYTICS_KEY"]
        # compare_digest takes the same time however many characters match.
        if not hmac.compare_digest(sent.encode(), expected.encode()):
            return jsonify(error="Unauthorized."), 401
        return view(*args, **kwargs)

    return wrapper