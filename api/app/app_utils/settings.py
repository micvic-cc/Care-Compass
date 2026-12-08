"""Runtime settings, read from the environment and `api/.env`.

`.env` is loaded into the process environment, not only into `Settings`, because
the Gemini client reads `GOOGLE_GENAI_USE_ENTERPRISE`, the project and the location
from there.
Values already in the environment win, so Cloud Run env vars override `.env`.
"""

from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from pydantic_settings import BaseSettings, SettingsConfigDict

PACKAGE_DIR = Path(__file__).parent.parent
ENV_FILE = PACKAGE_DIR.parent / ".env"


class Settings(BaseSettings):
    """Values that change between a laptop, the lab project and Cloud Run.

    `analytics_dataset` turns on the BigQuery Agent Analytics plugin when set.
    It is empty by default because the plugin uses the paid Storage Write API.

    The last four fields configure the API server in `app/fast_api_app.py`.
    `web_ui` adds the ADK dev UI. `allow_origins` is empty because the UI calls
    the API from its server, not from the browser. Without `session_service_uri`,
    sessions live in memory and are lost when the process restarts.
    """

    model_config = SettingsConfigDict(extra="ignore")

    google_cloud_project: str
    bigquery_dataset: str = "a4i_health"
    # The county a request is planned for when the message names none, and where each
    # county's eight challenge tables live. The lab project is shared and the notebook
    # replaces `a4i_health` with whichever county was run last, so each county has a
    # dataset of its own.
    county_fips: str = "36005"
    bronx_dataset: str = "a4i_health_bronx"
    fulton_dataset: str = "a4i_health_fulton"
    min_tract_pop: int = 1000
    audit_min_representation: float = 0.8
    toolbox_bin: str = ""
    bigquery_mcp_url: str = "https://bigquery.googleapis.com/mcp"
    agents_config: Path = PACKAGE_DIR / "config" / "agents.yaml"
    analytics_dataset: str = ""
    analytics_table: str = "agent_events"
    max_tool_calls_per_agent: int = 15
    web_ui: bool = False
    allow_origins: list[str] = []
    otel_to_cloud: bool = False
    session_service_uri: str | None = None


@lru_cache
def get_settings() -> Settings:
    load_dotenv(ENV_FILE, override=False)
    return Settings()
