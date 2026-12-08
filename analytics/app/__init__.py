import os

from flask import Flask, jsonify

from .security import require_key

MIN_KEY_LENGTH = 16


def create_app(test_config=None):
    """Build the Flask app. Tests pass their own config."""
    app = Flask(__name__)
    app.config["ANALYTICS_KEY"] = os.environ.get("ANALYTICS_KEY", "")
    # Money data is small. Refuse bodies over 2 MB.
    app.config["MAX_CONTENT_LENGTH"] = 2 * 1024 * 1024

    if test_config:
        app.config.update(test_config)

    if len(app.config["ANALYTICS_KEY"]) < MIN_KEY_LENGTH:
        raise RuntimeError(
            f"ANALYTICS_KEY is missing or too short (use at least {MIN_KEY_LENGTH} characters)."
        )

    @app.get("/health")
    def health():
        # No key needed, so Render can check that the service is awake.
        return jsonify(status="ok", service="analytics")

    @app.get("/v1/ping")
    @require_key
    def ping():
        return jsonify(ok=True)

    @app.errorhandler(404)
    def not_found(_):
        return jsonify(error="Not found."), 404

    @app.errorhandler(405)
    def wrong_method(_):
        return jsonify(error="Method not allowed."), 405

    @app.errorhandler(413)
    def too_large(_):
        return jsonify(error="Request is too large."), 413

    @app.errorhandler(500)
    def server_error(_):
        return jsonify(error="Something went wrong."), 500

    return app