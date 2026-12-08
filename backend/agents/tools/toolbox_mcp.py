"""MCP Toolbox for Databases: a Google-managed MCP server this agent consumes.

The server runs our config (agents/toolbox/tools.yaml: fixed SQL, no model-written
queries). Each county has a private Cloud Run service, deployed by
scripts/deploy_toolbox.sh, whose URL is in settings. Without a URL, the agent starts
Google's `toolbox` binary locally over stdio instead. Each agent is handed only the
tools on its side of the line:

    PLANNER_TOOLS   read the health dataset. No race or ethnicity column exists there.
    AUDIT_TOOLS     read the audit dataset. Given to the auditor only.
    OUTREACH_TOOLS  details for stops already chosen. Given to the explainer.

One server runs per county, each pointed at that county's dataset. A filter shows an
agent only the tools of the county the current request is about, so the same tool name
always answers for the right place.

For local runs without the services, get the binary with scripts/get_toolbox.sh (or
set TOOLBOX_BIN). With neither a URL nor a binary the agents still run, without their
MCP lookups, and `available()` says so.
"""

import os
import pathlib
import shutil
from collections.abc import Iterable

from google.adk.tools.mcp_tool import McpToolset, StreamableHTTPConnectionParams
from google.adk.tools.mcp_tool.mcp_session_manager import StdioConnectionParams
from mcp import StdioServerParameters

from ..siting import params as config
from .identity_token import IdentityTokens

MCP_TIMEOUT_S = 60
TOOL_LIST_CACHE_S = 300
_tokens = IdentityTokens()

PLANNER_TOOLS = [
    "county_snapshot",
    "tract_profile",
    "tract_transit",
    "get_tract_burden_and_transit",
    "get_county_care_access",
    "get_nearby_clinics_for_tract",
    "get_regional_context_and_caveats",
    "get_tracts_by_ids",
    "get_worst_pollution_risk_areas",
    "get_highest_clinic_distance_geolocation",
    "get_highest_asthma_county",
    "get_scheduled_van_stops",
    "get_urgent_care_risk_tracts",
]
AUDIT_TOOLS = [
    "county_demographic_baseline",
    "audit_plan_demographics",
    "audit_unselected_high_need_tracts",
]
# Transit, curb candidates, language and clinic details for chosen stops. No race or ethnicity.
OUTREACH_TOOLS = ["get_outreach_tract_brief", "get_stop_parking_curbs"]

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
    """Whether the county of the current request can reach a Toolbox server."""
    return connection_for(config.current(), _local_binary()) is not None


def _local_binary() -> str | None:
    """The Toolbox binary, but only when the config it runs is present too."""
    return binary() if TOOLS_FILE.is_file() else None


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
    """One MCP toolset per county, limited to the named tools. Empty if none can connect."""
    return county_toolsets(tool_names, config.COUNTIES.values(), _local_binary())


def county_toolsets(
    tool_names: list[str], counties: Iterable[config.County], local_binary: str | None
) -> list[McpToolset]:
    out = []
    for county in counties:
        connection = connection_for(county, local_binary)
        if connection is None:
            continue
        out.append(
            McpToolset(
                connection_params=connection,
                header_provider=_auth_header(county.toolbox_url),
                tool_filter=ForCounty(tool_names, county.fips),
                tool_list_cache_ttl_seconds=TOOL_LIST_CACHE_S,
            )
        )
    return out


def connection_for(
    county: config.County, local_binary: str | None
) -> StreamableHTTPConnectionParams | StdioConnectionParams | None:
    """The county's Cloud Run service if it has a URL, else the local binary, else None."""
    if county.toolbox_url:
        return StreamableHTTPConnectionParams(
            url=f"{service_base(county.toolbox_url)}/mcp", timeout=MCP_TIMEOUT_S
        )
    if local_binary is None:
        return None
    env = {
        **os.environ,
        "GOOGLE_CLOUD_PROJECT": config.PROJECT,
        "A4I_HEALTH_DATASET": county.dataset,
        "A4I_COUNTY_FIPS": county.fips,
        "A4I_TRANSIT_TABLE": county.transit_table,
    }
    return StdioConnectionParams(
        server_params=StdioServerParameters(
            command=local_binary, args=["--config", str(TOOLS_FILE), "--stdio"], env=env
        ),
        timeout=MCP_TIMEOUT_S,
    )


def service_base(url: str) -> str:
    """The service URL without a trailing slash: the identity token's audience."""
    return url.rstrip("/")


def _auth_header(toolbox_url: str):
    if not toolbox_url:
        return None
    audience = service_base(toolbox_url)

    async def bearer(_context) -> dict[str, str]:
        return await _tokens.bearer_header(audience)

    return bearer
