"""The number check: figures an agent writes must be in what its tools returned."""

import asyncio
import pathlib
import re
import types

from test_siting import _county

from agents.siting import nodes, report, scoring, verify

TOOLBOX = pathlib.Path(nodes.__file__).resolve().parent.parent / "toolbox" / "tools.yaml"


def test_a_figure_passes_at_the_precision_it_was_written():
    allowed = verify.numbers_from({"pct": 19.84, "pop": 4947, "share": 0.82, "km": 28.6})
    assert verify.check_text("19.8% of 4,947 residents, 28.6 km", allowed)["not_found"] == []
    assert verify.check_text("about 20%", allowed)["not_found"] == []  # 19.84 rounds to 20
    assert verify.check_text("about 5,000 residents", allowed)["not_found"] == []
    assert verify.check_text("reached at 82% of its share", allowed)["not_found"] == []
    assert verify.check_text("19.3%", allowed)["not_found"] == ["19.3"]
    assert verify.check_text("7,200 residents and 31 km", allowed)["not_found"] == ["7,200", "31"]


def test_names_with_digits_and_task_numbers_are_not_figures():
    r = verify.check_text("PM2.5 on a 12 km grid; adults 18-64; Saturday 3; COVID-19", set())
    assert r["not_found"] == []


def test_an_unknown_tract_id_is_caught():
    known = verify.tract_ids_from({"stops": ["36005002300"]})
    assert verify.check_text("tract 36005002300", set(), known)["not_found"] == []
    assert verify.check_text("tract 36005999999", set(), known)["not_found"] == ["36005999999"]


def test_numbers_are_read_out_of_the_json_text_an_mcp_tool_returns():
    result = {"content": [{"type": "text", "text": '[{"km": 1.25, "stops": [3,4,5]}]'}]}
    assert verify.numbers_from(result) == {1.25, 3.0, 4.0, 5.0}


def test_a_rate_becomes_the_nearest_plain_fraction():
    assert verify.plain_rate(19.8)["english"] == "about 1 in 5"
    assert verify.plain_rate(19.8)["spanish"] == "aproximadamente 1 de cada 5"
    assert verify.plain_rate(33.0)["english"] == "about 1 in 3"
    assert verify.plain_rate(62.0)["english"] == "about 3 in 5"
    assert verify.plain_rate(2.0)["english"] == "fewer than 1 in 20"
    assert verify.plain_rate(None) is None


def _brief():
    rate = {"what": "adults with no health insurance", "value": 19.8, "unit": "%"}
    rate["plain"] = verify.plain_rate(19.8)
    km = {"what": "km to the nearest safety-net clinic", "value": 6.4, "unit": "km"}
    return {
        "fill_in_exactly": ["[place]", "[date and time]"],
        "stops": [{"geo_id": "13121000100", "facts": [rate, km], "next_neighborhood": []}],
    }


def _flyer(**kw):
    base = {
        "geo_id": "13121000100",
        "english": "About 1 in 5 adults here has no health insurance. [place] [date and time]",
        "spanish": "Aproximadamente 1 de cada 5 adultos no tiene seguro. [place] [date and time]",
        "sms_english": "The health van is coming. [place] [date and time]",
        "sms_spanish": "Viene la clínica móvil. [place] [date and time]",
        "why_here_english": "The nearest clinic is 6.4 km away.",
        "why_here_spanish": "La clínica más cercana está a 6,4 km.",
    }
    base.update(kw)
    return {"stops": [base]}


def test_a_flyer_written_from_the_brief_passes_in_both_languages():
    r = verify.check_materials(_flyer(), _brief())
    assert r["problems"] == {} and r["checked"] == 4


def test_a_flyer_is_held_for_an_invented_figure_a_time_or_a_different_fraction():
    bad = _flyer(
        english="About 1 in 3 adults here has no insurance. Saturday at 10 am. [place]",
        why_here_spanish="La clínica más cercana está a 9 km.",
    )
    found = verify.check_materials(bad, _brief())["problems"]["13121000100"]
    text = " | ".join(found)
    assert "english: 1 in 3 is not in the brief" in text
    assert "english: 10 is not in the brief" in text
    assert "why_here_spanish: 9 is not in the brief" in text
    assert "placeholder dropped ([date and time])" in text
    assert "english and spanish give different fractions" in text


def _state():
    burden, access = _county()
    cands = scoring.build_candidates(burden, access)
    return {"burden_summary": burden, "access_summary": access, "candidates": cands}, cands


def test_the_planners_argument_is_checked_and_an_invented_figure_is_shown():
    state, cands = _state()
    first = cands["candidates"][0]
    real = next(f["value"] for f in first["stops"][0]["facts"] if f["key"] == "pct_uninsured")
    choice = {
        "order": [c["id"] for c in cands["candidates"]],
        "choice_reason": f"The first stop has {real:g}% uninsured adults and 71.3% in poverty.",
        "scale_limitations": [],
    }
    ctx = types.SimpleNamespace(state=state, event_author="")
    events = list(nodes.record_plan(ctx, choice))
    draft = events[-1].actions.state_delta["draft_plan"]
    assert draft["number_check"]["not_found"] == ["71.3"]
    assert "Number check: 1 figure(s)" in report.planner_turn(cands, draft)
    assert "71.3" in report.planner_turn(cands, draft)


def test_the_auditors_finding_is_checked_against_its_measurements():
    state, cands = _state()
    order = [c["id"] for c in cands["candidates"]]
    plan = {"order": order, "choice_reason": "", "reasons": {}, "scale_limitations": []}
    state |= {"audit_report": [], "draft_plan": nodes._draft(cands, plan, 0)}
    state["audit_numbers"] = {
        "guide": {"worst_group": "B", "worst_representation": 0.91, "breached": False}
    }
    verdict = {"verdict": "accept", "finding": "Group B is reached at 0.91, not 0.55."}
    ctx = types.SimpleNamespace(state=state, event_author="")

    async def run():
        return [e async for e in nodes.route_on_audit(ctx, verdict)]

    events = asyncio.run(run())
    log = events[-1].actions.state_delta["audit_report"]
    assert log[0]["number_check"]["not_found"] == ["0.55"]


def test_the_plan_says_how_many_written_figures_trace_to_tool_output():
    clean = {"planner": {"checked": 5, "not_found": []}, "writer": {"checked": 3, "problems": {}}}
    assert "8 were found." in verify.summary(clean)
    dirty = {"planner": {"checked": 5, "not_found": ["71.3"]}}
    assert "4 were found, 1 were not (planner: 71.3)" in verify.summary(dirty)
    assert "wrote no figures" in verify.summary({})


def test_the_toolbox_holds_no_second_ranking_and_no_other_countys_facts():
    """The ranking is code. A lookup that orders tracts by its own formula is a second
    ranking, and a caveat that names one county is false for every other."""
    text = TOOLBOX.read_text(encoding="utf-8")
    statements = re.findall(r"^statement: \|\n((?:  .*\n|\n)+)", text, re.MULTILINE)
    assert statements
    for sql in statements:
        assert "COALESCE(b.pct_checkup, 75)" not in sql
        assert not re.search(r"'[^'\n]*\bBronx\b[^'\n]*'", sql), "a county's fact in fixed SQL"
        assert not re.search(r"ORDER BY \(\s*COALESCE", sql), "a ranking formula in a lookup"


def _context(county_line):
    return {
        "air": {"min_mean_pm": 8.1, "max_mean_pm": 8.4, "tracts": 40},
        "disease": None,
        "disease_weeks": {"weeks": 201, "weeks_with_data": 0},
        "care_sites": [{"site_kind": "FQHC", "n": 3}],
        "shortage_areas": 0,
        "access": {"tracts": 40, "gap_tracts": 5},
        "county_line": county_line,
    }


def test_the_plan_counts_what_the_county_line_does_to_distance():
    _, cands = _state()
    stop = cands["candidates"][0]["stops"][0]["geo_id"]
    far = {"threshold_km": 0.5, "tracts": ["13121999999", "13121999998"], "largest_km": 20.2}
    text = " ".join(report.limits(_context(far), cands))
    assert "2 of 40 tracts" in text and "20.2 km" in text
    assert "so the line does not move this plan" in text
    hit = " ".join(report.limits(_context({**far, "tracts": [stop]}), cands))
    assert "are among them: read their distance as too high" in hit
    assert "was not measured" in " ".join(report.limits(_context(None), cands))


def test_why_here_may_not_rest_on_a_gap_too_small_to_call():
    here = {"key": "pct_lack_transport", "label": "adults who lack transport", "unit": "%"}
    close = nodes._plain_fact({**here, "value": 12.7}, at_the_stop=15.2)
    assert close["too_close_to_call"] and close["at_the_stop"]["english"] == "about 1 in 7"
    assert "too_close_to_call" not in nodes._plain_fact({**here, "value": 9.0}, at_the_stop=15.2)

    brief = _brief()
    brief["stops"][0]["facts"].append(nodes._plain_fact({**here, "value": 15.2}))
    brief["stops"][0]["next_neighborhood"] = [close]
    said = "About 1 in 7 adults here lack transport, compared to about 1 in 8 next door."
    dicho = "Aproximadamente 1 de cada 7 adultos, frente a aproximadamente 1 de cada 8."
    found = verify.check_materials(_flyer(why_here_english=said, why_here_spanish=dicho), brief)[
        "problems"
    ]["13121000100"]
    assert any("a gap too small to call" in x for x in found)
    assert verify.check_materials(_flyer(), brief)["problems"] == {}


def test_two_counts_joined_by_out_of_are_two_figures_not_a_fraction():
    """From a live Fulton run: the auditor's sentence, and the measurements it had."""
    numbers = {"catchment_residents": 110079, "high_need_residents_reached": 62635}
    numbers |= {"high_need_residents": 187502, "overall_coverage": 0.334, "catchment_km": 3.0}
    said = (
        "the plan reaches 110,079 residents and 62,635 out of 187,502 high-need residents "
        "(33.4% overall coverage) within a 3 km radius"
    )
    r = verify.check_auditor({"finding": said}, numbers)
    assert r == {"checked": 5, "not_found": []}
    wrong = verify.check_auditor({"finding": said.replace("62,635", "82,635")}, numbers)
    assert wrong["not_found"] == ["82,635"]


def test_the_plan_says_which_uninsured_measure_is_which():
    _, cands = _state()
    text = " ".join(report.limits(_context(None), cands))
    assert "adults aged 18 to 64 (CDC PLACES, modeled)" in text
    assert "all-ages rate (CDC SVI, a survey estimate)" in text
