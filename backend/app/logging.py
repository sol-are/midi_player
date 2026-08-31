"""
Structured logging helpers.
"""

import json
import logging
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

from .config import Settings

# Attributes every LogRecord carries; anything else on a record came in through `extra`.
_STANDARD_RECORD_ATTRS = frozenset(
    set(vars(logging.LogRecord("", logging.INFO, "", 0, "", (), None))) | {"message", "asctime", "taskName"}
)


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:  # noqa: D401
        payload: Dict[str, Any] = {
            "timestamp": datetime.fromtimestamp(record.created, tz=timezone.utc)
            .isoformat(timespec="milliseconds")
            .replace("+00:00", "Z"),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        for key, value in vars(record).items():
            if key in _STANDARD_RECORD_ATTRS or key.startswith("_"):
                continue
            payload[key] = value
        if record.exc_info:
            payload["exc_info"] = self.formatException(record.exc_info)
        return json.dumps(payload, ensure_ascii=False, default=str)


def configure_logging(settings: Settings) -> None:
    """
    Configure root logger. Uses JSON output when requested.
    """

    logging_level = getattr(logging, settings.logging.level.upper(), logging.INFO)
    handlers = _build_handlers(settings)
    logging.basicConfig(handlers=handlers, level=logging_level, force=True)


def _build_handlers(settings: Settings) -> List[logging.Handler]:
    formatter: logging.Formatter
    if settings.logging.use_json:
        formatter = JsonFormatter()
    else:
        formatter = logging.Formatter("%(asctime)s | %(levelname)s | %(name)s | %(message)s")

    stream_handler = logging.StreamHandler(sys.stdout)
    stream_handler.setFormatter(formatter)

    log_file = Path(__file__).resolve().parent.parent / "backend.log"
    file_handler = logging.FileHandler(log_file, encoding="utf-8")
    file_handler.setFormatter(formatter)

    return [stream_handler, file_handler]
