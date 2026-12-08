"""MCP Toolbox for Databases: a Google-managed MCP server this agent consumes.

The server is Google's `toolbox` binary, started over stdio with our config
(agents/toolbox/tools.yaml: fixed SQL, no model-written queries). Each agent is
handed only the tools on its side of the line:

    PLANNER_TOOLS   read the health dataset. No race or ethnicity column exists there.
    AUDIT_TOOLS     read the audit dataset. Given to the auditor only.
    OUTREACH_TOOLS  details for stops already chosen. Given to the explainer.

One server runs per county, each pointed at that county's dataset. A filter shows an
agent only the tools of the county the current request is about, so the same tool name
always answers for the right place.

Get the binary with scripts/get_toolbox.sh (or set TOOLBOX_BIN). If it is missing the
agents still run, without their MCP lookups, and `available()` says so.
"""

import os
import pathlib
import shutil

from google.adk.tools.mcp_tool import McpToolset
from google.adk.tools.mcp_tool.mcp_session_manager import StdioConnectionParams
from mcp import StdioServerParameters

from ..siting import params as config

PLANNER_TOOLS = [
    "county_snapshot",
    "tract_profile",
    "tract_transit",
    "get_tract_burden_and_transit",
    "get_county_care_access",
    "get_nearby_clinics_for_tract",
    "get_regional_context_and_caveats",
    "get_tracts_by_ids",
]
AUDIT_TOOLS = [
    "county_demographic_baseline",
    "audit_plan_demographics",
    "audit_unselected_high_need_tracts",
]
# Transit, language and clinic details for stops already chosen. No race or ethnicity.
OUTREACH_TOOLS = ["get_outreach_tract_brief"]

# Both live inside the package, so `adk deploy` ships them with the agent.
_ROOT = pathlib.Path(__file__).resolve().parent.parent
TOOLS_FILE = _ROOT / "toolbox" / "tools.yaml"


def binary() -> str | None:
    explicit = config.TOOLBOX_BIN or os.environ.get("TOOLBOX_BIN")
    if explicit and pathlib.Path(explicit).is_file():
        return explicit
    for name in ("toolbox.exe", "toolbox"):
        local = _ROOT / "bin" / name
        if local.is_file():
            return str(local)
    return shutil.which("toolbox")


def available() -> bool:
    return binary() is not None and TOOLS_FILE.is_file()


class ForCounty:
    """Tool filter: these tool names, and only while the request is about this county."""

    def __init__(self, tool_names: list[str], fips: str):
        self.tool_names, self.fips = set(tool_names), fips

    def __call__(self, tool, readonly_context=None) -> bool:
        if tool.name not in self.tool_names:
            return False
        state = getattr(readonly_context, "state", None)
        fips = (state.get("county_fips") if state is not None else None) or config.DEFAULT_FIPS
        return fips == self.fips


def toolsets(tool_names: list[str]) -> list[McpToolset]:
    """One MCP toolset per county, limited to the named tools. Empty if there is no binary."""
    if not available():
        return []
    out = []
    for county in config.COUNTIES.values():
        env = {
            **os.environ,
            "GOOGLE_CLOUD_PROJECT": config.PROJECT,
            "A4I_HEALTH_DATASET": county.dataset,
            "A4I_COUNTY_FIPS": county.fips,
            "A4I_TRANSIT_TABLE": county.transit_table,
        }
        out.append(
            McpToolset(
                connection_params=StdioConnectionParams(
                    server_params=StdioServerParameters(
                        command=binary(), args=["--config", str(TOOLS_FILE), "--stdio"], env=env
                    ),
                    timeout=60,
                ),
                tool_filter=ForCounty(tool_names, county.fips),
            )
        )
    return out
