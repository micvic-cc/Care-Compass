"""App-wide ADK plugins: shared context, a tool call budget, and BigQuery trace export.

Cloud Trace is turned on by `OTEL_TO_CLOUD` in `api/settings.py`, not here.
"""

from typing import Any

from google.adk.agents.invocation_context import InvocationContext
from google.adk.plugins.base_plugin import BasePlugin
from google.adk.plugins.bigquery_agent_analytics_plugin import BigQueryAgentAnalyticsPlugin
from google.adk.plugins.global_instruction_plugin import GlobalInstructionPlugin
from google.adk.tools.base_tool import BaseTool
from google.adk.tools.tool_context import ToolContext

from .settings import AgentSettings


def build_plugins(settings: AgentSettings) -> list[BasePlugin]:
    plugins: list[BasePlugin] = [
        GlobalInstructionPlugin(global_instruction=shared_context(settings)),
        ToolCallBudgetPlugin(max_calls_per_agent=settings.max_tool_calls_per_agent),
    ]
    if settings.analytics_dataset:
        plugins.append(
            BigQueryAgentAnalyticsPlugin(
                project_id=settings.google_cloud_project,
                dataset_id=settings.analytics_dataset,
                table_id=settings.analytics_table,
            )
        )
    return plugins


def shared_context(settings: AgentSettings) -> str:
    """Facts every agent needs. Without them, an agent guesses BigQuery project IDs."""
    return (
        f"BigQuery project ID: {settings.google_cloud_project}. "
        f"BigQuery dataset: {settings.bigquery_dataset}. "
        "Pass the project ID to every BigQuery tool call."
    )


class ToolCallBudgetPlugin(BasePlugin):
    """Refuses tool calls after an agent uses its budget in one user turn.

    The refusal tells the model to stop and answer. A model that ignores it gets a
    refusal for every later call, and ADK's `max_llm_calls` (default 500) is the
    hard stop. `set_model_response` is never refused, because ADK uses it to
    return structured output on models without native schema support.
    """

    EXEMPT_TOOLS = frozenset({"set_model_response"})

    def __init__(self, max_calls_per_agent: int):
        super().__init__(name="tool_call_budget")
        self._max_calls = max_calls_per_agent
        self._calls: dict[tuple[str, str], int] = {}

    async def before_tool_callback(
        self, *, tool: BaseTool, tool_args: dict[str, Any], tool_context: ToolContext
    ) -> dict[str, Any] | None:
        if tool.name in self.EXEMPT_TOOLS:
            return None
        key = (tool_context.invocation_id, tool_context.agent_name)
        self._calls[key] = self._calls.get(key, 0) + 1
        if self._calls[key] <= self._max_calls:
            return None
        return {
            "error": (
                f"Tool call budget of {self._max_calls} used. Do not call more tools. "
                "Answer now with what you have, and say what failed."
            )
        }

    async def after_run_callback(self, *, invocation_context: InvocationContext) -> None:
        self._forget(invocation_context.invocation_id)

    async def on_run_error_callback(
        self, *, invocation_context: InvocationContext, error: Exception
    ) -> None:
        self._forget(invocation_context.invocation_id)

    def _forget(self, invocation_id: str) -> None:
        self._calls = {key: n for key, n in self._calls.items() if key[0] != invocation_id}
