"""Agent settings, read from the environment and `backend/.env`.

`.env` is loaded into the process environment, not only into `AgentSettings`,
because the Gemini client reads `GOOGLE_GENAI_USE_ENTERPRISE`, the project and
the location from there. Values already in the environment win, so Cloud Run
env vars override `.env`.
"""

from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from pydantic_settings import BaseSettings, SettingsConfigDict

AGENTS_DIR = Path(__file__).parent.parent
ENV_FILE = AGENTS_DIR.parent / ".env"


class AgentSettings(BaseSettings):
    """Values that change between a laptop, the lab project and Cloud Run.

    `agent_model` is the model of every agent whose `agent.yaml` sets no model.
    `analytics_dataset` turns on the BigQuery Agent Analytics plugin when set.
    It is empty by default because the plugin uses the paid Storage Write API.
    """

    model_config = SettingsConfigDict(extra="ignore")

    google_cloud_project: str
    bigquery_dataset: str = "a4i_health_fulton"
    bigquery_mcp_url: str = "https://bigquery.googleapis.com/mcp"
    agent_model: str = "gemini-3.6-flash"
    analytics_dataset: str = ""
    analytics_table: str = "agent_events"
    max_tool_calls_per_agent: int = 15


@lru_cache
def get_agent_settings() -> AgentSettings:
    load_dotenv(ENV_FILE, override=False)
    return AgentSettings()
