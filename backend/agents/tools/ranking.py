"""The planner's tool. A Python function tool we built, called by the model.

`score_and_rank_tracts` holds the team's definition of "needs the van". It reads the
planner-side evidence the graph gathered (session state) and returns three rankings with
four stops each. It has no access to race or ethnicity: this module may not import the
audit side, and tests/unit/test_siting.py checks that.
"""

from google.adk.tools import ToolContext

from ..siting import params as config
from ..siting import scoring


def check_tables(burden: list[dict], access: list[dict]) -> str | None:
    """Refuse to plan from the wrong county or from tables that do not describe the same tracts.

    The lab project is shared: a teammate reloading another county replaces these tables one
    at a time, and for a few minutes they disagree. No query fails when that happens.
    """
    wrong = sorted(
        {t["geo_id"][:5] for t in burden if not t["geo_id"].startswith(config.COUNTY_FIPS)}
    )
    if wrong:
        return (
            f"burden_tracts holds county {', '.join(wrong)}, not {config.COUNTY_NAME} "
            f"({config.COUNTY_FIPS}). The dataset `{config.HEALTH_DATASET}` has been "
            f"loaded with another county"
        )
    b, a = {t["geo_id"] for t in burden}, {t["geo_id"] for t in access}
    if len(b & a) < 0.8 * max(len(b), len(a), 1):
        return (
            f"burden_tracts and tract_access describe different tracts ({len(b & a)} of "
            f"{max(len(b), len(a))} match). The dataset `{config.HEALTH_DATASET}` is "
            f"mid-reload or holds two counties"
        )
    return None


def rank_from_state(state) -> dict:
    """Shared by the tool and by the graph's backstop, so both give the same answer."""
    config.activate(state)
    burden, access = state.get("burden_summary"), state.get("access_summary")
    if not burden or not access:
        return {
            "status": "error",
            "message": "The tract evidence has not been gathered, so nothing can be ranked.",
        }
    problem = check_tables(burden, access)
    if problem:
        return {"status": "error", "message": problem + ". Nothing was ranked."}
    context = state.get("regional_context") or {}
    scheduled = context.get("scheduled")
    candidates = scoring.build_candidates(burden, access, scheduled=scheduled)
    short = [
        c["label"] for c in candidates["candidates"] if len(c["stops"]) < config.STOPS_PER_PLAN
    ]
    if short:
        candidates["note"] = (
            f"Fewer than {config.STOPS_PER_PLAN} eligible tracts for: {', '.join(short)}. Say so."
        )
    return {"status": "success", **candidates}


def score_and_rank_tracts(tool_context: ToolContext) -> dict:
    """Scores every census tract in the county four ways and returns four ranked lists.

    Each candidate is a ranking with a definition of what it measures, its four
    highest-ranked locations at least a set distance apart (`stops`, the suggested
    calendar) and the next four as `alternates`. The operator makes the final decision.
    Every number carries the scale it comes from: a modeled tract estimate, a survey
    tract estimate, or a measured straight-line distance.
    `signals` says which measures this county's data can carry, for example whether
    distance to a clinic separates neighborhoods here at all.

    Call this once, after county_snapshot, and choose between the candidates it returns.
    It takes no arguments.
    """
    result = rank_from_state(tool_context.state)
    if result["status"] != "success":
        return result
    tool_context.state["candidates"] = {k: v for k, v in result.items() if k != "status"}
    # The model gets the suggested stops in full and the alternates by name and rank. The
    # full list stays in state for the report, so the model's reading stays short.
    slim = dict(result)
    slim["candidates"] = [
        {
            **{k: v for k, v in c.items() if k != "alternates"},
            "alternates": [
                {
                    "list_position": a["list_position"],
                    "geo_id": a["geo_id"],
                    "neighborhood": a.get("neighborhood"),
                    "rank": a["rank"],
                    "score": a["score"],
                }
                for a in c.get("alternates", [])
            ],
        }
        for c in result["candidates"]
    ]
    return slim
