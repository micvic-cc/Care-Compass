"""Unit tests for the plain-code parts of the Clinic Plan. No model, no BigQuery."""

import asyncio
import json
import pathlib
import re
import types

import pytest

from agents.siting import audit, nodes, report, scoring
from agents.siting import params as config
from agents.tools import ranking as tools
from agents.tools import toolbox_mcp as mcp_tools

PKG = pathlib.Path(__file__).resolve().parents[2] / "agents"
TOOLBOX = PKG / "toolbox" / "tools.yaml"
FIPS = config.COUNTY_FIPS
AUDIT_COLUMNS = (
    "black_pop",
    "hispanic_pop",
    "asian_pop",
    "white_pop",
    "minority_pop",
    "aian_pop",
    "nhpi_pop",
)
AUDIT_WORDS = re.compile(
    r"\b(race|racial|ethnic|ethnicity|black|hispanic|latino|asian|white|minority)\b", re.IGNORECASE
)
# Modules on the planning side of the line. None may import from the audit side.
PLANNER_SIDE = ("siting/data.py", "siting/scoring.py", "tools/ranking.py")
# The only modules allowed to name the audit dataset or its columns.
AUDIT_SIDE = {"audit_data.py"}


def _tract(i, lat, lon, **kw):
    base = {
        "geo_id": f"{FIPS}{i:06d}",
        "total_pop": 3000,
        "latitude": lat,
        "longitude": lon,
        "pct_uninsured": 10.0,
        "pct_uninsured_all_ages": 8.0,
        "pct_checkup": 75.0,
        "pct_diabetes": 10.0,
        "pct_high_bp": 30.0,
        "pct_asthma": 9.0,
        "pct_copd": 5.0,
        "pct_no_vehicle": 10.0,
        "pct_age_65_plus": 12.0,
        "pct_mobility_difficulty": 10.0,
        "pct_limited_english": 2.0,
        "pct_no_internet": 5.0,
    }
    base.update(kw)
    return base


def _county(n=40, far=True):
    """A line of tracts 1 km apart, need rising with the index.

    far=True spreads tracts up to 20 km from a safety-net clinic (a Fulton-like county).
    far=False keeps every tract within 1 km of one (a Bronx-like county).
    """
    burden = [
        _tract(
            i,
            40.80 + i * 0.009,
            -73.90,
            pct_uninsured=5.0 + i,
            pct_no_vehicle=3.0 + i,
            pct_uninsured_all_ages=4.0 + i,
            pct_diabetes=8.0 + i * 0.5,
            pct_high_bp=25.0 + i,
            pct_checkup=80.0 - i,
            pct_mobility_difficulty=5.0 + i * 0.5,
        )
        for i in range(n)
    ]
    step = 0.5 if far else 0.02
    access = [
        {
            "geo_id": b["geo_id"],
            "km_to_any_care": 0.2,
            "km_to_safety_net": 0.2 + i * step,
            "extra_km_if_uninsured": i * step,
        }
        for i, b in enumerate(burden)
    ]
    return burden, access


# --- scoring ----------------------------------------------------------------------------


def test_pct_rank_handles_ties_and_missing():
    assert scoring.pct_rank([1, 2, 2, 3, None]) == [0.0, 0.5, 0.5, 1.0, None]


def test_scoring_is_deterministic():
    burden, access = _county()
    assert scoring.build_candidates(burden, access) == scoring.build_candidates(burden, access)


def test_each_ranking_gives_four_distinct_stops_spaced_apart():
    burden, access = _county()
    by_id = {t["geo_id"]: t for t in burden}
    for c in scoring.build_candidates(burden, access)["candidates"]:
        ids = [s["geo_id"] for s in c["stops"]]
        assert len(ids) == config.STOPS_PER_PLAN == len(set(ids)), c["id"]
        for a in ids:
            for b in ids:
                if a < b:
                    km = scoring.haversine_km(
                        by_id[a]["latitude"],
                        by_id[a]["longitude"],
                        by_id[b]["latitude"],
                        by_id[b]["longitude"],
                    )
                    assert km >= config.STOP_SPACING_KM, (c["id"], a, b, km)


def test_every_fact_carries_its_scale():
    burden, access = _county()
    for c in scoring.build_candidates(burden, access)["candidates"]:
        for s in c["stops"]:
            assert s["facts"] and all(f["scale"] for f in s["facts"])


def test_distance_ranks_only_where_it_separates_neighborhoods():
    spread = scoring.build_candidates(*_county(far=True))
    dense = scoring.build_candidates(*_county(far=False))

    def by(cands):
        return {c["id"]: c for c in cands["candidates"]}

    assert spread["signals"]["distance_used_to_rank"] is True
    assert "km to the nearest safety-net clinic" in by(spread)["cannot_get_there"]["definition"]
    # A county where everybody is close to a clinic must not be ranked on distance.
    assert dense["signals"]["distance_used_to_rank"] is False
    assert "km to the nearest safety-net clinic" not in by(dense)["cannot_get_there"]["definition"]
    assert "does not separate neighborhoods" in by(dense)["most_people"]["definition"]


def test_transport_measure_falls_back_when_the_state_does_not_publish_it():
    burden, access = _county()
    assert (
        scoring.build_candidates(burden, access)["signals"]["transport_measure"] == "pct_no_vehicle"
    )
    with_measure = [dict(b, pct_lack_transport=5.0 + i) for i, b in enumerate(burden)]
    assert (
        scoring.build_candidates(with_measure, access)["signals"]["transport_measure"]
        == "pct_lack_transport"
    )


def test_team_transit_table_is_used_when_present_and_names_the_stops():
    burden, access = _county(far=False)
    transit = [
        dict(a, neighborhood=f"Area {i}", meters_to_nearest_ada_subway=200.0 + i * 50)
        for i, a in enumerate(access)
    ]
    cands = scoring.build_candidates(burden, transit)
    assert cands["signals"]["transit_published"] is True
    cannot = next(c for c in cands["candidates"] if c["id"] == "cannot_get_there")
    assert "wheelchair-accessible subway" in cannot["definition"]
    assert all(s["neighborhood"] for s in cannot["stops"])


# --- isolation: race and ethnicity never reach the planner ---------------------------------


def test_only_the_audit_modules_name_the_audit_dataset_or_its_columns():
    for path in PKG.rglob("*.py"):
        if path.name in AUDIT_SIDE:
            continue
        src = path.read_text(encoding="utf-8")
        assert "a4i_audit" not in src, f"{path.name} names the audit dataset"
        for col in AUDIT_COLUMNS:
            assert col not in src, f"{path.name} names the audit column {col}"


def test_planner_side_modules_do_not_import_the_audit_side():
    for name in PLANNER_SIDE:
        src = (PKG / name).read_text(encoding="utf-8")
        assert not re.search(r"^\s*(from|import)\s[^\n]*audit", src, re.MULTILINE), (
            f"{name} imports from the audit side"
        )


def test_what_the_planner_tool_returns_has_no_demographics():
    burden, access = _county()
    state = {"burden_summary": burden, "access_summary": access}
    packet = json.dumps(tools.rank_from_state(state))
    assert not AUDIT_WORDS.search(packet), AUDIT_WORDS.search(packet)


def test_mcp_tools_are_split_between_planner_and_auditor():
    assert not set(mcp_tools.PLANNER_TOOLS) & set(mcp_tools.AUDIT_TOOLS)
    docs = [d for d in TOOLBOX.read_text(encoding="utf-8").split("\n---\n") if "kind: tool\n" in d]
    names = {re.search(r"^name: (\S+)", d, re.MULTILINE).group(1): d for d in docs}
    everything = (
        set(mcp_tools.PLANNER_TOOLS) | set(mcp_tools.AUDIT_TOOLS) | set(mcp_tools.OUTREACH_TOOLS)
    )
    assert set(names) == everything
    assert len(mcp_tools.PLANNER_TOOLS + mcp_tools.AUDIT_TOOLS + mcp_tools.OUTREACH_TOOLS) == len(
        everything
    )  # no tool on two sides of the line
    # No planner or explainer tool may read the audit dataset. Every audit tool does.
    for tool in mcp_tools.AUDIT_TOOLS:
        assert "a4i_audit" in names[tool], tool
    for tool in mcp_tools.PLANNER_TOOLS + mcp_tools.OUTREACH_TOOLS:
        assert "a4i_audit" not in names[tool], tool
        for col in AUDIT_COLUMNS:
            assert col not in names[tool], (tool, col)


def test_the_planner_agent_is_not_handed_the_audit_tool():
    from agents import agent

    planner_tools = {getattr(t, "__name__", type(t).__name__) for t in agent.planner.tools}
    auditor_tools = {getattr(t, "__name__", type(t).__name__) for t in agent.auditor.tools}
    assert "run_equity_audit" in auditor_tools
    writer_tools = list(agent.explainer.tools)
    assert "run_equity_audit" not in planner_tools and "score_and_rank_tracts" in planner_tools
    assert "run_equity_audit" not in {getattr(t, "__name__", "") for t in writer_tools}
    # The explainer's MCP tools are filtered to the outreach list, never the audit list.
    for toolset in writer_tools:
        assert toolset.tool_filter.tool_names == set(mcp_tools.OUTREACH_TOOLS)


# --- the audit maths, against a hand-built county ------------------------------------------

GROUPS = {"A": ("a_pop", None), "B": ("b_pop", None)}


def test_audit_representation_matches_hand_calculation(monkeypatch):
    monkeypatch.setattr(config, "HIGH_NEED_SHARE", 0.5)
    monkeypatch.setattr(config, "CATCHMENT_KM", 1.0)
    # Four tracts far apart. Tracts 0 and 1 are high need (highest uninsured).
    tracts = [
        _tract(0, 33.0, -84.0, pct_uninsured=30.0),
        _tract(1, 34.0, -84.0, pct_uninsured=25.0),
        _tract(2, 35.0, -84.0, pct_uninsured=5.0),
        _tract(3, 36.0, -84.0, pct_uninsured=4.0),
    ]
    ids = [t["geo_id"] for t in tracts]
    demo = [
        {"geo_id": ids[0], "total_pop": 1000, "a_pop": 800, "b_pop": 200},
        {"geo_id": ids[1], "total_pop": 1000, "a_pop": 200, "b_pop": 800},
        {"geo_id": ids[2], "total_pop": 1000, "a_pop": 500, "b_pop": 500},
        {"geo_id": ids[3], "total_pop": 1000, "a_pop": 500, "b_pop": 500},
    ]
    m = audit.measure([ids[0]], tracts, demo, GROUPS)  # one stop, reaching tract 0 only
    by = {g["group"]: g for g in m["groups"]}
    assert m["high_need_residents"] == 2000 and m["high_need_residents_reached"] == 1000
    # A is half of high-need residents and 80% of those reached: 0.8 / 0.5 = 1.6.
    assert by["A"]["representation"] == pytest.approx(1.6)
    # B is half of high-need residents and 20% of those reached: 0.2 / 0.5 = 0.4.
    assert by["B"]["representation"] == pytest.approx(0.4)
    assert m["guide"]["worst_group"] == "B" and m["guide"]["breached"] is True


# --- the reject route: it always ends, and it never tells the planner why -------------------


def _ctx(state):
    return types.SimpleNamespace(state=state, event_author="")


def _numbers(worst):
    return {"guide": {"worst_group": "B", "worst_representation": worst, "breached": True}}


def _state():
    burden, access = _county()
    cands = scoring.build_candidates(burden, access)
    order = [c["id"] for c in cands["candidates"]]
    plan = {"order": order, "choice_reason": "", "reasons": {}, "scale_limitations": []}
    return {
        "candidates": cands,
        "audit_report": [],
        "draft_plan": nodes._draft(cands, plan, 0),
    }, order


def _route(state, verdict):
    async def run():
        return [
            e async for e in nodes.route_on_audit(_ctx(state), {"verdict": verdict, "finding": "f"})
        ]

    last = asyncio.run(run())[-1]
    state.update(last.actions.state_delta)
    return last.actions.route


def test_rejecting_every_ranking_ends_the_loop_and_ships_the_smallest_shortfall():
    state, order = _state()
    routes = []
    for worst in (0.4, 0.7, 0.5, 0.6):
        state["audit_numbers"] = _numbers(worst)
        routes.append(_route(state, "reject"))
    assert routes == ["revise", "revise", "revise", "proceed"]
    # "Every ranking rejected" is only true if every ranking was audited.
    assert len(state["audit_report"]) == len(order) == 4
    assert config.MAX_AUDITS >= len(order)
    assert state["final_plan"]["all_rejected"] is True
    assert state["final_plan"]["ranking_id"] == order[1]  # the 0.7 one: smallest shortfall


def test_an_accept_ends_the_loop_at_once():
    state, order = _state()
    state["audit_numbers"] = _numbers(0.9)
    assert _route(state, "accept") == "proceed"
    assert state["audit_status"] == "PASS" and state["final_plan"]["ranking_id"] == order[0]


def test_revision_feedback_carries_no_audit_finding():
    state, _ = _state()
    state["audit_numbers"] = _numbers(0.4)
    _route(state, "reject")
    assert state["audit_status"] == "REVISE"
    assert not AUDIT_WORDS.search(state["revision_feedback"])
    assert "0.4" not in state["revision_feedback"]


# --- the shared dataset guard: never plan from the wrong county or half a reload -------------


def test_tables_for_the_right_county_pass():
    burden, access = _county()
    assert tools.check_tables(burden, access) is None


def test_another_county_is_refused():
    burden, access = _county()
    other_fips = "36005" if FIPS == "13121" else "13121"
    other = [dict(b, geo_id=other_fips + b["geo_id"][5:]) for b in burden]
    assert other_fips in tools.check_tables(other, access)


def test_tables_that_describe_different_tracts_are_refused():
    burden, access = _county()
    other = [dict(a, geo_id=a["geo_id"][:5] + "9" + a["geo_id"][6:]) for a in access]
    assert "different tracts" in tools.check_tables(burden, other)


# --- picking the county from the message --------------------------------------------------------


def test_a_named_county_is_picked_and_an_unnamed_one_falls_back():
    assert config.county_from_text("Plan four Saturdays for Fulton County").fips == "13121"
    assert config.county_from_text("what about atlanta?").fips == "13121"
    assert config.county_from_text("Plan the Bronx").fips == "36005"
    assert config.county_from_text("Plan next month") is None


def test_each_county_reads_its_own_dataset_and_reach():
    bronx, fulton = (
        config.activate({"county_fips": "36005"}),
        config.activate({"county_fips": "13121"}),
    )
    assert bronx.dataset != fulton.dataset
    assert config.COUNTY_FIPS == "13121" and config.HEALTH_DATASET == fulton.dataset
    config.activate({"county_fips": "36005"})
    assert config.COUNTY_NAME == "Bronx" and config.CATCHMENT_KM == bronx.catchment_km


def test_mcp_tools_show_only_for_the_county_the_request_is_about():
    only_bronx = mcp_tools.ForCounty(mcp_tools.PLANNER_TOOLS, "36005")
    tool = types.SimpleNamespace(name="county_snapshot")
    audit_tool = types.SimpleNamespace(name="county_demographic_baseline")
    in_bronx = types.SimpleNamespace(state={"county_fips": "36005"})
    in_fulton = types.SimpleNamespace(state={"county_fips": "13121"})
    assert only_bronx(tool, in_bronx) is True
    assert only_bronx(tool, in_fulton) is False
    assert only_bronx(audit_tool, in_bronx) is False  # never a planner tool


def test_the_agents_copy_of_the_extended_tools_has_not_drifted():
    """mcp_toolbox/ documents the eight extended tools; the agent runs a copy of them."""
    source = TOOLBOX.parents[3] / "mcp_toolbox" / "bronx_extended_tools.yaml"
    if not source.is_file():
        pytest.skip("mcp_toolbox/ is not in this checkout")
    wanted = set(
        re.findall(r"^name: (get_\w+|audit_\w+)$", source.read_text(encoding="utf-8"), re.M)
    )
    have = set(re.findall(r"^name: (\S+)$", TOOLBOX.read_text(encoding="utf-8"), re.M))
    wanted = {name for name in wanted if not name.endswith("_extended")}  # those are toolsets
    assert len(wanted) == 8 and wanted <= have


# --- what the map UI reads -----------------------------------------------------------------------


def _final():
    state, _ = _state()
    return state["candidates"], state["draft_plan"]


def test_the_plan_the_map_reads_has_four_valid_stops():
    cands, draft = _final()
    plan = report.ui_plan(cands, draft)
    assert plan["status"] == "planned" and plan["county_fips"] == config.COUNTY_FIPS
    assert [s["saturday"] for s in plan["stops"]] == [1, 2, 3, 4]
    assert all(re.fullmatch(r"\d{11}", s["tract_geoid"]) and s["reason"] for s in plan["stops"])


def test_a_rejection_reads_as_revise_and_an_acceptance_as_approve():
    _, draft = _final()
    numbers = _numbers(0.4)
    assert report.ui_audit(draft, {"verdict": "reject"}, numbers)["verdict"] == "revise"
    approved = report.ui_audit(draft, {"verdict": "accept"}, numbers)
    assert approved["verdict"] == "approve" and len(approved["findings"]) == 4


def test_a_flyer_with_an_unknown_stop_id_does_not_break_the_run():
    cands, draft = _final()
    good = {"geo_id": draft["stops"][0], "english": "Come by.", "spanish": "Venga."}
    stray = {"geo_id": "00000000000", "english": "Hello.", "spanish": "Hola."}
    text = report.ui_explanation(cands, draft, {"stops": [good, stray, {"english": "No id."}]})
    assert "Come by." in text and "Hello." in text and "No id." in text
    assert "**English**" in text and "\n**Español**\n" in text  # the UI splits on this


# --- the scheduler ranks, the operator decides ---------------------------------------------------


def test_every_ranking_returns_a_ranked_list_of_eight_spaced_locations():
    burden, access = _county()
    by_id = {t["geo_id"]: t for t in burden}
    for c in scoring.build_candidates(burden, access)["candidates"]:
        ranked = c["stops"] + c["alternates"]
        assert len(c["stops"]) == 4 and len(ranked) == config.RANKED_LOCATIONS, c["id"]
        assert [loc["list_position"] for loc in ranked] == list(range(1, len(ranked) + 1))
        assert [loc["rank"] for loc in ranked] == sorted(loc["rank"] for loc in ranked)
        assert all("saturday" not in a for a in c["alternates"])  # alternates are not scheduled
        for a in ranked:
            for b in ranked:
                if a["geo_id"] < b["geo_id"]:
                    km = scoring.haversine_km(
                        by_id[a["geo_id"]]["latitude"],
                        by_id[a["geo_id"]]["longitude"],
                        by_id[b["geo_id"]]["latitude"],
                        by_id[b["geo_id"]]["longitude"],
                    )
                    assert km >= config.STOP_SPACING_KM


def test_team_priority_score_matches_hand_calculation():
    tract = {
        "pct_asthma": 10.0,
        "pct_copd": 6.0,
        "pct_diabetes": 12.0,
        "pct_uninsured": 20.0,
        "pct_no_vehicle": 30.0,
        "extra_km_if_uninsured": 4.0,
    }
    # burden (10*1.5 + 6*1.5 + 12*0.5) = 30; barriers (20*0.5 + 30*0.5) = 25; access 4*2 = 8
    assert scoring.priority_score(tract) == pytest.approx(30 * 0.35 + 25 * 0.30 + 8 * 0.20)


def test_team_priority_ranking_is_offered_and_leaves_air_and_illness_out_of_the_order():
    cands = scoring.build_candidates(*_county())
    team = next(c for c in cands["candidates"] if c["id"] == "team_priority")
    assert "12 km grid" in team["definition"] and "regional figure" in team["definition"]
    assert set(config.PRIORITY_WEIGHTS) == {"burden", "barriers", "access"}
    for s in team["stops"]:
        assert not {f["key"] for f in s["facts"]} & {"mean_pm", "percent_visits_combined"}


def test_the_operators_list_marks_the_suggested_four():
    state, _ = _state()
    ranked = report.ui_ranked_locations(state["candidates"], state["draft_plan"])
    assert len(ranked) == config.RANKED_LOCATIONS
    assert [r["suggested_saturday"] for r in ranked] == [1, 2, 3, 4, None, None, None, None]
    assert all(re.fullmatch(r"\d{11}", r["tract_geoid"]) for r in ranked)


def test_the_planner_reads_alternates_by_name_only():
    burden, access = _county()
    ctx = types.SimpleNamespace(state={"burden_summary": burden, "access_summary": access})
    seen = tools.score_and_rank_tracts(ctx)
    for c in seen["candidates"]:
        assert all("facts" not in a for a in c["alternates"])  # short for the model
    kept = ctx.state["candidates"]["candidates"]
    assert all("facts" in a for c in kept for a in c["alternates"])  # full for the report


def test_a_stop_reason_is_written_from_the_stops_own_figures():
    state, _ = _state()
    chosen = report.candidate(state["candidates"], state["draft_plan"]["ranking_id"])
    stop = chosen["stops"][0]
    reason = report.stop_reason(chosen, stop)
    assert f"Ranked {stop['rank']} of {chosen['tracts_scored']}" in reason
    value = next(f["value"] for f in stop["facts"] if f["key"] == chosen["input_keys"][0])
    assert f"{value:g}" in reason
    assert report.stop_reason(chosen, stop, "The planner said so.") == "The planner said so."


def test_build_candidates_annotates_scheduled_and_pollution_risk():
    burden, access = _county()
    top_geo = burden[0]["geo_id"]
    sched_geo = burden[1]["geo_id"]
    scheduled = [
        {
            "geo_id": sched_geo,
            "schedule_rank": 1,
            "scheduled_week": "Week 1 (Saturday)",
            "target_saturday_date": "2026-12-12",
            "priority_score": 45.5,
            "resident_explanation": "Prioritized for Saturday mobile deployment.",
        }
    ]
    worst_risk = [
        {
            "geo_id": top_geo,
            "pollution_rank": 1,
            "mean_pm": 9.85,
            "composite_bad_score": 35.0,
            "pct_asthma": 14.5,
        }
    ]
    cands = scoring.build_candidates(
        burden, access, scheduled=scheduled, worst_risk_areas=worst_risk
    )
    assert cands["signals"]["worst_pollution_risk_count"] == 1
    assert len(cands["worst_pollution_risk_areas"]) == 1

    all_locs = [loc for c in cands["candidates"] for loc in (c["stops"] + c["alternates"])]
    top_matches = [loc for loc in all_locs if loc["geo_id"] == top_geo]
    if top_matches:
        top_loc = top_matches[0]
        assert top_loc.get("is_worst_pollution_risk") is True
        assert top_loc.get("pollution_rank") == 1
        assert top_loc.get("mean_pm") == 9.85
        assert any(f["key"] == "pollution_rank" for f in top_loc["facts"])

    sched_matches = [loc for loc in all_locs if loc["geo_id"] == sched_geo]
    if sched_matches:
        s_loc = sched_matches[0]
        assert s_loc.get("scheduled_week") == "Week 1 (Saturday)"
        assert s_loc.get("schedule_rank") == 1
        assert s_loc.get("resident_explanation") == "Prioritized for Saturday mobile deployment."


def test_get_worst_pollution_risk_areas_tool():
    burden, access = _county()
    worst = [
        {
            "geo_id": burden[0]["geo_id"],
            "pollution_rank": 1,
            "mean_pm": 9.85,
            "composite_bad_score": 40.0,
        }
    ]
    ctx = types.SimpleNamespace(
        state={
            "burden_summary": burden,
            "access_summary": access,
            "regional_context": {"worst_pollution_risk_areas": worst},
        }
    )
    result = tools.get_worst_pollution_risk_areas(ctx)
    assert result["status"] == "success"
    assert result["count"] == 1
    assert result["locations"][0]["pollution_rank"] == 1


def test_ui_plan_includes_schedule_and_pollution_fields():
    state, _ = _state()
    chosen = report.candidate(state["candidates"], state["draft_plan"]["ranking_id"])
    chosen["stops"][0]["priority_score"] = 42.0
    chosen["stops"][0]["schedule_rank"] = 2
    chosen["stops"][0]["pollution_rank"] = 5
    chosen["stops"][0]["mean_pm"] = 8.5
    chosen["stops"][0]["composite_bad_score"] = 30.0

    plan = report.ui_plan(state["candidates"], state["draft_plan"])
    stop0 = plan["stops"][0]
    assert stop0["priority_score"] == 42.0
    assert stop0["schedule_rank"] == 2
    assert stop0["pollution_rank"] == 5
    assert stop0["mean_pm"] == 8.5
    assert stop0["composite_bad_score"] == 30.0


def test_get_highest_clinic_distance_geolocation_tool():
    burden, access = _county()
    loc = {
        "geo_id": "13121010310",
        "distance_km": 12.44,
        "distance_meters": 12443.4,
        "county_name": "Fulton",
        "county_fips": "13121",
    }
    ctx = types.SimpleNamespace(
        state={
            "burden_summary": burden,
            "access_summary": access,
            "regional_context": {"highest_clinic_distance_geolocation": loc},
        }
    )
    result = tools.get_highest_clinic_distance_geolocation(ctx)
    assert result["status"] == "success"
    assert result["geolocation"]["geo_id"] == "13121010310"
    assert result["geolocation"]["distance_km"] == 12.44


def test_get_highest_asthma_county_tool():
    asthma_data = {
        "highest_county": "Bronx",
        "highest_fips": "36005",
        "highest_avg_pct_asthma": 11.94,
        "counties": [
            {"county_name": "Bronx", "county_fips": "36005", "avg_pct_asthma": 11.94},
            {"county_name": "Fulton", "county_fips": "13121", "avg_pct_asthma": 9.69},
        ],
        "comparison": "Bronx has the highest rate of asthma cases at 11.94% average.",
    }
    ctx = types.SimpleNamespace(
        state={
            "regional_context": {"highest_asthma_county": asthma_data},
        }
    )
    result = tools.get_highest_asthma_county(ctx)
    assert result["status"] == "success"
    assert result["highest_county"] == "Bronx"
    assert result["highest_avg_pct_asthma"] == 11.94


def test_ranking_from_text_matches_the_app_filters():
    assert (
        config.ranking_from_text("Plan 4 Saturday stops for people who cannot get to a clinic.")
        == "cannot_get_there"
    )
    assert config.ranking_from_text("Plan stops that reach the most people.") == "most_people"
    assert config.ranking_from_text("Plan stops for conditions the van can screen") == "screenable"
    assert config.ranking_from_text("Plan stops using the team priority score.") == "team_priority"
    assert config.ranking_from_text("Plan four Saturdays in the Bronx") is None


def test_operator_first_moves_the_requested_ranking_to_the_front():
    order = ["screenable", "cannot_get_there", "team_priority", "most_people"]
    assert nodes.operator_first(order, "most_people") == [
        "most_people",
        "screenable",
        "cannot_get_there",
        "team_priority",
    ]
    assert nodes.operator_first(order, None) == order
    assert nodes.operator_first(order, "unknown") == order


def test_placing_alias_package_and_prompt():
    from agents import placing

    assert hasattr(placing, "scoring")
    assert hasattr(placing, "nodes")
    assert hasattr(placing, "params")
    assert hasattr(placing, "data")

    prompt_path = pathlib.Path(__file__).resolve().parents[2] / "agents" / "planner" / "prompt.md"
    prompt_text = prompt_path.read_text(encoding="utf-8")
    assert "Placing" in prompt_text
    assert "Placing and Location Agents" in prompt_text


def test_get_scheduled_van_stops_and_urgent_care_risk_tools():
    scheduled = [
        {"geo_id": "13121006802", "schedule_rank": 1, "priority_score": 49.0},
    ]
    urgent = [
        {"geo_id": "13121006802", "pct_asthma": 14.9, "urgent_care_risk_score": 81.2},
    ]
    ctx = types.SimpleNamespace(
        state={
            "county_fips": "13121",
            "regional_context": {
                "scheduled_decision": scheduled,
                "urgent_care_risk_tracts": urgent,
                "patient_risk": {"avg_pct_asthma": 9.69, "urgent_care_risk_score": 57.4},
            },
        }
    )
    sched_res = tools.get_scheduled_van_stops(ctx)
    assert sched_res["status"] == "success" and sched_res["count"] == 1
    urgent_res = tools.get_urgent_care_risk_tracts(ctx)
    assert urgent_res["status"] == "success" and urgent_res["count"] == 1
    assert urgent_res["patient_risk_summary"]["avg_pct_asthma"] == 9.69


def test_no_agent_has_duplicate_tool_names_across_python_and_mcp():
    from agents import agent

    for llm_agent in (agent.planner, agent.auditor, agent.explainer):
        python_names = {
            t.__name__ for t in llm_agent.tools if callable(t) and hasattr(t, "__name__")
        }
        mcp_names = set()
        for t in llm_agent.tools:
            filt = getattr(t, "tool_filter", None)
            if filt is not None and hasattr(filt, "tool_names"):
                mcp_names |= set(filt.tool_names)
        overlap = python_names & mcp_names
        assert not overlap, f"{llm_agent.name} has duplicate Python/MCP tools: {overlap}"


def test_every_team_bigquery_table_is_queried_by_toolbox():
    src = TOOLBOX.read_text(encoding="utf-8")
    expected_tables = (
        "burden_tracts",
        "tract_access",
        "care_sites",
        "shortage_areas",
        "shortage_facilities",
        "exposure_tracts",
        "disease_weekly",
        "${A4I_TRANSIT_TABLE}",
        "a4i_audit.tract_demographics",
        "agent_scheduled_decision",
        "agent_loc_worst_risk_areas",
        "agent_pat_tract_clinic_distances",
        "agent_pat_urgent_care_risk_analysis",
        "street_parking_candidates",
    )
    for tbl in expected_tables:
        assert tbl in src, f"tools.yaml does not query {tbl}"
    assert "COALESCE(avg_pct_asthma" not in src


# --- onboard van clinical toolkits flow safely to planner & writer ---------------------------


def test_van_toolkits_parse_mission_prompt_and_strip_demographics_and_numbers():
    assert config.van_from_text("Plan four Saturdays for Fulton County") is None
    bronx_demo = (
        "Plan 4 Saturday stops in The Bronx prioritizing mobility difficulty and ADA subway gaps."
    )
    assert config.van_from_text(bronx_demo) is None

    prompt = (
        "Plan 4 Saturday mobile clinic stops in Fulton County, GA (13121). "
        "Equipped van clinical tools: Asthma & Pulmonary Screening Kit, "
        "Wheelchair Lift & Street-Level Exam Bay; "
        "plus 50 seasonal flu vaccines, free Hispanic outreach, pediatric spacers. "
        "Prioritize neighborhoods with high need."
    )
    prof = config.van_from_text(prompt)
    assert prof is not None
    assert prof["kits"] == ["respiratory", "mobility_access"]
    assert "seasonal flu vaccines" in prof["equipment_summary"]
    assert "pediatric spacers" in prof["equipment_summary"]
    # Demographic and banned cost clauses + standalone counts are strictly stripped
    assert not AUDIT_WORDS.search(json.dumps(prof))
    assert "free" not in json.dumps(prof).lower()
    assert "50" not in json.dumps(prof)
    assert "asthma and breathing checks" in prof["what_the_van_offers"]
    assert "no-step wheelchair lift boarding" in prof["what_the_van_offers"]


def test_choose_county_forwards_van_profile_into_planner_and_writer_briefs():
    config.activate({"county_fips": FIPS})
    county = config.COUNTIES[FIPS]
    burden, access = _county()
    cands = scoring.build_candidates(burden, access)
    order = [c["id"] for c in cands["candidates"]]
    state = {
        "burden_summary": burden,
        "access_summary": access,
        "regional_context": {"air": {}, "access": {}, "care_sites": [], "shortage_areas": 0},
        "candidates": cands,
        "final_plan": {"ranking_id": order[0], "order": order},
    }
    ctx = _ctx(state)
    msg = (
        f"Plan 4 Saturday mobile clinic stops in {county.name} ({county.fips}). "
        "Equipped van clinical tools: Asthma & Pulmonary Screening Kit; plus seasonal flu vaccines."
    )
    choose_events = list(nodes.choose_county(ctx, msg))
    state.update(choose_events[-1].actions.state_delta)
    assert state["county_fips"] == county.fips
    assert state["van_profile"]["kits"] == ["respiratory"]

    check_events = list(nodes.check_evidence(_ctx(state)))
    planner_brief = json.loads(check_events[-1].output)
    assert "Asthma & Pulmonary Screening Kit" in planner_brief["van_equipment"]
    assert "asthma" in planner_brief["clinical_focus"]

    writer_events = list(nodes.brief_writer(_ctx(state)))
    writer_brief = writer_events[-1].actions.state_delta["writer_brief"]
    assert "asthma and breathing checks" in writer_brief["what_the_van_offers"]
    assert "seasonal flu vaccines" in writer_brief["what_the_van_offers"]
