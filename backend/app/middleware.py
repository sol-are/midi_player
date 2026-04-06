"""
Custom middleware registration.
"""

import logging
import uuid
from typing import Callable

from fastapi import FastAPI, Request, Response
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.middleware.cors import CORSMiddleware

from .config import Settings

logger = logging.getLogger("midi_player.middleware")


class RequestIDMiddleware(BaseHTTPMiddleware):
    """
    Attach a request id to every HTTP request/response.
    """

    def __init__(self, app: FastAPI, header_name: str) -> None:
        super().__init__(app)
        self.header_name = header_name

    async def dispatch(self, request: Request, call_next: Callable) -> Response:  # noqa: D401
        request_id = request.headers.get(self.header_name) or str(uuid.uuid4())
        request.state.request_id = request_id

        response = await call_next(request)
        response.headers[self.header_name] = request_id
        return response


def add_middlewares(app: FastAPI, settings: Settings) -> None:
    """
    Register shared middleware.
    """

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allow_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.add_middleware(RequestIDMiddleware, header_name=settings.request_id_header)

