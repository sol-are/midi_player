"""
FastAPI application factory.
"""

from fastapi import FastAPI

from .config import get_settings
from .exceptions import register_exception_handlers
from .logging import configure_logging
from .middleware import add_middlewares
from .router import register_routers


def create_app() -> FastAPI:
    """
    Build the FastAPI application instance.
    """

    settings = get_settings()
    configure_logging(settings)

    app = FastAPI(
        title=settings.app_name,
        description=settings.description,
        version=settings.version,
        debug=settings.debug,
    )

    add_middlewares(app, settings)
    register_exception_handlers(app)
    register_routers(app)

    return app


