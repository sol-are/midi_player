"""
Router registration helpers.
"""

from fastapi import FastAPI

from .routes.midi import router as midi_router


def register_routers(app: FastAPI) -> None:
    """
    Mount feature routers.
    """

    app.include_router(midi_router)


