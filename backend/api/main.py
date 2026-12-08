"""The HTTP API between the UI and the agents, and the Cloud Run entry point.

`get_fast_api_app` serves the ADK API server routes, including
`POST /apps/agents/users/{user}/sessions` and `POST /run`. The agents
directory holds one app, so ADK runs in single-agent mode and the only app
name is `agents`.
"""

from fastapi import FastAPI
from google.adk.cli.fast_api import get_fast_api_app

from .settings import AGENTS_DIR, get_api_settings

settings = get_api_settings()

app: FastAPI = get_fast_api_app(
    agents_dir=str(AGENTS_DIR),
    web=settings.web_ui,
    allow_origins=settings.allow_origins,
    otel_to_cloud=settings.otel_to_cloud,
    session_service_uri=settings.session_service_uri,
)
app.title = "clinic-plan-api"
