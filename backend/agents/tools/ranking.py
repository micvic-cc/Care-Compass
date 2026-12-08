"""The planner's tool. A Python function tool we built, called by the model.

`score_and_rank_tracts` holds the team's definition of "needs the van". It reads the
planner-side evidence the graph gathered (session state) and returns three rankings with
four stops each. It has no access to race or ethnicity: this module may not import the
audit side, and tests/unit/test_siting.py checks that.
"""

from google.adk.tools import ToolContext

from ..siting import data, scoring
from ..siting import params as config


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
    scheduled = context.get("scheduled_decision") or context.get("scheduled")
    worst_risk_areas = context.get("worst_pollution_risk_areas") or context.get("worst_risk_areas")
    candidates = scoring.build_candidates(
        burden, access, scheduled=scheduled, worst_risk_areas=worst_risk_areas
    )
    short = [
        c["label"] for c in candidates["candidates"] if len(c["stops"]) < config.STOPS_PER_PLAN
    ]
    if short:
        candidates["note"] = (
            f"Fewer than {config.STOPS_PER_PLAN} eligible tracts for: {', '.join(short)}. Say so."
        )
    return {"status": "success", **candidates}


def get_worst_pollution_risk_areas(tool_context: ToolContext) -> dict:
    """Returns census tracts at the highest risk for respiratory disease due to pollution.

    Reads agent_loc_worst_risk_areas (pollution_rank, mean_pm, composite_bad_score)
    and cross-references with respiratory illness rates (asthma, COPD).
    """
    config.activate(tool_context.state)
    context = tool_context.state.get("regional_context") or {}
    worst = context.get("worst_pollution_risk_areas") or context.get("worst_risk_areas") or []
    if not worst:
        return {
            "status": "no_data",
            "message": f"No pollution risk ranking table found for {config.COUNTY_NAME} County.",
            "locations": [],
        }
    return {
        "status": "success",
        "county": config.COUNTY_NAME,
        "count": len(worst),
        "locations": worst,
    }


def get_highest_clinic_distance_geolocation(tool_context: ToolContext) -> dict:
    """Identifies the tract with the highest distance to a clinic."""
    config.activate(tool_context.state)
    ctx = tool_context.state.get("regional_context") or {}
    loc = (
        ctx.get("highest_clinic_distance_geolocation")
        or data.fetch_highest_clinic_distance_geolocation()
    )
    if not loc:
        return {
            "status": "not_available",
            "message": f"No clinic distance data found for {config.COUNTY_NAME} County.",
        }
    return {
        "status": "success",
        "county": config.COUNTY_NAME,
        "county_fips": config.COUNTY_FIPS,
        "geolocation": loc,
        "explanation": (
            f"Census tract {loc.get('geo_id')} in {config.COUNTY_NAME} County has the highest "
            f"distance to a clinic at {loc.get('distance_km')} km ({loc.get('distance_meters')} "
            f"meters), representing the greatest clinic access gap for patients in the area."
        ),
    }


def get_highest_asthma_county(tool_context: ToolContext) -> dict:
    """Identifies which county has the highest rate of asthma cases."""
    ctx = tool_context.state.get("regional_context") or {}
    asthma_data = ctx.get("highest_asthma_county") or data.fetch_highest_asthma_county()
    if not asthma_data:
        return {
            "status": "not_available",
            "message": "No urgent care asthma risk analysis data found.",
        }
    return {
        "status": "success",
        "highest_county": asthma_data.get("highest_county"),
        "highest_fips": asthma_data.get("highest_fips"),
        "highest_avg_pct_asthma": asthma_data.get("highest_avg_pct_asthma"),
        "counties": asthma_data.get("counties", []),
        "comparison": asthma_data.get("comparison", ""),
    }


def get_scheduled_van_stops(tool_context: ToolContext) -> dict:
    """Returns the 8 prioritized Saturday stops from agent_scheduled_decision."""
    config.activate(tool_context.state)
    ctx = tool_context.state.get("regional_context") or {}
    rows = ctx.get("scheduled_decision") or ctx.get("scheduled") or data.fetch_scheduled_decision()
    if not rows:
        return {
            "status": "no_data",
            "message": f"No scheduled deployment table found for {config.COUNTY_NAME} County.",
            "stops": [],
        }
    return {
        "status": "success",
        "county": config.COUNTY_NAME,
        "count": len(rows),
        "stops": rows,
    }


def get_urgent_care_risk_tracts(tool_context: ToolContext) -> dict:
    """Returns top tracts by urgent_care_risk_score from agent_pat_urgent_care_risk_analysis."""
    config.activate(tool_context.state)
    ctx = tool_context.state.get("regional_context") or {}
    rows = ctx.get("urgent_care_risk_tracts") or data.fetch_urgent_care_risk_tracts()
    if not rows:
        return {
            "status": "no_data",
            "message": f"No urgent care risk table found for {config.COUNTY_NAME} County.",
            "tracts": [],
        }
    return {
        "status": "success",
        "county": config.COUNTY_NAME,
        "count": len(rows),
        "patient_risk_summary": ctx.get("patient_risk"),
        "tracts": rows,
    }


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
