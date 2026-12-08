"""Example custom function tool. Replace the weights with the team's definition of need."""

from pydantic import BaseModel, Field, ValidationError


class TractMeasures(BaseModel):
    uninsured_share: float = Field(ge=0, le=1)
    no_vehicle_share: float = Field(ge=0, le=1)
    safety_net_distance_km: float = Field(ge=0)


class NeedScore(BaseModel):
    score: float
    drivers: list[str]


NEED_WEIGHTS = {"uninsured_share": 0.5, "no_vehicle_share": 0.3, "distance": 0.2}
DISTANCE_CAP_KM = 10.0


def score_tract_need(
    uninsured_share: float, no_vehicle_share: float, safety_net_distance_km: float
) -> dict:
    """Scores how much one census tract needs the mobile clinic, from 0 to 1.

    Args:
        uninsured_share: Share of residents with no health insurance, from 0 to 1.
        no_vehicle_share: Share of households with no vehicle, from 0 to 1.
        safety_net_distance_km: Distance to the nearest safety-net site, in kilometers.

    Returns:
        A dict with `score` and the `drivers` that contributed most, or a dict
        with `error` if an input is out of range. Shares are fractions: pass 0.31,
        not 31.
    """
    try:
        measures = TractMeasures(
            uninsured_share=uninsured_share,
            no_vehicle_share=no_vehicle_share,
            safety_net_distance_km=safety_net_distance_km,
        )
    except ValidationError as e:
        return {"error": f"Invalid input: {e.errors(include_url=False)}"}
    parts = {
        "uninsured_share": NEED_WEIGHTS["uninsured_share"] * measures.uninsured_share,
        "no_vehicle_share": NEED_WEIGHTS["no_vehicle_share"] * measures.no_vehicle_share,
        "distance": NEED_WEIGHTS["distance"]
        * min(measures.safety_net_distance_km, DISTANCE_CAP_KM)
        / DISTANCE_CAP_KM,
    }
    drivers = sorted(parts, key=parts.get, reverse=True)[:2]
    return NeedScore(score=round(sum(parts.values()), 3), drivers=drivers).model_dump()
