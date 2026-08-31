"""
FastAPI entrypoint for the MIDI Player backend.

Launch from the repository root: `uv run uvicorn backend.main:app --port 8100`
(or `uv run python -m backend.main`).
"""

from backend.app import create_app
from backend.app.config import get_settings

app = create_app()


if __name__ == "__main__":
    import uvicorn

    settings = get_settings()
    uvicorn.run(app, host=settings.host, port=settings.port, log_level="info")
