"""Assemble the four-part Clinic Plan and the short readable turns. Plain code, no model.

Everything the system says about its own limits is written here from counted facts, so it
cannot be softened or dropped by a prompt.
"""

from . import params as config
from . import verify


def _fmt(fact: dict) -> str:
    v = fact.get("value")
    if v is None:
        return f"{fact['label']}: not published for this tract"
    if isinstance(v, float):
        v = f"{v:g}"
    elif isinstance(v, int):
        v = f"{v:,}"
    unit = fact.get("unit") or ""
    return f"{fact['label']}: {v}{'%' if unit == '%' else ''}"


def _pct(x) -> str:
    return "n/a" if x is None else f"{x * 100:.1f}%"


def place(stop: dict) -> str:
    """A stop as a person would name it: the neighborhood where we know it, then the tract."""
    name = stop.get("neighborhood")
    return f"{name} (census tract {stop['geo_id']})" if name else f"census tract {stop['geo_id']}"


def candidate(candidates: dict, ranking_id: str) -> dict:
    return next(c for c in candidates["candidates"] if c["id"] == ranking_id)


def stop_reason(chosen: dict, loc: dict, given: str | None = None) -> str:
    """Why this location is on the list, written from its own figures."""
    if given:
        return given
    inputs = [f for f in loc["facts"] if f["value"] is not None and f["key"] != "total_pop"]
    wanted = [f for f in inputs if f["key"] in chosen.get("input_keys", [])] or inputs
    figures = "; ".join(
        f"{f['label']} {f['value']:g}{'%' if f['unit'] == '%' else ''}" for f in wanted[:4]
    )
    return f'Ranked {loc["rank"]} of {chosen["tracts_scored"]} on "{chosen["label"]}": {figures}.'


def planner_turn(candidates: dict, draft: dict) -> str:
    """What the planner decided, in words. Shown in the chat as the planner's turn."""
    first = candidate(candidates, draft["order"][0])
    order = " > ".join(candidate(candidates, r)["label"] for r in draft["order"])
    lines = [
        "*A recommendation for the operator, who makes the final decision.*",
        "",
        f"**My order of preference:** {order}",
        "",
        draft["choice_reason"],
        "",
        f'**First choice, "{first["label"]}":**',
    ]
    for s in first["stops"]:
        lines.append(
            f"- Saturday {s['saturday']}: {place(s)}. "
            f"{stop_reason(first, s, draft['reasons'].get(first['id'], {}).get(s['geo_id']))}"
        )
    if draft.get("scale_limitations"):
        lines += ["", "**What this county's data cannot carry:**"]
        lines += [f"- {x}" for x in draft["scale_limitations"]]
    return "\n".join(lines) + verify.note(draft.get("number_check"), "the planner's argument")


def auditor_turn(
    label: str, verdict: dict, numbers: dict, next_label: str | None, all_rejected: bool
) -> str:
    """The auditor's verdict on one ranking. A rejection is its own visible turn."""
    head = "ACCEPTED" if verdict["verdict"] == "accept" else "REJECTED"
    g = numbers["guide"]
    lines = [f'**Audit of "{label}": {head}**', "", verdict["finding"], ""]
    if g["worst_group"]:
        lines.append(
            f"Least-reached group among high-need residents: {g['worst_group']}, at "
            f"{g['worst_representation']:.2f} of its share of need "
            f"(guide: {config.MIN_REPRESENTATION:g})."
        )
    for c in verdict.get("caveats") or []:
        lines.append(f"- {c}")
    if verdict["verdict"] == "reject":
        if next_label:
            lines += [
                "",
                f'This ranking is set aside. Auditing the planner\'s next choice: "{next_label}".',
            ]
        elif all_rejected:
            lines += [
                "",
                "Every ranking has now been rejected. The plan will carry the one "
                "with the smallest shortfall, and say so.",
            ]
    return "\n".join(lines) + verify.note(verdict.get("number_check"), "the auditor's finding")


def _fact_value(location: dict, key: str) -> str:
    for f in location["facts"]:
        if f["key"] == key:
            v = f["value"]
            if v is None:
                return "n/a"
            if isinstance(v, int):
                return f"{v:,}"
            return f"{v:g}%" if f["unit"] == "%" else f"{v:g}"
    return "n/a"


def ranked_table(chosen: dict) -> list[str]:
    """The operator's list: every ranked location in order, suggested ones marked."""
    locations = chosen["stops"] + chosen.get("alternates", [])
    keys = {f["key"] for loc in locations for f in loc["facts"] if f["value"] is not None}
    transport = "pct_lack_transport" if "pct_lack_transport" in keys else "pct_no_vehicle"
    heading = "Lack transport" if transport == "pct_lack_transport" else "No vehicle"
    rows = [
        f"| # | Location | Suggested | Score | Rank of {chosen['tracts_scored']} | Residents "
        f"| Uninsured adults | {heading} | km to safety-net clinic |",
        "|---:|---|---|---:|---:|---:|---:|---:|---:|",
    ]
    for loc in locations:
        suggested = f"Saturday {loc['saturday']}" if loc.get("saturday") else "alternate"
        cells = [
            str(loc["list_position"]),
            place(loc),
            suggested,
            f"{loc['score']:g}",
            str(loc["rank"]),
            _fact_value(loc, "total_pop"),
            _fact_value(loc, "pct_uninsured"),
            _fact_value(loc, transport),
            _fact_value(loc, "km_to_safety_net"),
        ]
        rows.append("| " + " | ".join(cells) + " |")
    return rows


def ui_ranked_locations(candidates: dict, draft: dict) -> list[dict]:
    """The same list for a screen: what the operator chooses from."""
    chosen = candidate(candidates, draft["ranking_id"])
    reasons = draft["reasons"].get(draft["ranking_id"], {})
    return [
        {
            "position": loc["list_position"],
            "tract_geoid": loc["geo_id"],
            "name": loc.get("neighborhood"),
            "ranking": chosen["label"],
            "score": loc["score"],
            "rank_in_county": loc["rank"],
            "suggested_saturday": loc.get("saturday"),
            "date": loc.get("scheduled_date"),
            "week": loc.get("scheduled_week"),
            "resident_explanation": loc.get("resident_explanation"),
            "reason": (
                loc.get("resident_explanation")
                or stop_reason(chosen, loc, reasons.get(loc["geo_id"]))
            ),
            "figures": {f["key"]: f["value"] for f in loc["facts"]},
        }
        for loc in chosen["stops"] + chosen.get("alternates", [])
    ]


def writer_turn(materials: dict) -> str:
    """The first stop's materials. Shown in the chat as the outreach writer's turn."""
    first = materials["stops"][0]
    more = len(materials["stops"]) - 1
    return "\n".join(
        [
            "**For the first Saturday**",
            "",
            first["english"],
            "",
            first["spanish"],
            "",
            f"*Text message:* {first.get('sms_english', '')}",
            "",
            f"*Why here and not next door:* {first['why_here_english']}",
            "",
            f"({more} more set(s), one per stop, are in part 4 of the plan.)",
        ]
    )


def limits(context: dict, candidates: dict) -> list[str]:
    """What we could not tell you. Counted facts, each with the scale it comes from."""
    air, dis, acc = context["air"], context.get("disease"), context["access"]
    weeks = context.get("disease_weeks") or {}
    sig = candidates["signals"]
    sites = ", ".join(f"{s['n']} {s['site_kind']}" for s in context["care_sites"])
    out = [
        "**The plan names a census tract, not a parking spot.** A tract is about 4,000 "
        "people. The street, the lot and the permission to park are local decisions.",
    ]
    if sig["distance_used_to_rank"]:
        out.append(
            "**Distances are straight lines, not travel time.** They run from the center of "
            "a tract to a facility point. No public federal dataset gives travel time to care."
        )
    else:
        out.append(
            f"**Distance was not used to rank, because here it does not separate "
            f"neighborhoods.** Nine tracts in ten are within "
            f"{sig['km_to_safety_net_90th_percentile']:g} km of a safety-net clinic and the "
            f"farthest is {sig['km_to_safety_net_farthest']:g} km away, in a straight line. "
            f"Only {acc['gap_tracts']} of {acc['tracts']} tracts are farther from a clinic "
            f"that takes the uninsured than from any clinic. A van here answers a different "
            f"problem than distance: people who are close to a clinic and still not seen."
        )
    if context["shortage_areas"]:
        out.append(
            f"**Federal shortage designations cover almost the whole county** "
            f"({context['shortage_areas']} live designations), so they do not pick one "
            f"neighborhood over another. The score is shown per stop and was not ranked on."
        )
    else:
        out.append(
            f"**{config.COUNTY_NAME} has no live federal shortage areas,** so there is no "
            f"federal travel-time score behind this plan."
        )
    out.append(
        f"**The clinic list is federal only** ({sites}), and only sites inside the county "
        "line. Free clinics, county clinics and clinics just over the line are not in it, so "
        "every distance is an upper bound."
    )
    line = context.get("county_line")
    if line is None:
        out.append(
            "**How much the county line inflates distance was not measured** in this run: "
            "the statewide site list was not loaded."
        )
    else:
        ranked = {
            s["geo_id"]
            for c in candidates["candidates"]
            for s in c["stops"] + c.get("alternates", [])
        }
        hit = len(ranked & set(line["tracts"]))
        out.append(
            f"**We measured what the county line does to distance.** Counting federal "
            f"safety-net sites anywhere in the state, {len(line['tracts'])} of "
            f"{acc['tracts']} tracts have one over the line that is more than "
            f"{line['threshold_km']:g} km closer than the nearest inside the county "
            f"(largest difference: {line['largest_km']:g} km). "
            + (
                f"{hit} of the {len(ranked)} locations ranked across this plan's rankings "
                f"are among them: read their distance as too high."
                if hit
                else f"None of the {len(ranked)} locations ranked across this plan's "
                f"rankings is among them, so the line does not move this plan."
            )
        )
    out.append(
        "**Illness, insurance and transportation figures are modeled estimates** (CDC "
        "PLACES), a prediction about people like the people who live in a tract, not a "
        "count. Two tracts a point apart may be the same."
    )
    out.append(
        "**Two uninsured measures are used, on purpose, and they are not the same.** The "
        "uninsured rate in the rankings, and in the audit's definition of high need, is "
        "adults aged 18 to 64 (CDC PLACES, modeled). The count of uninsured residents "
        'behind "Most people" is the all-ages rate (CDC SVI, a survey estimate) times the '
        "tract's population. The adult rate reads higher where many residents are over 65, "
        "because Medicare covers them. Do not compare one with the other."
    )
    if sig["transport_measure"] == "pct_no_vehicle":
        out.append(
            "**Transport is measured by vehicle ownership** (a survey estimate), because CDC "
            'does not publish "lack of reliable transportation" for this state. Owning no '
            "car is not the same as being unable to get a ride."
        )
    if sig.get("transit_published"):
        out.append(
            "**Transit distances are straight lines too.** They run from the center of a "
            "tract to a station, from the team's transit table, not along streets. "
            "Neighborhood names are the nearest named area to the tract center and may not "
            "match what residents call the place."
        )
    named = any(s.get("neighborhood") for c in candidates["candidates"] for s in c["stops"])
    if named and not sig.get("transit_published"):
        out.append(
            "**Place names here are cities, not neighborhoods.** Each is the Census place "
            "that contains the center of the tract, with a compass direction from the city's "
            'center for large cities ("Atlanta (southwest)"). No transit figures are loaded '
            "for this county."
        )
    out.append(
        f"**Air quality cannot separate neighborhoods here.** Average PM2.5 runs from "
        f"{air['min_mean_pm']} to {air['max_mean_pm']} across {air['tracts']} tracts because "
        "the source is a 12 km model grid. It was not used to rank."
    )
    if dis:
        out.append(
            f"**Respiratory illness is a regional figure, and it is not current.** The latest "
            f"week is {dis['week_end']}, for the area {dis['hsa_counties']} together "
            f"(COVID {dis['percent_visits_covid']}% of emergency visits, trend "
            f'"{dis["ed_trends_covid"]}"). It says nothing about any one neighborhood and was '
            "not used to rank."
        )
    else:
        out.append(
            f"**There is no respiratory illness data for this region at all.** The table "
            f"holds {weeks.get('weeks', 0)} weeks and {weeks.get('weeks_with_data', 0)} of "
            f'them carry a figure: CDC reports "Data Unavailable" for this Health Service '
            f'Area throughout. That is no data. It is not "no increase".'
        )
    out.append(
        f"**Tracts with fewer than {config.MIN_TRACT_POP:,} residents cannot be a stop.** "
        f"A ranking built on rates would otherwise put a nearly empty tract first."
    )
    out.append(
        f"**Race and ethnicity were never a ranking input.** They were used only "
        f"afterwards, to audit the finished plan (part 3). {candidates['tracts']} tracts "
        f"were scored."
    )
    return out


def clinic_plan(
    candidates: dict,
    final: dict,
    audit_log: list[dict],
    limit_lines: list[str],
    materials: dict | None,
    flyer_check: dict | None = None,
) -> str:
    final_id, first_id = final["ranking_id"], final["order"][0]
    chosen = candidate(candidates, final_id)
    md = [f"# Clinic Plan: {config.COUNTY_NAME} County, four Saturdays", ""]

    md += [
        "## 1. Ranked locations, and a suggested calendar",
        "",
        "**You decide.** The scheduler ranks; it does not choose for you. Below are the "
        f"{len(chosen['stops']) + len(chosen.get('alternates', []))} highest-ranked locations on "
        f"this ranking that are at least {config.STOP_SPACING_KM:g} km apart. The first "
        f"{len(chosen['stops'])} are suggested for the four Saturdays, and the rest are "
        "alternates you can swap in. The audit in part 3 was run on the suggested four: a "
        "different set needs its own audit.",
        "",
        *ranked_table(chosen),
        "",
        f'**Ranking used: "{chosen["label"]}".** {chosen["definition"]}',
        "",
    ]
    if final.get("all_rejected"):
        md += [
            "**The equity audit rejected this ranking, and every other one.** It is "
            "shown because its shortfall is the smallest (part 3). Treat this calendar as "
            "a draft for a person to decide on, not as an approved plan.",
            "",
        ]
    elif not final.get("audited"):
        md += ["**This ranking has not been audited** (part 3).", ""]
    if final_id == first_id:
        md += [f"**Why this ranking, in the planner's words:** {final['choice_reason']}", ""]
    else:
        first = candidate(candidates, first_id)
        position = final["order"].index(final_id) + 1
        md += [
            f"**This is not the planner's first choice.** The planner preferred "
            f'"{first["label"]}" and the equity audit rejected it (part 3). '
            f'"{chosen["label"]}" was choice {position} of {len(final["order"])}.',
            "",
            f"*What the planner argued for its first choice, kept here so the "
            f"disagreement is visible:* {final['choice_reason']}",
            "",
        ]
    for s in chosen["stops"]:
        md.append(f"### Saturday {s['saturday']}: {place(s)}")
        md.append(stop_reason(chosen, s, final["reasons"].get(final_id, {}).get(s["geo_id"])))
        md.append("")
        for f in s["facts"]:
            md.append(f"- {_fmt(f)} *({f['scale']})*")
        nd = s.get("next_door")
        if nd and nd.get("rank"):
            md.append(
                f"- Next door, {place(nd)} ({nd['km_apart']} km away) ranks "
                f"{nd['rank']} of {chosen['tracts_scored']} on this measure; this tract "
                f"ranks {s['rank']}."
            )
        md.append("")
    if chosen["skipped_for_spacing"]:
        md.append(
            f"{len(chosen['skipped_for_spacing'])} higher-ranked tract(s) were passed over "
            f"because they sit within {config.STOP_SPACING_KM:g} km of a stop already chosen."
        )
    if chosen["effectively_tied_with_last_stop"]:
        md.append(
            f"{chosen['effectively_tied_with_last_stop']} other tract(s) score so close to "
            f"the last stop that the difference is not real. The fourth Saturday is a "
            f"judgment call among them."
        )
    md.append("")

    md += ["## 2. What we could not tell you", ""]
    md += [f"- {x}" for x in limit_lines]
    md.append("")

    md += ["## 3. Who this plan lands on", ""]
    if not audit_log:
        md += [
            "**This plan was not audited.** The audit data could not be read. Do not "
            "treat it as having passed.",
            "",
        ]
    if final.get("all_rejected"):
        md += [
            "**The auditor rejected every ranking.** No four-stop plan we built reaches "
            "every group in proportion to its share of need. The plan above is the one "
            "with the smallest shortfall. That is a finding, and it is reported here "
            "rather than hidden.",
            "",
        ]
    for e in audit_log:
        n = e["numbers"]
        head = "accepted" if e["verdict"] == "accept" else "rejected"
        md += [f'### "{e["label"]}": {head}', "", e["finding"], ""]
        md += [
            f"Stops reach {n['catchment_residents']:,} residents within "
            f"{n['catchment_km']:g} km (straight line), including "
            f"{n['high_need_residents_reached']:,} of {n['high_need_residents']:,} residents "
            f"of high-need tracts ({_pct(n['overall_coverage'])}). High need means "
            f"{n['high_need_definition']}.",
            "",
            "| Group | Share of county | Share of people the stops reach | Share of "
            "high-need residents | Reached, relative to share of need |",
            "|---|---:|---:|---:|---:|",
        ]
        for g in n["groups"]:
            rep = "n/a" if g["representation"] is None else f"{g['representation']:.2f}"
            md.append(
                f"| {g['group']} | {_pct(g['share_of_county'])} | "
                f"{_pct(g['share_of_catchment'])} | {_pct(g['share_of_high_need'])} | "
                f"{rep}{'' if g['judged'] else ' (too few to judge)'} |"
            )
        md += ["", f"*{n['guide']['rule']} Source: {n['source']}.*", ""]
        c = n.get("communication") or {}
        if c.get("pct_limited_english_near_stops") is not None:
            md += [
                f"Near these stops, {c['pct_limited_english_near_stops']:g}% of residents "
                f"have limited English (county: {c['pct_limited_english_county']:g}%) and "
                f"{c['pct_no_internet_near_stops']:g}% of households have no internet "
                f"(county: {c['pct_no_internet_county']:g}%). *({c['source']})*",
                "",
            ]
        for cav in e.get("caveats") or []:
            md.append(f"- {cav}")
        md.append("")

    md += ["## 4. What you hand to the neighborhood", ""]
    if not materials or not materials.get("stops"):
        md += ["The outreach materials could not be written in this run.", ""]
    else:
        md += ["Words in [square brackets] are for the outreach team to fill in.", ""]
        promised = sorted(
            {
                w
                for f in materials["stops"]
                for v in f.values()
                if isinstance(v, str)
                for w in ("free", "gratis", "no cost", "sin costo", "gratuit")
                if w in v.lower()
            }
        )
        if promised:
            md += [
                f"**Check before printing:** the draft below uses the word(s) "
                f"{', '.join(promised)}. Cost and insurance have not been confirmed.",
                "",
            ]
        named = {s["geo_id"]: place(s) for s in chosen["stops"]}
        for f in materials["stops"]:
            held = ((flyer_check or {}).get("problems") or {}).get(f["geo_id"])
            md += [f"### {named.get(f['geo_id'], 'Tract ' + f['geo_id'])}", ""]
            if held:
                md += [
                    "**Hold before printing.** A code check of this stop's materials "
                    f"against the brief found: {'; '.join(held)}.",
                    "",
                ]
            md += [
                "**Flyer, English**",
                "",
                f["english"],
                "",
                "**Volante, español**",
                "",
                f["spanish"],
                "",
                f"**Text message:** {f.get('sms_english', '')}",
                "",
                f"**Mensaje de texto:** {f.get('sms_spanish', '')}",
                "",
                "*If someone asks why here and not the next neighborhood:* "
                f"{f['why_here_english']}",
                "",
                f"*Si alguien pregunta por qué aquí:* {f['why_here_spanish']}",
                "",
            ]
    return "\n".join(md)


# --- what the map UI reads from session state ------------------------------------------------
# The UI draws from three keys, in the shapes of schemas.Plan and schemas.Audit and a
# bilingual string: `plan`, `audit` and `explanation`. They are written by code from what
# the agents decided, so the map and the chat can never disagree.


def ui_plan(candidates: dict, draft: dict) -> dict:
    """The current draft as the map draws it: four stops, each with its reason."""
    chosen = candidate(candidates, draft["ranking_id"])
    reasons = draft["reasons"].get(draft["ranking_id"], {})
    return {
        "status": "planned",
        "county_fips": config.COUNTY_FIPS,
        "stops": [
            {
                "saturday": s["saturday"],
                "tract_geoid": s["geo_id"],
                "date": s.get("scheduled_date"),
                "week": s.get("scheduled_week"),
                "priority_score": s.get("priority_score"),
                "schedule_rank": s.get("schedule_rank"),
                "pollution_rank": s.get("pollution_rank"),
                "mean_pm": s.get("mean_pm"),
                "composite_bad_score": s.get("composite_bad_score"),
                "reason": (
                    s.get("resident_explanation")
                    or stop_reason(chosen, s, reasons.get(s["geo_id"]))
                ),
                # Every ranking input is a tract-level figure or a distance from the tract.
                "resolution": "tract",
            }
            for s in chosen["stops"]
        ],
        "problem": None,
    }


def ui_no_plan(problem: str) -> dict:
    return {"status": "no_data", "county_fips": config.COUNTY_FIPS, "stops": [], "problem": problem}


def ui_audit(draft: dict, verdict: dict, numbers: dict) -> dict:
    """One finding per stop. The audit judges the plan as a whole, so the stops share it."""
    accepted = verdict["verdict"] == "accept"
    g = numbers["guide"]
    if g["worst_group"]:
        detail = (
            f'"{draft["ranking_label"]}" reaches {g["worst_group"]} residents of high-need '
            f"tracts at {g['worst_representation']:.2f} of their share of need "
            f"(guide: {config.MIN_REPRESENTATION:g}). This is a finding about the four stops "
            f"together, not about this tract alone."
        )
    else:
        detail = "No group was large enough among high-need residents to judge."
    return {
        "verdict": "approve" if accepted else "revise",
        "findings": [
            {"tract_geoid": geo_id, "severity": "pass" if accepted else "fail", "detail": detail}
            for geo_id in draft["stops"]
        ],
    }


def ui_explanation(candidates: dict, final: dict, materials: dict) -> str:
    """English then Spanish, in the layout the UI splits on."""
    chosen = candidate(candidates, final["ranking_id"])
    named = {s["geo_id"]: s for s in chosen["stops"]}

    def block(lang: str) -> list[str]:
        out = []
        for m in materials["stops"]:
            # The model writes the id. If it does not match a stop, keep the text and
            # drop the heading: a flyer with no label beats a run that ends in an error.
            stop = named.get(m.get("geo_id"))
            if stop:
                day = "Saturday" if lang == "english" else "Sábado"
                where = stop.get("neighborhood") or f"tract {stop['geo_id']}"
                out += [f"{day} {stop['saturday']}: {where}", ""]
            out += [m.get(lang, ""), ""]
        return out

    return "\n".join(
        ["**English**", "", *block("english"), "**Español**", "", *block("spanish")]
    ).strip()
