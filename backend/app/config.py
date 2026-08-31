"""
Application configuration powered by Pydantic settings.
"""

from functools import lru_cache
from typing import List

from pydantic import BaseModel
from pydantic_settings import BaseSettings, SettingsConfigDict


class LoggingConfig(BaseModel):
    level: str = "INFO"
    use_json: bool = True


class Settings(BaseSettings):
    app_name: str = "MIDI Player API"
    description: str = "MIDI正規化・検証API"
    version: str = "0.1.0"
    api_prefix: str = ""
    host: str = "0.0.0.0"
    port: int = 8100
    allow_origins: List[str] = ["http://localhost:3100"]
    debug: bool = False
    request_id_header: str = "X-Request-ID"
    logging: LoggingConfig = LoggingConfig()

    model_config = SettingsConfigDict(
        env_prefix="MIDI_APP_",
        env_file=".env",
        env_file_encoding="utf-8",
    )


@lru_cache
def get_settings() -> Settings:
    """
    Fetch settings once per process.
    """

    return Settings()

