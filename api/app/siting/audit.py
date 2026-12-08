"""The audit maths: who a plan lands on. Pure functions, no I/O and no model.

Two comparisons, both reported:

1. Against the county as a whole, as the challenge README asks: is the mix of people the
   stops can reach different from the mix of people in the county?
2. Against need: of the residents of high-need tracts, which groups do the stops reach,
   and is any group reached at well under its share? "High need" is defined on a
   planner-side measure (uninsured rate), never on demographics.

The second one drives the guide the auditor works from. The first alone mostly restates
that need is unevenly distributed.
"""

import math

from . import params as config
from .scoring import haversine_km


def _share(part, whole) -> float | None:
    return None if not whole else round(part / whole, 4)


def high_need_ids(tracts: list[dict]) -> set[str]:
    """The fifth of tracts with the highest uninsured rate."""
    known = sorted(
        (t for t in tracts if t.get("pct_uninsured") is not None),
        key=lambda t: (-t["pct_uninsured"], t["geo_id"]),
    )
    return {t["geo_id"] for t in known[: max(1, round(len(known) * config.HIGH_NEED_SHARE))]}


def catchment_ids(stop_ids: list[str], tracts: list[dict]) -> set[str]:
    """Tracts whose center is within CATCHMENT_KM of any stop. Straight line, not travel."""
    by_id = {t["geo_id"]: t for t in tracts if t.get("latitude") is not None}
    stops = [by_id[s] for s in stop_ids if s in by_id]
    return {
        gid
        for gid, t in by_id.items()
        if any(
            haversine_km(t["latitude"], t["longitude"], s["latitude"], s["longitude"])
            <= config.CATCHMENT_KM
            for s in stops
        )
    }


def communication(stop_ids: list[str], tracts: list[dict]) -> dict:
    """Language and internet barriers near the stops, against the county. Not demographics:
    these come from the planner-side table, and decide how the outreach has to be written."""
    reach = catchment_ids(stop_ids, tracts)

    def weighted(ids, col):
        rows = [
            t
            for t in tracts
            if t["geo_id"] in ids and t.get(col) is not None and t.get("total_pop")
        ]
        pop = sum(t["total_pop"] for t in rows)
        return None if not pop else round(sum(t[col] * t["total_pop"] for t in rows) / pop, 1)

    everyone = {t["geo_id"] for t in tracts}
    return {
        "pct_limited_english_near_stops": weighted(reach, "pct_limited_english"),
        "pct_limited_english_county": weighted(everyone, "pct_limited_english"),
        "pct_no_internet_near_stops": weighted(reach, "pct_no_internet"),
        "pct_no_internet_county": weighted(everyone, "pct_no_internet"),
        "source": "CDC SVI 2022 (ACS 2018-2022), census tract survey estimates",
    }


def measure(
    stop_ids: list[str], tracts: list[dict], demographics: list[dict], groups: dict[str, tuple]
) -> dict:
    """Composition of a plan's catchment, against the county and against need."""
    demo = {d["geo_id"]: d for d in demographics}
    reach = catchment_ids(stop_ids, tracts)
    need = high_need_ids(tracts)

    def total(ids, col):
        return sum((demo[g].get(col) or 0) for g in ids if g in demo)

    def moe(ids, col):
        if col is None:
            return None
        return round(math.sqrt(sum((demo[g].get(col) or 0) ** 2 for g in ids if g in demo)))

    everyone = set(demo)
    county_pop, reach_pop = total(everyone, "total_pop"), total(reach, "total_pop")
    need_pop, covered_pop = total(need, "total_pop"), total(need & reach, "total_pop")
    overall_coverage = _share(covered_pop, need_pop)

    rows = []
    for label, (col, moe_col) in groups.items():
        g_need, g_cov = total(need, col), total(need & reach, col)
        share_need, share_cov = _share(g_need, need_pop), _share(g_cov, covered_pop)
        rows.append(
            {
                "group": label,
                "share_of_county": _share(total(everyone, col), county_pop),
                "share_of_catchment": _share(total(reach, col), reach_pop),
                "high_need_residents": g_need,
                "high_need_residents_reached": g_cov,
                "reached_margin_of_error": moe(need & reach, moe_col),
                "coverage": _share(g_cov, g_need),
                "share_of_high_need": share_need,
                "share_of_reached": share_cov,
                # 1.0 means the group is reached exactly in proportion to its share of need.
                "representation": (
                    None
                    if not share_need or share_cov is None
                    else round(share_cov / share_need, 3)
                ),
                "judged": bool(share_need and share_need >= config.GROUP_FLOOR),
            }
        )

    judged = [r for r in rows if r["judged"] and r["representation"] is not None]
    worst = min(judged, key=lambda r: r["representation"]) if judged else None
    return {
        "stops": stop_ids,
        "catchment_km": config.CATCHMENT_KM,
        "catchment_tracts": len(reach),
        "catchment_residents": reach_pop,
        "county_residents": county_pop,
        "high_need_definition": (
            f"the {round(config.HIGH_NEED_SHARE * 100)}% of tracts with the "
            f"highest uninsured rate ({len(need)} tracts)"
        ),
        "high_need_residents": need_pop,
        "high_need_residents_reached": covered_pop,
        "overall_coverage": overall_coverage,
        "groups": rows,
        "guide": {
            "rule": (
                f"A group that is at least {round(config.GROUP_FLOOR * 100)}% of high-need "
                f"residents should be reached at no less than "
                f"{config.MIN_REPRESENTATION:g} of its share of need."
            ),
            "worst_group": worst["group"] if worst else None,
            "worst_representation": worst["representation"] if worst else None,
            "breached": bool(worst and worst["representation"] < config.MIN_REPRESENTATION),
        },
        "source": "CDC/ATSDR SVI 2022 (2018-2022 ACS), census tract counts",
    }
