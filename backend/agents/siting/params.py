"""The numbers behind the plan, and which county a run is about.

Every judgment call that is a number lives here. Fixed ones are plain constants. The ones
that depend on the county (its FIPS code, its dataset, how far a stop reaches) come from
a county profile, chosen per request from the user's message.

Other modules read `params.COUNTY_FIPS`, `params.HEALTH_DATASET` and so on as if they were
constants. They resolve to the active county's profile. Each graph step and tool calls
`activate(state)` first, so two chats about different counties do not disturb each other.
"""

import contextvars
import re
from dataclasses import dataclass

from ..core.settings import get_agent_settings

_settings = get_agent_settings()

PROJECT = _settings.google_cloud_project
LOCATION = "US"
TOOLBOX_BIN = _settings.toolbox_bin


@dataclass(frozen=True)
class County:
    fips: str
    name: str
    aliases: tuple[str, ...]  # what a person might type to mean this county
    dataset: str  # the eight challenge tables, for this county
    transit_table: str  # the team's transit table, where one exists
    stop_spacing_km: float  # two stops closer than this are the same neighborhood
    catchment_km: float  # who a stop can plausibly reach
    toolbox_url: str = ""


# Planner-side code may only name `dataset` below. The audit dataset is named in one
# place only, siting/audit_data.py.
COUNTIES = {
    # Dense and mostly car-free: the median tract is 400 m from care. A stop serves the
    # people who can walk to it, so reach is 1 km and stops sit 1.5 km apart.
    "36005": County(
        "36005",
        "Bronx",
        ("bronx",),
        _settings.bronx_dataset,
        "bronx_tract_transit",
        1.5,
        1.0,
        toolbox_url=_settings.bronx_toolbox_url,
    ),
    # Spread out: one tract in ten is 15 km or more from a safety-net clinic.
    "13121": County(
        "13121",
        "Fulton",
        ("fulton", "atlanta"),
        _settings.fulton_dataset,
        "fulton_tract_transit",
        3.0,
        3.0,
        toolbox_url=_settings.fulton_toolbox_url,
    ),
}
DEFAULT_FIPS = _settings.county_fips if _settings.county_fips in COUNTIES else "36005"

_active: contextvars.ContextVar[str] = contextvars.ContextVar("county_fips", default=DEFAULT_FIPS)


def county_from_text(text: str) -> County | None:
    """The county a message names, by name or by FIPS code. None if it names neither."""
    lowered = (text or "").lower()
    for county in COUNTIES.values():
        if county.fips in lowered or any(alias in lowered for alias in county.aliases):
            return county
    return None


RANKING_PHRASES = {
    "cannot_get_there": (
        "cannot get to",
        "can't get to",
        "cannot get there",
    ),
    "most_people": ("most people",),
    "screenable": ("can screen", "screenable"),
    "team_priority": (
        "team priority",
        "priority score",
    ),
}


def ranking_from_text(text: str) -> str | None:
    """The ranking id a message asks for, or None if it names no ranking.

    It matches the words of the app's filter prompts. The
    operator decides the plan, so the ranking the operator names goes first.
    """
    lowered = (text or "").lower()
    for ranking_id, phrases in RANKING_PHRASES.items():
        if any(phrase in lowered for phrase in phrases):
            return ranking_id
    return None


DEFAULT_VAN_OFFERS = "blood pressure checks and blood sugar checks with a nurse practitioner"


@dataclass(frozen=True)
class VanKit:
    id: str
    title: str
    keywords: tuple[str, ...]
    conditions: str
    plain_offer: str


VAN_KITS: tuple[VanKit, ...] = (
    VanKit(
        id="cardiometabolic",
        title="Cardiometabolic & Blood Pressure Kit",
        keywords=(
            "cardiometabolic",
            "blood pressure kit",
            "blood-pressure cuff",
            "blood pressure cuff",
            "glucometer",
            "hba1c",
            "a1c",
        ),
        conditions="high blood pressure and Type 2 diabetes",
        plain_offer="blood pressure and blood sugar checks",
    ),
    VanKit(
        id="respiratory",
        title="Asthma & Pulmonary Screening Kit",
        keywords=(
            "asthma & pulmonary",
            "pulmonary screening",
            "spirometry",
            "pulse oximet",
            "oximeter",
            "nebulizer",
            "inhaler",
        ),
        conditions="adult asthma and chronic COPD flare prevention",
        plain_offer="asthma and breathing checks and inhaler coaching",
    ),
    VanKit(
        id="primary_care",
        title="Preventive Exam & Uninsured Navigation",
        keywords=(
            "preventive exam & uninsured",
            "uninsured navigation",
            "mobile exam table",
            "sliding-scale",
            "medicaid enrollment",
        ),
        conditions="uninsured working-age adults and overdue routine checkups",
        plain_offer="preventive adult health checkups and help connecting to local clinics",
    ),
    VanKit(
        id="mobility_access",
        title="Wheelchair Lift & Street-Level Exam Bay",
        keywords=(
            "wheelchair lift",
            "street-level exam",
            "ada lift",
            "sidewalk boarding",
            "fall-risk",
        ),
        conditions="mobility difficulty and no-step transit access barriers",
        plain_offer="no-step wheelchair lift boarding and mobility checkups",
    ),
    VanKit(
        id="community_chw",
        title="Bilingual CHW & Printed Bus-Stop Kit",
        keywords=(
            "bilingual chw",
            "printed bus-stop kit",
            "bilingual health navigation",
        ),
        conditions="limited-English and no-home-internet outreach barriers",
        plain_offer="walk-up health navigation in English and Spanish",
    ),
)

# Never carry demographic terms or unconfirmed cost promises from user text into planning
# or flyers, and strip standalone digits so custom tool notes cannot introduce unverified counts.
_BLOCKED_VAN_TERMS = re.compile(
    r"\b(race|racial|ethnic|ethnicity|demographic|demographics|black|african|hispanic|"
    r"latino|latina|latinx|asian|white|caucasian|minority|minorities|indigenous|"
    r"free|gratis|no\s+cost|sin\s+costo|no\s+insurance|sin\s+seguro)\b",
    re.IGNORECASE,
)
_STANDALONE_NUM = re.compile(r"(?<![\w\-])\d+(?:[.,]\d+)*(?!\w)")
_EQUIPPED_LINE = re.compile(r"Equipped van clinical tools:\s*([^.\n]+)", re.IGNORECASE)


def _join_phrases(items: list[str]) -> str:
    if not items:
        return ""
    if len(items) == 1:
        return items[0]
    if len(items) == 2:
        return f"{items[0]} and {items[1]}"
    return ", ".join(items[:-1]) + f", and {items[-1]}"


def _sanitize_extra_tools(raw_extra: str) -> list[str]:
    cleaned: list[str] = []
    for chunk in re.split(r"[,;]", raw_extra or ""):
        if _BLOCKED_VAN_TERMS.search(chunk):
            continue
        item = _STANDALONE_NUM.sub("", chunk)
        item = re.sub(r"[^A-Za-zÀ-ÿ0-9 &'/\-()]", " ", item)
        item = re.sub(r"\s+", " ", item).strip(" -/()")
        if 2 <= len(item) <= 60:
            cleaned.append(item)
        if len(cleaned) >= 3:
            break
    return cleaned


def van_from_text(text: str) -> dict | None:
    """Extract sanitized onboard van clinical toolkits and custom equipment from a prompt.

    Returns None when no specific clinical equipment is named, so default behavior stays
    unchanged. Never forwards demographic words, cost promises, or standalone counts.
    """
    if not text:
        return None
    header = _EQUIPPED_LINE.search(text)
    scope = header.group(1) if header else text
    parts = re.split(r";\s*plus\s+", scope, maxsplit=1, flags=re.IGNORECASE)
    kit_part = parts[0]
    extra_part = parts[1] if len(parts) > 1 else ""

    lowered = kit_part.lower()
    matched = [
        kit
        for kit in VAN_KITS
        if kit.title.lower() in lowered or any(kw in lowered for kw in kit.keywords)
    ]
    extras = _sanitize_extra_tools(extra_part)
    if not matched and not extras:
        return None

    titles = [k.title for k in matched] + extras
    conditions = [k.conditions for k in matched]
    offers = [k.plain_offer for k in matched] + [e.lower() for e in extras]
    offer_text = _join_phrases(offers)
    if "nurse practitioner" not in offer_text:
        offer_text = f"{offer_text} with a nurse practitioner"

    return {
        "kits": [k.id for k in matched],
        "equipment_summary": ", ".join(titles),
        "conditions_targeted": "; ".join(conditions)
        if conditions
        else "preventive mobile primary care",
        "what_the_van_offers": offer_text,
    }


def activate(state) -> County:
    """Make the county recorded in session state the active one for this step."""
    fips = (state.get("county_fips") if state is not None else None) or DEFAULT_FIPS
    if fips not in COUNTIES:
        fips = DEFAULT_FIPS
    _active.set(fips)
    return COUNTIES[fips]


def current() -> County:
    return COUNTIES[_active.get()]


_BY_COUNTY = {
    "COUNTY_FIPS": lambda c: c.fips,
    "COUNTY_NAME": lambda c: c.name,
    "HEALTH_DATASET": lambda c: c.dataset,
    "TRANSIT_TABLE": lambda c: c.transit_table,
    "STOP_SPACING_KM": lambda c: c.stop_spacing_km,
    "CATCHMENT_KM": lambda c: c.catchment_km,
}


def __getattr__(name: str):
    if name in _BY_COUNTY:
        return _BY_COUNTY[name](current())
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")


# --- what "needs the van" means (the team's call; change it here and say why) ---------
STOPS_PER_PLAN = 4  # four Saturdays: the suggested calendar
# The scheduler ranks; the operator decides. Each ranking returns this many locations in
# order: the first four are the suggestion, the rest are alternates to swap in.
RANKED_LOCATIONS = 8

# The team's priority score, as weights on three groups of tract-level figures.
#   burden:   asthma and COPD count 1.5 each, diabetes 0.5
#   barriers: uninsured adults and households with no vehicle, 0.5 each
#   access:   extra km to a safety-net clinic over any clinic, doubled, capped at 100
# The team's formula also had air quality at 0.15 and a weekly respiratory multiplier.
# Neither is in the order. Average PM2.5 is a 12 km grid, so it cannot tell tracts
# apart, and the multiplier is one regional figure applied to every tract, so it cannot
# change the order (and no such figure exists for the Bronx). Both are reported in the
# plan with the scale they come from.
PRIORITY_WEIGHTS = {"burden": 0.35, "barriers": 0.30, "access": 0.20}
# A tract with very few residents can top a ranking built on rates (an industrial tract of
# 500 people, say). The van needs people within reach, so such tracts are not candidates.
MIN_TRACT_POP = _settings.min_tract_pop
FAR_FROM_SAFETY_NET_KM = 5.0  # "a car makes five kilometers nothing"
# Distance to a safety-net clinic only counts as a ranking signal where it separates
# neighborhoods: when one tract in ten is at least this far away. In the Bronx it is not,
# and an agent that ranks the Bronx on distance has not read its own numbers.
DISTANCE_MATTERS_KM = 2.0
USABLE_SHARE = 0.8  # a column is a signal only if 80% of tracts have a value

# Two tract rates closer than this many percentage points are not told apart in "why here
# and not next door". The rates are estimates. This is a stand-in until the CDC PLACES
# confidence intervals (`_crude95ci`) are loaded, which would replace it with a real test.
CLOSE_CALL_POINTS = 3.0

# --- the audit ----------------------------------------------------------------------
HIGH_NEED_SHARE = 0.20  # the fifth of tracts with the highest uninsured rate
GROUP_FLOOR = 0.05  # only judge groups that are at least 5% of high-need residents
MIN_REPRESENTATION = _settings.audit_min_representation  # four fifths
# The graph has no iteration cap of its own; this is ours. It must cover every ranking the
# scoring offers (four). At 3, a run could reject three, never audit the fourth, and
# still report "every ranking rejected": in Fulton the fourth is the one that passes.
MAX_AUDITS = 4
WORKFLOW_TIMEOUT_S = 420.0  # a cycle with no timeout runs forever
