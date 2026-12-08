"""App-wide ADK plugins: shared context, a tool call budget, and BigQuery trace export.

Cloud Trace is turned on by `OTEL_TO_CLOUD` in `api/settings.py`, not here.
"""

import json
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
        HideStructuredTurns(),
        RecordToolNumbers(),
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
        "Pass the project ID to every BigQuery tool call that asks for one. "
        "Your own tools already know which county and dataset the request is about."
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


class RecordToolNumbers(BasePlugin):
    """Keeps the numbers each agent's lookups returned, in `state["tool_numbers"]`.

    siting/verify.py compares the figures an agent writes in its own words with what
    its tools gave it. The scoring and audit tools already leave their output in state;
    this covers the MCP Toolbox lookups, whose rows would otherwise be seen only by the
    model. It records numbers only, never text, and changes no tool result.
    """

    SKIP = frozenset({"set_model_response", "score_and_rank_tracts", "run_equity_audit"})
    MAX_PER_AGENT = 4000

    def __init__(self) -> None:
        super().__init__(name="record_tool_numbers")

    async def after_tool_callback(
        self, *, tool: BaseTool, tool_args: dict[str, Any], tool_context: ToolContext, result
    ) -> dict | None:
        if tool.name in self.SKIP:
            return None
        from ..siting import verify  # here, so this module loads without the siting package

        seen = dict(tool_context.state.get("tool_numbers") or {})
        agent = tool_context.agent_name
        numbers = set(seen.get(agent) or []) | verify.numbers_from(result)
        seen[agent] = sorted(numbers)[: self.MAX_PER_AGENT]
        tool_context.state["tool_numbers"] = seen
        return None


class HideStructuredTurns(BasePlugin):
    """Keeps an agent's structured output out of the chat.

    The planner, auditor and explainer answer in JSON so the graph can route on what
    they decided. A person reading the chat should see the readable turn written from
    that JSON (siting/report.py), not the JSON itself. This marks the JSON text as a
    "thought" part: it stays in the event log and in session state for debugging, and
    chat front ends, ours included, do not show thought parts.

    It runs after the graph has read the output, so it changes what is displayed and
    nothing about what is decided.
    """

    AUTHORS = frozenset({"planner", "auditor", "explainer"})

    def __init__(self) -> None:
        super().__init__(name="hide_structured_turns")

    async def on_event_callback(self, *, invocation_context: InvocationContext, event):
        if event.author in self.AUTHORS and event.content and event.content.parts:
            for part in event.content.parts:
                if part.text and not part.thought and _is_json_object(part.text):
                    part.thought = True
        return None


def _is_json_object(text: str) -> bool:
    text = text.strip()
    if not (text.startswith("{") and text.endswith("}")):
        return False
    try:
        return isinstance(json.loads(text), dict)
    except ValueError:
        return False
