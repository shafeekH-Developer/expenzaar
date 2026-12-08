import os

from dotenv import load_dotenv

load_dotenv()

from app import create_app  # noqa: E402  (must come after load_dotenv)

app = create_app()

if __name__ == "__main__":
    # Local development only. On Render the app is started with gunicorn.
    app.run(host="127.0.0.1", port=int(os.environ.get("PORT", 5001)), debug=True)