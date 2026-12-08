"""Tool registry. An agent.yaml refers to tools by the names in `build_tool_registry`."""

from collections.abc import Callable

from google.adk.tools.base_toolset import BaseToolset

from ..core.settings import AgentSettings
from .bigquery_mcp import build_bigquery_toolset
from .need_score import score_tract_need

ToolEntry = Callable | BaseToolset


def build_tool_registry(settings: AgentSettings) -> dict[str, Callable[[], ToolEntry]]:
    """Returns factories, so a toolset is built only when an agent asks for it."""
    return {
        "bigquery": lambda: build_bigquery_toolset(settings),
        "score_tract_need": lambda: score_tract_need,
    }
