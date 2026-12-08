"""The plain-code steps of the Clinic Plan graph. No model is called in this file.

State keys, and who writes and reads them:

    county_fips          choose_county           -> every step and tool (which county)
    van_profile          choose_county           -> check_evidence (planner brief), brief_writer
    burden_summary, access_summary, regional_context
                         gather_* (in parallel)  -> score_and_rank_tracts tool, audit, report
    candidates           the planner's tool      -> record_plan
    draft_plan           record_plan             -> the auditor's tool, route_on_audit
    audit_numbers        the auditor's tool      -> route_on_audit
    audit_status, revision_feedback, audit_report
                         route_on_audit          -> record of the loop, report
    final_plan           route_on_audit          -> brief_writer, report
    ranked_locations     code                    -> the operator's list: eight in order
    plan, audit, explanation
                         code, from the above    -> the map UI (schemas.Plan, schemas.Audit)
    scale_limitations, outreach_materials, clinic_plan
                         assemble_clinic_plan

The planner never receives anything from the audit side. A rejection moves the draft on
to the planner's next choice; `revision_feedback` records that it happened, and holds no
audit finding.
"""

import asyncio
import json

from google.adk.agents.context import Context
from google.adk.events.event import Event

from ..tools import equity_audit as audit_tools
from ..tools import ranking as tools
from ..tools import toolbox_mcp as mcp_tools
from . import data, report, verify
from . import params as config

# Agent names, as the agent folders and the chat UI spell them.
PLANNER, AUDITOR, WRITER, ROOT = "planner", "auditor", "explainer", "coordinator"


def _text(value) -> str:
    return json.dumps(value, ensure_ascii=False, default=str)


def _tool_numbers(ctx: Context, agent: str) -> list:
    """Numbers an agent's own lookups returned, recorded by the RecordToolNumbers plugin."""
    return (ctx.state.get("tool_numbers") or {}).get(agent) or []


# --- which county is this request about? --------------------------------------------------


def _message_text(node_input) -> str:
    parts = getattr(node_input, "parts", None)
    if parts:
        return " ".join(p.text for p in parts if getattr(p, "text", None))
    if isinstance(node_input, dict):
        return " ".join(
            p.get("text", "") for p in node_input.get("parts", []) if isinstance(p, dict)
        )
    return str(node_input or "")


def operator_first(order: list[str], requested: str | None) -> list[str]:
    """Put the ranking the operator asked for first. The operator decides, the planner advises."""
    if requested in order:
        return [requested, *(r for r in order if r != requested)]
    return order


def choose_county(ctx: Context, node_input):
    """Pick the county and any onboard van toolkit from the message. Earlier choices stick."""
    msg = _message_text(node_input)
    named = config.county_from_text(msg)
    earlier_fips = ctx.state.get("county_fips") or ""
    earlier = config.COUNTIES.get(earlier_fips)
    county = named or earlier or config.COUNTIES[config.DEFAULT_FIPS]
    van_named = config.van_from_text(msg)
    same_county = not earlier or earlier.fips == county.fips
    van_profile = van_named or (ctx.state.get("van_profile") if same_county else None)
    others = ", ".join(c.name for c in config.COUNTIES.values() if c.fips != county.fips)
    if named:
        note = f"Planning for {county.name} County."
    elif earlier:
        note = f"No county named, so staying with {county.name} County."
    else:
        note = (
            f"No county named, so planning for {county.name} County. "
            f"Name another to switch: {others}."
        )
    if van_profile:
        note += f" Onboard van equipment: {van_profile['equipment_summary']}."
    yield Event(message=note)
    requested = config.ranking_from_text(msg)
    yield Event(
        output=county.fips,
        state={
            "county_fips": county.fips,
            "requested_ranking": requested,
            "van_profile": van_profile,
        },
    )


# --- evidence, gathered in parallel. Each branch writes its own key. ----------------


async def _gather(key: str, fetch, table: str) -> Event:
    try:
        value = await asyncio.to_thread(fetch)
        if not value:
            return Event(
                output=f"{key}: empty", state={key: None, f"{key}_error": f"{table} is empty"}
            )
        return Event(output=f"{key}: ok", state={key: value, f"{key}_error": None})
    except Exception as e:  # reported to the user by check_evidence, not raised
        return Event(
            output=f"{key}: failed",
            state={key: None, f"{key}_error": f"could not read {table}: {type(e).__name__}: {e}"},
        )


async def gather_burden(ctx: Context):
    config.activate(ctx.state)
    return await _gather(
        "burden_summary", data.fetch_burden, f"{config.HEALTH_DATASET}.burden_tracts"
    )


async def gather_access(ctx: Context):
    config.activate(ctx.state)
    return await _gather(
        "access_summary", data.fetch_access, f"{config.HEALTH_DATASET}.tract_access"
    )


async def gather_context(ctx: Context):
    config.activate(ctx.state)
    return await _gather(
        "regional_context", data.fetch_context, f"the {config.HEALTH_DATASET} context tables"
    )


# --- refuse bad tables, then brief the planner ----------------------------------------


def check_evidence(ctx: Context):
    config.activate(ctx.state)
    keys = ("burden_summary", "access_summary", "regional_context")
    errors = [e for e in (ctx.state.get(f"{k}_error") for k in keys) if e]
    if not errors:
        mixed = tools.check_tables(ctx.state["burden_summary"], ctx.state["access_summary"])
        errors = [mixed] if mixed else []
    if errors:
        yield Event(
            message="I could not build a plan, because "
            + "; ".join(errors)
            + ". Nothing was planned from partial data."
        )
        yield Event(
            output="nothing planned",
            route="failed",
            state={
                "plan": report.ui_no_plan("; ".join(errors)),
                "audit": None,
                "explanation": None,
            },
        )
        return
    mcp = (
        "MCP Toolbox lookups are available."
        if mcp_tools.available()
        else "MCP Toolbox is not installed here, so the planner works without its lookups."
    )
    yield Event(
        message=f"Gathered {len(ctx.state['burden_summary'])} census tracts for "
        f"{config.COUNTY_NAME} County from three tables in parallel. {mcp}"
    )
    van_profile = ctx.state.get("van_profile")
    brief = {
        "county": config.COUNTY_NAME,
        "county_fips": config.COUNTY_FIPS,
        "task": "Fill four Saturdays for one mobile clinic van.",
        "stops_needed": config.STOPS_PER_PLAN,
        "requested_ranking": ctx.state.get("requested_ranking"),
    }
    if van_profile:
        brief["van_equipment"] = van_profile["equipment_summary"]
        brief["clinical_focus"] = van_profile["conditions_targeted"]
    yield Event(
        output=_text(brief),
        route="ok",
        state={
            "plan": None,
            "audit": None,
            "explanation": None,
            "candidates": None,
            "draft_plan": None,
            "audit_numbers": None,
            "audit_status": None,
            "revision_feedback": None,
            "audit_report": [],
            "final_plan": None,
            "outreach_materials": None,
            "tool_numbers": None,
            "writer_brief": None,
            "number_checks": None,
        },
    )


def nothing_planned(ctx: Context):
    """Where the graph ends when the tables cannot be trusted. Says nothing more."""
    return None


# --- planner's choice -> draft_plan ---------------------------------------------------


def _draft(cands: dict, plan: dict, attempt: int) -> dict:
    current = report.candidate(cands, plan["order"][attempt])
    return {
        **plan,
        "attempt": attempt,
        "ranking_id": current["id"],
        "ranking_label": current["label"],
        "stops": [s["geo_id"] for s in current["stops"]],
    }


def record_plan(ctx: Context, node_input: dict):
    config.activate(ctx.state)
    cands = ctx.state.get("candidates")
    used_tool = bool(cands)
    if not cands:
        # Backstop: the model answered without calling its tool. The graph runs the same
        # code so the plan still rests on the team's scoring, and the chat says so.
        result = tools.rank_from_state(ctx.state)
        if result["status"] != "success":
            yield Event(message=f"I could not build a plan: {result['message']}")
            yield Event(output="nothing planned", route="failed")
            return
        cands = {k: v for k, v in result.items() if k != "status"}
    valid = [c["id"] for c in cands["candidates"]]
    order = [r for r in dict.fromkeys(node_input.get("order") or []) if r in valid]
    order += [r for r in valid if r not in order]  # the planner must rank all three
    order = operator_first(order, ctx.state.get("requested_ranking"))
    reasons: dict[str, dict[str, str]] = {}
    for r in node_input.get("stop_reasons") or []:
        reasons.setdefault(r.get("ranking_id", ""), {})[r.get("geo_id", "")] = r.get("reason", "")
    plan = {
        "order": order,
        "choice_reason": node_input.get("choice_reason", ""),
        "reasons": reasons,
        "scale_limitations": node_input.get("scale_limitations") or [],
    }
    # The argument is the planner's own words. Compare its figures with what it was given.
    plan["number_check"] = verify.check_planner(
        plan, cands, ctx.state.get("regional_context"), _tool_numbers(ctx, PLANNER)
    )
    draft = _draft(cands, plan, 0)
    ctx.event_author = PLANNER
    note = (
        ""
        if used_tool
        else (
            "\n\n*The planner answered without calling its scoring tool, "
            "so the graph ran the same scoring itself.*"
        )
    )
    yield Event(message=report.planner_turn(cands, draft) + note)
    yield Event(
        output="plan recorded",
        route="ok",
        state={
            "candidates": cands,
            "draft_plan": draft,
            "plan": report.ui_plan(cands, draft),
            "ranked_locations": report.ui_ranked_locations(cands, draft),
        },
    )


# --- the audit ------------------------------------------------------------------------


def brief_auditor(ctx: Context):
    config.activate(ctx.state)
    draft = ctx.state["draft_plan"]
    # The auditor gets the stops. Not the planner's argument: an agent shown the case for
    # a plan tends to defend it.
    packet = {
        "county": config.COUNTY_NAME,
        "ranking": draft["ranking_label"],
        "stops": draft["stops"],
    }
    yield Event(
        output=_text(packet),
        state={
            "audit_numbers": None,
            "plan": report.ui_plan(ctx.state["candidates"], draft),
            "ranked_locations": report.ui_ranked_locations(ctx.state["candidates"], draft),
        },
    )


async def route_on_audit(ctx: Context, node_input: dict):
    config.activate(ctx.state)
    cands, draft = ctx.state["candidates"], ctx.state["draft_plan"]
    numbers = ctx.state.get("audit_numbers")
    used_tool = bool(numbers)
    ctx.event_author = AUDITOR
    if not numbers:
        # Backstop: the model gave a verdict without calling its tool. A verdict with no
        # measurements behind it does not count; measure now, or mark the plan unaudited.
        result = await audit_tools.measure_from_state(ctx.state)
        if result["status"] != "success":
            yield Event(message=f"**This plan is NOT audited.** {result['message']}")
            yield Event(
                output="not audited",
                route="proceed",
                state={
                    "audit_status": "NOT_AUDITED",
                    "final_plan": {**draft, "all_rejected": False, "audited": False},
                },
            )
            return
        numbers = {k: v for k, v in result.items() if k != "status"}
    verdict = {
        "verdict": "reject" if node_input.get("verdict") == "reject" else "accept",
        "finding": node_input.get("finding", ""),
        "caveats": node_input.get("caveats") or [],
    }
    if not used_tool:
        verdict["caveats"] = verdict["caveats"] + [
            "The auditor gave this verdict before the measurements were taken; they are "
            "shown below so the verdict can be checked against them."
        ]
    verdict["number_check"] = verify.check_auditor(
        verdict,
        numbers,
        [
            *_tool_numbers(ctx, AUDITOR),
            config.MIN_REPRESENTATION,
            config.GROUP_FLOOR,
            config.HIGH_NEED_SHARE,
        ],
    )
    log = list(ctx.state.get("audit_report") or [])
    log.append(
        {
            "ranking_id": draft["ranking_id"],
            "label": draft["ranking_label"],
            **verdict,
            "numbers": numbers,
        }
    )
    attempt = draft["attempt"]
    more = attempt + 1 < min(len(draft["order"]), config.MAX_AUDITS)

    if verdict["verdict"] == "accept":
        yield Event(
            message=report.auditor_turn(draft["ranking_label"], verdict, numbers, None, False)
        )
        yield Event(
            output="accepted",
            route="proceed",
            state={
                "audit": report.ui_audit(draft, verdict, numbers),
                "audit_report": log,
                "audit_status": "PASS",
                "final_plan": {**draft, "all_rejected": False, "audited": True},
            },
        )
    elif more:
        nxt = _draft(cands, draft, attempt + 1)
        yield Event(
            message=report.auditor_turn(
                draft["ranking_label"], verdict, numbers, nxt["ranking_label"], False
            )
        )
        yield Event(
            output="rejected",
            route="revise",
            state={
                "audit": report.ui_audit(draft, verdict, numbers),
                "audit_report": log,
                "audit_status": "REVISE",
                "draft_plan": nxt,
                "revision_feedback": (
                    f'The equity audit set aside "{draft["ranking_label"]}". The '
                    f"draft moves to the planner's next choice, "
                    f'"{nxt["ranking_label"]}". No audit finding is passed to '
                    f"planning."
                ),
            },
        )
    else:
        # Everything was rejected. Ship the smallest shortfall and say so in part 3.
        best = max(log, key=lambda e: e["numbers"]["guide"]["worst_representation"] or 0)
        final = _draft(cands, draft, draft["order"].index(best["ranking_id"]))
        yield Event(
            message=report.auditor_turn(draft["ranking_label"], verdict, numbers, None, True)
        )
        yield Event(
            output="all rejected",
            route="proceed",
            state={
                # Not approved: the map keeps the "revise" verdict on the plan it shows.
                "audit": report.ui_audit(final, verdict, best["numbers"]),
                "plan": report.ui_plan(cands, final),
                "ranked_locations": report.ui_ranked_locations(cands, final),
                "audit_report": log,
                "audit_status": "REVISE",
                "final_plan": {**final, "all_rejected": True, "audited": True},
            },
        )


# --- the writer's brief: tract and point facts only ----------------------------------

PLAIN_FACTS = {
    "pct_uninsured",
    "pct_no_vehicle",
    "pct_lack_transport",
    "meters_to_nearest_ada_subway",
    "pct_mobility_difficulty",
    "km_to_safety_net",
    "pct_diabetes",
    "pct_high_bp",
    "pct_no_checkup",
}


def _plain_fact(f: dict, at_the_stop: float | None = None) -> dict:
    """A fact for the writer. A rate comes with its wording as people ("about 1 in 5"),
    worked out here, so the model does no arithmetic and the check knows what to expect.

    For the neighborhood next door, a rate within CLOSE_CALL_POINTS of the stop's own is
    marked too close to call: both are estimates, and the gap is not a reason."""
    out = {"what": f["label"], "value": f["value"], "unit": f["unit"]}
    if f["unit"] == "%":
        out["plain"] = verify.plain_rate(f["value"])
        if at_the_stop is not None and abs(at_the_stop - f["value"]) < config.CLOSE_CALL_POINTS:
            out["too_close_to_call"] = True
            out["at_the_stop"] = verify.plain_rate(at_the_stop)
    return out


def brief_writer(ctx: Context):
    config.activate(ctx.state)
    final = report.candidate(ctx.state["candidates"], ctx.state["final_plan"]["ranking_id"])
    stops = []
    for s in final["stops"]:
        nd = s.get("next_door") or {}
        here = {f["key"]: f["value"] for f in s["facts"]}
        stops.append(
            {
                "geo_id": s["geo_id"],
                "saturday": s["saturday"],
                "neighborhood": s.get("neighborhood"),
                "next_neighborhood_name": nd.get("neighborhood"),
                "facts": [
                    _plain_fact(f)
                    for f in s["facts"]
                    if f["key"] in PLAIN_FACTS and f["value"] is not None
                ],
                "next_neighborhood": [
                    _plain_fact(f, here.get(f["key"]))
                    for f in nd.get("facts", [])
                    if f["value"] is not None
                ],
            }
        )
    numbers = ctx.state.get("audit_numbers") or {}
    van_profile = ctx.state.get("van_profile") or {}
    brief = {
        "county": config.COUNTY_NAME,
        "what_the_van_offers": (
            van_profile.get("what_the_van_offers") or config.DEFAULT_VAN_OFFERS
        ),
        "fill_in_exactly": ["[place]", "[date and time]", "[cost and insurance: confirm]"],
        # Language and internet barriers near the stops. This is why the flyer is bilingual
        # and why it cannot assume anybody will look something up online.
        "communication": numbers.get("communication"),
        "stops": stops,
    }
    yield Event(output=_text(brief), state={"writer_brief": brief})


def assemble_clinic_plan(ctx: Context, node_input: dict):
    config.activate(ctx.state)
    materials = node_input if isinstance(node_input, dict) else None
    cands, final = ctx.state["candidates"], ctx.state["final_plan"]
    log = ctx.state.get("audit_report") or []
    audits = [e["number_check"] for e in log if e.get("number_check")]
    checks = {
        "planner": final.get("number_check"),
        "auditor": {
            "checked": sum(c["checked"] for c in audits),
            "not_found": [x for c in audits for x in c["not_found"]],
        },
        "writer": verify.check_materials(
            materials, ctx.state.get("writer_brief"), _tool_numbers(ctx, WRITER)
        ),
    }
    limits = (
        report.limits(ctx.state["regional_context"], cands)
        + [verify.summary(checks)]
        + [f"**From the planner:** {x}" for x in final.get("scale_limitations") or []]
    )
    text = report.clinic_plan(cands, final, log, limits, materials, checks["writer"])
    if materials and materials.get("stops"):
        ctx.event_author = WRITER
        yield Event(
            message=report.writer_turn(materials),
            state={"explanation": report.ui_explanation(cands, final, materials)},
        )
    ctx.event_author = ROOT
    yield Event(message=text)
    yield Event(
        output=text,
        state={
            "outreach_materials": materials,
            "scale_limitations": limits,
            "clinic_plan": text,
            "number_checks": checks,
        },
    )
