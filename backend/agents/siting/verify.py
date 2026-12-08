"""Check what an agent wrote against what its tools returned. Plain code, no model.

The rankings, the audit measurements and the stop reasons are written by code. What is
left in a model's own words is the planner's argument, the auditor's finding and the
flyers. A prompt can ask a model not to invent a number; this module looks.

A figure in the text passes when it is one of the numbers the agent was given, at the
precision it was written ("19.8" needs 19.75 to 19.85; "about 5,000" allows 5%). A share
may be written as a percent (0.82 as "82%"). A tract id must be a tract we know. A
"1 in 5" must be the wording computed here from a rate the agent was given.

What it cannot do: it does not read meaning. A real number attached to the wrong
neighborhood passes, and small whole numbers pass easily because many are in the data.
It catches figures that are in no tool output at all, which is what an invented one is.
"""

import json
import re

# Whole numbers that are part of the task, not data: Saturdays 1 to 4, the 12 km air grid,
# and the age bands the insurance measures are defined on (18 to 64, 65 and over).
ALWAYS = frozenset({1.0, 2.0, 3.0, 4.0, 12.0, 18.0, 64.0, 65.0})

_NUM = re.compile(r"(?<![\w.,\-])\d+(?:[.,]\d+)*(?!\w)")
# "1 in 5", never the tail and head of two counts ("62,635 out of 187,502").
_RATIO = re.compile(
    r"(?<![\d.,])(\d{1,2})\s+(?:in|out of|de cada)\s+(\d{1,2})(?![.,]?\d)", re.IGNORECASE
)
_PLACEHOLDER = re.compile(r"\[[^\]\n]*\]")
_TRACT_ID = re.compile(r"\d{11}")

# The fractions a flyer may use for a rate. Chosen by code so a model does no arithmetic.
_FRACTIONS = [(1, k) for k in (2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20)] + [
    (2, 3),
    (3, 4),
    (2, 5),
    (3, 5),
    (4, 5),
    (3, 10),
    (7, 10),
    (9, 10),
]


def plain_rate(percent: float | None) -> dict | None:
    """A rate as people: 19.8 -> "about 1 in 5", in English and Spanish."""
    if percent is None:
        return None
    n, m = min(_FRACTIONS, key=lambda f: abs(f[0] / f[1] - percent / 100))
    if percent < 4:
        en, es = "fewer than 1 in 20", "menos de 1 de cada 20"
    elif percent > 95:
        en, es = "more than 9 in 10", "más de 9 de cada 10"
    else:
        en, es = f"about {n} in {m}", f"cerca de {n} de cada {m}"
    return {"n": n, "m": m, "english": en, "spanish": es}


def _parse(token: str, spanish: bool) -> list[tuple[float, int]]:
    """A written number as (value, decimal places). Spanish text may use a decimal comma
    or a point between thousands, so it can have two readings."""
    readings = []
    plain = token.replace(",", "")
    if plain.count(".") <= 1 and not re.search(r",\d{1,2}(?!\d)", token):
        readings.append((float(plain), len(plain.partition(".")[2])))
    if spanish:
        if re.fullmatch(r"\d+,\d{1,2}", token):
            readings.append((float(token.replace(",", ".")), len(token.partition(",")[2])))
        if re.fullmatch(r"\d{1,3}(?:\.\d{3})+", token):
            readings.append((float(token.replace(".", "")), 0))
    return readings


def numbers_from(*sources) -> set[float]:
    """Every number in what a tool returned, however it is nested."""
    found: set[float] = set()

    def walk(x):
        if isinstance(x, bool) or x is None:
            return
        if isinstance(x, (int, float)):
            found.add(float(x))
        elif isinstance(x, dict):
            for v in x.values():
                walk(v)
        elif isinstance(x, (list, tuple, set)):
            for v in x:
                walk(v)
        elif isinstance(x, str):
            text = x.strip()
            if text[:1] in "[{":
                try:  # an MCP tool hands rows back as JSON text
                    return walk(json.loads(text))
                except ValueError:
                    pass
            for m in _NUM.finditer(x):
                for value, _ in _parse(m.group(), spanish=False):
                    found.add(value)

    for s in sources:
        walk(s)
    return found


def tract_ids_from(*sources) -> set[str]:
    return set(_TRACT_ID.findall(json.dumps(sources, default=str)))


def _supported(value: float, places: int, allowed: set[float]) -> bool:
    if places == 0 and value in ALWAYS:
        return True
    tol = 0.5 * 10**-places + 1e-9
    if places == 0 and value >= 10 and value % 10 == 0:
        tol = max(tol, 0.05 * value)  # a round figure, as in "about 5,000 residents"
    return any(
        abs(a - value) <= tol or (0 < a <= 1 and abs(a * 100 - value) <= tol) for a in allowed
    )


def check_text(
    text: str,
    allowed: set[float],
    tract_ids: set[str] | None = None,
    ratios: set[tuple[int, int]] | None = None,
    spanish: bool = False,
) -> dict:
    """Count the figures in `text` and list the ones no tool returned."""
    text = _PLACEHOLDER.sub(" ", text or "")
    checked, missing = 0, []
    if ratios is not None:  # only a flyer is held to given fractions
        for m in _RATIO.finditer(text):
            checked += 1
            if (int(m.group(1)), int(m.group(2))) not in ratios:
                missing.append(m.group())
        text = _RATIO.sub(" ", text)
    for m in _NUM.finditer(text):
        token = m.group()
        checked += 1
        if _TRACT_ID.fullmatch(token):
            if tract_ids is not None and token not in tract_ids:
                missing.append(token)
            continue
        readings = _parse(token, spanish)
        if not any(_supported(v, p, allowed) for v, p in readings):
            missing.append(token)
    return {"checked": checked, "not_found": missing}


def check_planner(plan: dict, candidates: dict, context: dict | None, extra=()) -> dict:
    """The planner's argument and its list of limits, against the scoring and the county."""
    allowed = numbers_from(candidates, context, list(extra))
    text = " ".join([plan.get("choice_reason") or "", *(plan.get("scale_limitations") or [])])
    return check_text(text, allowed, tract_ids_from(candidates))


def check_auditor(verdict: dict, numbers: dict, extra=()) -> dict:
    """The auditor's finding and caveats, against the measurements it was handed."""
    allowed = numbers_from(numbers, list(extra))
    text = " ".join([verdict.get("finding") or "", *(verdict.get("caveats") or [])])
    return check_text(text, allowed, tract_ids_from(numbers))


def check_materials(materials: dict | None, brief: dict | None, extra=()) -> dict:
    """Every flyer, text message and "why here" answer, against the writer's brief.

    Per stop: figures must come from that stop's facts (or the writer's one lookup), a
    "1 in 5" must be the wording the brief gave, both languages must carry the same
    fractions, each flyer must keep the placeholders for place, time and cost, and "why
    here" must not rest on a gap the brief marked too close to call.
    """
    total, problems = 0, {}
    by_id = {s["geo_id"]: s for s in (brief or {}).get("stops", [])}
    placeholders = (brief or {}).get("fill_in_exactly") or []
    for m in (materials or {}).get("stops", []):
        stop = by_id.get(m.get("geo_id"))
        if stop is None:
            problems[m.get("geo_id") or "?"] = ["written for a stop that is not in the plan"]
            continue
        facts = stop.get("facts", []) + stop.get("next_neighborhood", [])
        ratios = {(f["plain"]["n"], f["plain"]["m"]) for f in facts if f.get("plain")}
        allowed = numbers_from(stop, (brief or {}).get("what_the_van_offers"), list(extra))
        found = []
        for field, text in m.items():
            if field == "geo_id" or not isinstance(text, str):
                continue
            r = check_text(text, allowed, None, ratios, spanish=field.endswith("spanish"))
            total += r["checked"]
            found += [f"{field}: {x} is not in the brief" for x in r["not_found"]]
        for lang in ("english", "spanish"):
            lost = [p for p in placeholders if p not in (m.get(lang) or "")]
            if lost:
                found.append(f"{lang}: placeholder dropped ({', '.join(lost)})")
        for a, b in (
            ("english", "spanish"),
            ("sms_english", "sms_spanish"),
            ("why_here_english", "why_here_spanish"),
        ):
            pair = [sorted(_RATIO.findall(m.get(k) or "")) for k in (a, b)]
            if pair[0] != pair[1]:
                found.append(f"{a} and {b} give different fractions")
        said = {(int(n), int(d)) for n, d in _RATIO.findall(m.get("why_here_english") or "")}
        for f in stop.get("next_neighborhood", []):
            if not f.get("too_close_to_call"):
                continue
            there, here = f["plain"], f["at_the_stop"]
            pair = {(there["n"], there["m"]), (here["n"], here["m"])}
            if len(pair) == 2 and pair <= said:
                found.append(
                    f"why_here: compares {f['what']} ({here['english']} against "
                    f"{there['english']}), a gap too small to call between two estimates"
                )
        if found:
            problems[m["geo_id"]] = found
    return {"checked": total, "problems": problems}


def note(check: dict | None, what: str) -> str:
    """One line for the chat when an agent's own words carry a figure no tool returned."""
    if not check or not check.get("not_found"):
        return ""
    figures = ", ".join(dict.fromkeys(check["not_found"]))
    return (
        f"\n\n*Number check: {len(check['not_found'])} figure(s) in {what} ({figures}) "
        f"are not in the tool output it was given. Do not rely on them.*"
    )


def summary(checks: dict) -> str:
    """The line for part 2 of the plan: how many written figures trace to tool output."""
    parts, total, bad = [], 0, 0
    for who in ("planner", "auditor", "writer"):
        c = checks.get(who)
        if not c:
            continue
        missing = c.get("not_found")
        if missing is None:  # the writer: only "is not in the brief" lines are figures
            missing = [x for v in (c.get("problems") or {}).values() for x in v]
            bad += sum("is not in the brief" in x for x in missing)
        else:
            bad += len(missing)
        total += c["checked"]
        if missing:
            parts.append(f"{who}: {'; '.join(dict.fromkeys(missing))}")
    if not total:
        return (
            "**Number check.** The agents wrote no figures in their own words in this run. "
            "Every number in this plan was written by code from a query result."
        )
    head = (
        f"**Number check.** The planner's argument, the auditor's findings and the flyers "
        f"contain {total} figure(s) in the agents' own words. Code compared each with the "
        f"tool output that agent was given: {total - bad} were found"
    )
    if not bad:
        return head + ". It checks that a figure exists in the data, not that it is used well."
    return head + f", {bad} were not ({' | '.join(parts)}). Treat those as unverified."
