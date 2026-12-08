"""The auditor's tool. A Python function tool we built, called by the model.

`run_equity_audit` is the only tool that reads race and ethnicity. It is given to the
equity auditor and to nobody else. It takes no arguments on purpose: it audits the plan
that is on the table (`draft_plan` in session state), so it cannot be pointed at tracts
to go looking for a plan that would pass.
"""

import asyncio

from google.adk.tools import ToolContext

from ..siting import audit, audit_data, scoring
from ..siting import params as config

_demographics: dict[str, list[dict]] = {}


async def measure_from_state(state) -> dict:
    """Shared by the tool and by the graph's backstop, so both give the same answer."""
    fips = config.activate(state).fips
    draft = state.get("draft_plan") or {}
    stops = draft.get("stops") or []
    burden, access = state.get("burden_summary"), state.get("access_summary")
    if not stops or not burden or not access:
        return {"status": "error", "message": "There is no draft plan to audit."}
    try:
        if fips not in _demographics:
            _demographics[fips] = await asyncio.to_thread(audit_data.fetch_demographics)
    except Exception as e:
        return {
            "status": "error",
            "message": f"The audit data could not be read ({type(e).__name__}). The plan "
            f"is NOT audited. Do not report it as passed.",
        }
    demographics = _demographics[fips]
    known = {d["geo_id"] for d in demographics}
    planned = {t["geo_id"] for t in burden}
    if not demographics or len(planned & known) < 0.8 * len(planned):
        return {
            "status": "error",
            "message": "The audit table is empty or covers a different county from the "
            "plan. The plan is NOT audited. Do not report it as passed.",
        }
    tracts = scoring.join_tracts(burden, access)
    numbers = audit.measure(stops, tracts, demographics, audit_data.GROUPS)
    numbers["communication"] = audit.communication(stops, tracts)
    return {"status": "success", "ranking": draft.get("ranking_label"), **numbers}


async def run_equity_audit(tool_context: ToolContext) -> dict:
    """Audits the draft plan against race and ethnicity data the planner was never given.

    Returns, for the four stops of the draft plan: who lives within reach of them compared
    with the county as a whole; of the residents of high-need tracts, how well each group
    is reached relative to its share of need; the guide and whether it is breached;
    margins of error where the census publishes them; and communication barriers near the
    stops (limited English, no home internet).

    Call this once before deciding. It takes no arguments.
    """
    result = await measure_from_state(tool_context.state)
    if result["status"] == "success":
        tool_context.state["audit_numbers"] = {k: v for k, v in result.items() if k != "status"}
    return result
