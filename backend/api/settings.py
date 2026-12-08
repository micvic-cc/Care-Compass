"""API server settings, read from the environment and `backend/.env`.

This module does not import the `agents` package, because importing it builds
the whole agent app. That is why `AGENTS_DIR` is computed here as well.
"""

from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).parent.parent
ENV_FILE = BACKEND_DIR / ".env"
AGENTS_DIR = BACKEND_DIR / "agents"


class ApiSettings(BaseSettings):
    """How the HTTP server runs. Agent behavior is in `agents/core/settings.py`.

    `web_ui` adds the ADK dev UI. `allow_origins` is empty because the UI calls
    the API from its server, not from the browser. Without `session_service_uri`,
    ADK keeps sessions in SQLite at `agents/.adk/session.db` on a laptop, and in
    memory on Cloud Run, where they are lost when the instance stops.
    """

    model_config = SettingsConfigDict(extra="ignore")

    web_ui: bool = False
    allow_origins: list[str] = []
    otel_to_cloud: bool = False
    session_service_uri: str | None = None


@lru_cache
def get_api_settings() -> ApiSettings:
    load_dotenv(ENV_FILE, override=False)
    return ApiSettings()
