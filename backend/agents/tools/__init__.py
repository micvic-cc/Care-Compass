"""Tool registry. An agent.yaml refers to tools by the names in `build_tool_registry`.

Which agent gets which tool is the design, not a detail:

    score_and_rank_tracts, toolbox_planner   planning-side data only. For the planner.
    run_equity_audit, toolbox_audit          can read race and ethnicity. For the auditor only.
    toolbox_outreach                         transit and clinic details for chosen stops.
                                             For the explainer.
    bigquery                                 BigQuery's own MCP server: read-only, but any
                                             SQL the model writes. Not given to the planner,
                                             because it could read the audit dataset.
"""

from collections.abc import Callable

from google.adk.tools.base_toolset import BaseToolset

from ..core.settings import AgentSettings
from . import toolbox_mcp
from .bigquery_mcp import build_bigquery_toolset
from .equity_audit import run_equity_audit
from .need_score import score_tract_need
from .ranking import (
    get_highest_asthma_county,
    get_highest_clinic_distance_geolocation,
    get_scheduled_van_stops,
    get_urgent_care_risk_tracts,
    get_worst_pollution_risk_areas,
    score_and_rank_tracts,
)

# A registry entry builds one tool, or a list of them (one MCP toolset per county).
ToolEntry = Callable | BaseToolset | list


def _planner_toolbox() -> ToolEntry:
    """MCP Toolbox SQL lookups for the planner, with Python fallbacks when Toolbox is absent."""
    mcp = toolbox_mcp.toolsets(toolbox_mcp.PLANNER_TOOLS)
    if mcp:
        return mcp
    return [
        get_scheduled_van_stops,
        get_urgent_care_risk_tracts,
        get_worst_pollution_risk_areas,
        get_highest_clinic_distance_geolocation,
        get_highest_asthma_county,
    ]


def build_tool_registry(settings: AgentSettings) -> dict[str, Callable[[], ToolEntry]]:
    """Returns factories, so a toolset is built only when an agent asks for it."""
    return {
        "bigquery": lambda: build_bigquery_toolset(settings),
        "score_tract_need": lambda: score_tract_need,
        "score_and_rank_tracts": lambda: score_and_rank_tracts,
        "get_scheduled_van_stops": lambda: get_scheduled_van_stops,
        "get_urgent_care_risk_tracts": lambda: get_urgent_care_risk_tracts,
        "get_worst_pollution_risk_areas": lambda: get_worst_pollution_risk_areas,
        "get_highest_clinic_distance_geolocation": lambda: get_highest_clinic_distance_geolocation,
        "get_highest_asthma_county": lambda: get_highest_asthma_county,
        "run_equity_audit": lambda: run_equity_audit,
        "toolbox_planner": _planner_toolbox,
        "toolbox_audit": lambda: toolbox_mcp.toolsets(toolbox_mcp.AUDIT_TOOLS),
        "toolbox_outreach": lambda: toolbox_mcp.toolsets(toolbox_mcp.OUTREACH_TOOLS),
    }
