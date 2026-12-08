"""The HTTP API that the UI calls, and the Cloud Run entry point.

`get_fast_api_app` serves the ADK API server routes, including
`POST /apps/{app}/users/{user}/sessions` and `POST /run`. The agents directory
is `api/`, so the app name is `app`, this package's folder name.
"""

from fastapi import FastAPI
from google.adk.cli.fast_api import get_fast_api_app

from .app_utils.settings import PACKAGE_DIR, get_settings

settings = get_settings()

app: FastAPI = get_fast_api_app(
    agents_dir=str(PACKAGE_DIR.parent),
    web=settings.web_ui,
    allow_origins=settings.allow_origins,
    otel_to_cloud=settings.otel_to_cloud,
    session_service_uri=settings.session_service_uri,
)
app.title = "clinic-plan-api"
