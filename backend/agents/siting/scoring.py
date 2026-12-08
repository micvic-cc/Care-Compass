"""Turn tract evidence into three defensible rankings, four stops each.

Pure functions, no I/O and no model. Everything here is deterministic, so the same tables
always give the same candidates and the model is only asked to choose between them. The
planner calls this through the `score_and_rank_tracts` tool (tools/ranking.py).

Inputs are planner-side only: need (uninsured, screenable conditions), reach (transport,
mobility) and distance to a safety-net site. No race or ethnicity, no SVI composite, no
air quality.

The rankings adapt to the county, and say so:
- Transport uses "lack of reliable transportation" where CDC publishes it (40 states) and
  falls back to "households with no vehicle" where it does not.
- Distance to a safety-net clinic is a ranking input only where it separates
  neighborhoods (config.DISTANCE_MATTERS_KM). Where the whole county is close to care, it
  is replaced by mobility difficulty and reported, not ranked on.
"""

import math

from . import params as config

# Where each number comes from and how fine a claim it can carry. Every fact the system
# states carries one of these, so no sentence blends a tract with a region.
SCALE_MODELED = "census tract, modeled estimate (CDC PLACES 2025)"
SCALE_SURVEY = "census tract, survey estimate (CDC SVI 2022, ACS 2018-2022)"
SCALE_POINT = "measured: straight line from tract center to a facility point (HRSA, CMS)"
SCALE_DERIVED = "census tract, derived from a survey rate and a population count"
SCALE_HPSA = "federal shortage designation covering the tract (HRSA)"
SCALE_TRANSIT = "measured: straight line from tract center to a station (team transit table)"

FACTS = {
    "total_pop": ("residents", "", "census tract, population count as published with CDC PLACES"),
    "pct_uninsured": ("adults 18 to 64 with no health insurance", "%", SCALE_MODELED),
    "pct_no_vehicle": ("households with no vehicle", "%", SCALE_SURVEY),
    "pct_lack_transport": ("adults who lack reliable transportation", "%", SCALE_MODELED),
    "pct_mobility_difficulty": (
        "adults with serious difficulty walking or climbing stairs",
        "%",
        SCALE_MODELED,
    ),
    "km_to_safety_net": ("km to the nearest safety-net clinic in the county", "km", SCALE_POINT),
    "km_to_any_care": ("km to the nearest care site of any kind in the county", "km", SCALE_POINT),
    "hpsa_score": ("federal primary-care shortage score, out of 25", "", SCALE_HPSA),
    "meters_to_nearest_ada_subway": (
        "meters to the nearest wheelchair-accessible subway station",
        "m",
        SCALE_TRANSIT,
    ),
    "pct_commute_60_plus_min": (
        "workers whose commute takes an hour or longer",
        "%",
        "census tract, survey estimate (ACS 2020-2024, team transit table)",
    ),
    "pct_diabetes": ("adults with diabetes", "%", SCALE_MODELED),
    "pct_asthma": ("adults with asthma", "%", SCALE_MODELED),
    "pct_copd": ("adults with COPD", "%", SCALE_MODELED),
    "extra_km_if_uninsured": (
        "extra km to a safety-net clinic, over the nearest clinic of any kind",
        "km",
        SCALE_POINT,
    ),
    "pct_high_bp": ("adults with high blood pressure", "%", SCALE_MODELED),
    "pct_no_checkup": ("adults with no routine checkup in the past year", "%", SCALE_MODELED),
    "uninsured_residents": ("estimated residents with no health insurance", "", SCALE_DERIVED),
    "mean_pm": ("annual mean PM2.5 particulate matter level", "ug/m3", SCALE_MODELED),
    "pollution_rank": ("county pollution rank (1 = highest PM2.5 exposure)", "", SCALE_MODELED),
    "composite_bad_score": ("composite shortage, access, and pollution score", "", SCALE_DERIVED),
    "km_to_pat_clinic": ("measured distance from patient tract to nearest clinic", "km", SCALE_POINT),
}

TIE_TOLERANCE = 0.03  # two composite scores closer than this are not a real difference


def haversine_km(lat1, lon1, lat2, lon2) -> float:
    r = 6371.0088
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def pct_rank(values: list) -> list:
    """Rank within the list on a 0 to 1 scale, ties sharing the average rank. None stays None."""
    known = sorted(v for v in values if v is not None)
    n = len(known)
    if n < 2:
        return [None if v is None else 0.0 for v in values]
    first, count = {}, {}
    for i, v in enumerate(known):
        first.setdefault(v, i)
        count[v] = count.get(v, 0) + 1
    return [None if v is None else (first[v] + (count[v] - 1) / 2) / (n - 1) for v in values]


def join_tracts(burden: list[dict], access: list[dict]) -> list[dict]:
    """Left join from burden, as the notebook advises, and add the derived columns."""
    by_id = {a["geo_id"]: a for a in access}
    out = []
    for b in burden:
        t = dict(b)
        t.update({k: v for k, v in by_id.get(b["geo_id"], {}).items() if k != "geo_id"})
        t["pct_no_checkup"] = (
            None if t.get("pct_checkup") is None else round(100 - t["pct_checkup"], 1)
        )
        rate, pop = t.get("pct_uninsured_all_ages"), t.get("total_pop")
        t["uninsured_residents"] = None if rate is None or not pop else round(rate / 100 * pop)
        out.append(t)
    return out


def usable(tracts: list[dict], col: str) -> bool:
    """A column is a signal only if most tracts have a value and the values differ."""
    values = [t.get(col) for t in tracts if t.get(col) is not None]
    return len(values) >= config.USABLE_SHARE * max(len(tracts), 1) and len(set(values)) > 1


def county_signals(tracts: list[dict]) -> dict:
    """Which signals this county's data can carry. Decides the rankings, and is reported."""
    km = sorted(t["km_to_safety_net"] for t in tracts if t.get("km_to_safety_net") is not None)
    p90 = km[min(len(km) - 1, int(0.9 * len(km)))] if km else None
    distance = bool(km) and p90 >= config.DISTANCE_MATTERS_KM
    transport = "pct_lack_transport" if usable(tracts, "pct_lack_transport") else "pct_no_vehicle"
    return {
        "transport_measure": transport,
        "transport_label": FACTS[transport][0],
        "distance_used_to_rank": distance,
        "km_to_safety_net_90th_percentile": None if p90 is None else round(p90, 2),
        "km_to_safety_net_farthest": round(km[-1], 2) if km else None,
        "shortage_score_published": usable(tracts, "hpsa_score"),
        # The team's transit table. Where it exists and distance to a clinic does not
        # separate neighborhoods, distance to an accessible subway station does.
        "transit_published": usable(tracts, "meters_to_nearest_ada_subway"),
    }


def rankings_for(signals: dict) -> dict:
    """The three rankings, built from the signals this county actually has."""
    transport = signals["transport_measure"]
    if signals["distance_used_to_rank"]:
        reach = ["km_to_safety_net"]
    elif signals.get("transit_published"):
        reach = ["meters_to_nearest_ada_subway", "pct_mobility_difficulty"]
    else:
        reach = ["pct_mobility_difficulty"]
    cannot = [transport, *reach, "pct_uninsured"]
    names = ", ".join(FACTS[c][0] for c in cannot)
    count = {3: "three", 4: "four"}.get(len(cannot), str(len(cannot)))
    people = (
        "Estimated number of uninsured residents, among tracts more than "
        f"{config.FAR_FROM_SAFETY_NET_KM:g} km from a safety-net clinic."
        if signals["distance_used_to_rank"]
        else "Estimated number of uninsured residents in the tract. Distance is not used: "
        "in this county it does not separate neighborhoods."
    )
    return {
        "cannot_get_there": {
            "label": "Cannot get there",
            "definition": (
                f"Average of {count} ranks within the county: {names}. Rates, not "
                "head counts, so a small tract can lead."
            ),
            "inputs": cannot,
        },
        "most_people": {
            "label": "Most people",
            "definition": people + " Head counts, so large tracts lead.",
            "inputs": ["uninsured_residents"],
        },
        "screenable": {
            "label": "Screenable conditions",
            "definition": (
                "Average of four ranks within the county: diabetes, high blood "
                "pressure, no checkup in the past year, and uninsured adults. What a "
                "blood-pressure cuff and a glucometer would find."
            ),
            "inputs": ["pct_diabetes", "pct_high_bp", "pct_no_checkup", "pct_uninsured"],
        },
        "team_priority": {
            "label": "Team priority score",
            "definition": (
                "The team's weighted score: illness burden 35% (asthma and COPD count 1.5 "
                "each, diabetes 0.5), barriers 30% (uninsured adults, households with no "
                "vehicle), access gap 20% (extra km to a safety-net clinic). The formula's "
                "air-quality term and weekly respiratory multiplier are left out of the "
                "order: one is a 12 km grid and the other a single regional figure, so "
                "neither can tell one tract from another."
            ),
            "inputs": [
                "pct_asthma",
                "pct_copd",
                "pct_diabetes",
                "pct_uninsured",
                "pct_no_vehicle",
                "extra_km_if_uninsured",
            ],
        },
    }


def priority_score(t: dict) -> float:
    """The team's priority score for one tract, from tract-level figures only."""
    w = config.PRIORITY_WEIGHTS
    burden = t["pct_asthma"] * 1.5 + t["pct_copd"] * 1.5 + t["pct_diabetes"] * 0.5
    barriers = t["pct_uninsured"] * 0.5 + t["pct_no_vehicle"] * 0.5
    access = min(t["extra_km_if_uninsured"] * 2.0, 100)
    return round(burden * w["burden"] + barriers * w["barriers"] + access * w["access"], 2)


def _complete(t: dict, cols: list[str]) -> bool:
    return (
        (t.get("total_pop") or 0) >= config.MIN_TRACT_POP
        and t.get("latitude") is not None
        and all(t.get(c) is not None for c in cols)
    )


def score_tracts(tracts: list[dict], rankings: dict, signals: dict) -> dict[str, list[dict]]:
    """Score every eligible tract under each ranking. Returns ranking id -> best first."""
    scored = {}
    for rid, spec in rankings.items():
        pool = [t for t in tracts if _complete(t, spec["inputs"])]
        if rid == "most_people":
            if signals["distance_used_to_rank"]:
                far = [
                    t
                    for t in pool
                    if (t.get("km_to_safety_net") or 0) > config.FAR_FROM_SAFETY_NET_KM
                ]
                pool = far if len(far) >= config.STOPS_PER_PLAN else pool
            top = max((t["uninsured_residents"] for t in pool), default=0) or 1
            rows = [
                {"geo_id": t["geo_id"], "score": round(t["uninsured_residents"] / top, 4)}
                for t in pool
            ]
        elif rid == "team_priority":
            rows = [{"geo_id": t["geo_id"], "score": priority_score(t)} for t in pool]
        else:
            ranks = [pct_rank([t[c] for t in pool]) for c in spec["inputs"]]
            rows = [
                {"geo_id": t["geo_id"], "score": round(sum(r[i] for r in ranks) / len(ranks), 4)}
                for i, t in enumerate(pool)
            ]
        rows.sort(key=lambda r: (-r["score"], r["geo_id"]))
        for i, r in enumerate(rows):
            r["rank"] = i + 1
        scored[rid] = rows
    return scored


def pick_stops(
    rows: list[dict], by_id: dict[str, dict], count: int | None = None
) -> tuple[list[dict], list[str]]:
    """Take the best tracts, skipping any within STOP_SPACING_KM of one already taken.

    Returns the locations in rank order, and the higher-ranked tracts passed over for
    being too close to one already on the list.
    """
    count = count or config.STOPS_PER_PLAN
    stops, skipped = [], []
    for r in rows:
        if len(stops) == count:
            break
        t = by_id[r["geo_id"]]
        near = any(
            haversine_km(
                t["latitude"],
                t["longitude"],
                by_id[s["geo_id"]]["latitude"],
                by_id[s["geo_id"]]["longitude"],
            )
            < config.STOP_SPACING_KM
            for s in stops
        )
        if near:
            skipped.append(r["geo_id"])
        else:
            stops.append(dict(r))
    return stops, skipped


def _fact(key: str, value) -> dict:
    label, unit, scale = FACTS[key]
    return {"key": key, "label": label, "value": value, "unit": unit, "scale": scale}


def _next_door(
    stop: dict, rows: list[dict], by_id: dict[str, dict], chosen: set, keys: list[str]
) -> dict | None:
    """The nearest tract that did not get a stop, and where it ranked. 'Why not next door?'"""
    here = by_id[stop["geo_id"]]
    rank_of = {r["geo_id"]: r for r in rows}
    best = None
    for gid, t in by_id.items():
        if gid in chosen or t.get("latitude") is None:
            continue
        km = haversine_km(here["latitude"], here["longitude"], t["latitude"], t["longitude"])
        if best is None or km < best[0]:
            best = (km, gid)
    if best is None:
        return None
    km, gid = best
    r = rank_of.get(gid)
    return {
        "geo_id": gid,
        "km_apart": round(km, 1),
        "neighborhood": by_id[gid].get("neighborhood"),
        "rank": r["rank"] if r else None,
        "score": r["score"] if r else None,
        "facts": [_fact(k, by_id[gid].get(k)) for k in keys],
    }


def build_candidates(
    burden: list[dict],
    access: list[dict],
    scheduled: list[dict] | None = None,
    worst_risk_areas: list[dict] | None = None,
) -> dict:
    """Four rankings. Each returns a ranked list of spaced locations for the operator:
    the first four are the suggested calendar (`stops`), the rest are `alternates`.
    Every number carries its scale. When scheduling data is available from BigQuery
    (agent_scheduled_decision / agent_scheduled_table), target dates, weeks, and resident
    explanations are attached. When worst_risk_areas is provided (agent_loc_worst_risk_areas),
    locations with high pollution-driven respiratory risk are annotated."""
    tracts = join_tracts(burden, access)
    risk_map = {r["geo_id"]: r for r in (worst_risk_areas or [])}
    for t in tracts:
        if t["geo_id"] in risk_map:
            t["mean_pm"] = risk_map[t["geo_id"]].get("mean_pm")
            t["pollution_rank"] = risk_map[t["geo_id"]].get("pollution_rank")
            t["composite_bad_score"] = risk_map[t["geo_id"]].get("composite_bad_score")
    by_id = {t["geo_id"]: t for t in tracts}
    signals = county_signals(tracts)
    signals["worst_pollution_risk_count"] = len(worst_risk_areas or [])
    rankings = rankings_for(signals)
    scored = score_tracts(tracts, rankings, signals)
    shown = ["total_pop", "pct_uninsured", signals["transport_measure"], "km_to_safety_net"]
    if signals["shortage_score_published"]:
        shown.append("hpsa_score")
    if signals["transit_published"]:
        shown.append("meters_to_nearest_ada_subway")
    sched_map = {s["geo_id"]: s for s in (scheduled or [])}
    candidates = []
    for rid, spec in rankings.items():
        rows = scored[rid]
        ranked, skipped = pick_stops(rows, by_id, config.RANKED_LOCATIONS)
        stops, alternates = ranked[: config.STOPS_PER_PLAN], ranked[config.STOPS_PER_PLAN :]
        chosen = {s["geo_id"] for s in stops}
        last = stops[-1]["score"] if stops else 0
        # Scores differ in scale between rankings, so "too close to call" is relative.
        tolerance = TIE_TOLERANCE * (max((r["score"] for r in rows), default=1) or 1)
        ties = [
            r["geo_id"]
            for r in rows
            if r["geo_id"] not in chosen and abs(r["score"] - last) < tolerance
        ]
        keys = list(dict.fromkeys(shown + spec["inputs"]))
        for i, s in enumerate(ranked):
            t = by_id[s["geo_id"]]
            s["list_position"] = i + 1
            s["neighborhood"] = t.get("neighborhood")
            loc_keys = list(keys)
            if s["geo_id"] in risk_map:
                r = risk_map[s["geo_id"]]
                s["pollution_rank"] = r.get("pollution_rank")
                s["mean_pm"] = r.get("mean_pm")
                s["composite_bad_score"] = r.get("composite_bad_score")
                s["is_worst_pollution_risk"] = True
                loc_keys = list(dict.fromkeys(loc_keys + ["mean_pm", "pollution_rank"]))
            s["facts"] = [_fact(k, t.get(k)) for k in loc_keys if t.get(k) is not None or k in keys]
            if s["geo_id"] in sched_map:
                sc = sched_map[s["geo_id"]]
                s["scheduled_date"] = sc.get("target_saturday_date")
                s["scheduled_week"] = sc.get("scheduled_week")
                s["resident_explanation"] = sc.get("resident_explanation")
                s["schedule_rank"] = sc.get("schedule_rank")
        for i, s in enumerate(stops):
            s["saturday"] = i + 1
            s["next_door"] = _next_door(s, rows, by_id, chosen, spec["inputs"])
        candidates.append(
            {
                "id": rid,
                "label": spec["label"],
                "definition": spec["definition"],
                "input_keys": spec["inputs"],
                "tracts_scored": len(rows),
                "stops": stops,
                "alternates": alternates,
                "skipped_for_spacing": skipped,
                "effectively_tied_with_last_stop": len(ties),
            }
        )
    signals["minimum_residents_to_be_a_stop"] = config.MIN_TRACT_POP
    return {
        "county": config.COUNTY_NAME,
        "tracts": len(tracts),
        "signals": signals,
        "candidates": candidates,
        "worst_pollution_risk_areas": worst_risk_areas or [],
    }
