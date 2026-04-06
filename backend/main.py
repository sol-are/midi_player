"""
FastAPI entrypoint for the MIDI Player backend.
"""

from __future__ import annotations

"""
FastAPI entrypoint for the MIDI Player backend.
"""

import sys
from pathlib import Path


def _resolve_create_app():
    """
    Support both execution styles:
      1. python -m backend.main / uvicorn backend.main:app  (package import)
      2. python main.py / uvicorn main:app                  (cwd=backend)
    """

    if __package__:
        from .app import create_app  # type: ignore[import-not-found]

        return create_app

    # When executed as a script, ensure the backend directory is on sys.path
    backend_dir = Path(__file__).resolve().parent
    if str(backend_dir) not in sys.path:
        sys.path.insert(0, str(backend_dir))

    from app import create_app  # type: ignore[import-not-found]

    return create_app


create_app = _resolve_create_app()

app = create_app()


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000, log_level="info")

