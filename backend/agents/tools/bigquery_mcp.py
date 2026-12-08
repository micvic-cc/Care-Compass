"""BigQuery's Google-managed MCP (Model Context Protocol) server, as an ADK toolset.

Authentication uses Application Default Credentials. ADK calls the header provider
on each request. It refreshes the token only when it has expired, so a long
`adk web` run does not fail after one hour.
"""

import google.auth
import google.auth.transport.requests
from google.adk.agents.readonly_context import ReadonlyContext
from google.adk.tools.mcp_tool import McpToolset, StreamableHTTPConnectionParams

from ..core.settings import AgentSettings

BIGQUERY_SCOPE = "https://www.googleapis.com/auth/bigquery"
READ_ONLY_TOOLS = [
    "list_dataset_ids",
    "list_table_ids",
    "get_dataset_info",
    "get_table_info",
    "execute_sql_readonly",
]


def build_bigquery_toolset(settings: AgentSettings) -> McpToolset:
    credentials = None

    def auth_headers(_context: ReadonlyContext) -> dict[str, str]:
        nonlocal credentials
        if credentials is None:
            credentials, _ = google.auth.default(scopes=[BIGQUERY_SCOPE])
        if not credentials.valid:
            credentials.refresh(google.auth.transport.requests.Request())
        return {
            "Authorization": f"Bearer {credentials.token}",
            "x-goog-user-project": settings.google_cloud_project,
        }

    return McpToolset(
        connection_params=StreamableHTTPConnectionParams(url=settings.bigquery_mcp_url),
        header_provider=auth_headers,
        tool_filter=READ_ONLY_TOOLS,
    )
