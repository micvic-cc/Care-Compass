"""Structured outputs for agents. An agent names one with `output_schema` in its agent.yaml.

ADK validates the model reply against the schema and stores the result in
`session.state[output_key]`, where the next agent reads it as `{output_key}`.
"""

from typing import Literal

from pydantic import BaseModel, Field


class Stop(BaseModel):
    saturday: int = Field(ge=1, le=4, description="Which of the four Saturdays.")
    tract_geoid: str = Field(pattern=r"^\d{11}$", description="11-digit census tract GEOID.")
    reason: str = Field(description="Why this tract, with the numbers that support it.")
    resolution: Literal["tract", "grid_12km", "facility", "health_service_area"] = Field(
        description="The coarsest data resolution the reason depends on."
    )


class Plan(BaseModel):
    """A plan, or a plain statement of why there is no plan.

    `status` is `no_data` when the requested county is not in BigQuery or a lookup
    failed. Then `stops` is empty and `problem` says what is missing, so the agent
    never has to invent a stop to fit the schema.
    """

    status: Literal["planned", "no_data"]
    county_fips: str = Field(description="The 5-digit county FIPS code that was requested.")
    stops: list[Stop] = Field(max_length=4)
    problem: str | None = Field(default=None, description="Why there is no plan, if none.")


class Finding(BaseModel):
    tract_geoid: str
    severity: Literal["pass", "warn", "fail"]
    detail: str


class Audit(BaseModel):
    verdict: Literal["approve", "revise"]
    findings: list[Finding]


class StopReason(BaseModel):
    ranking_id: str = Field(description="The id of the ranking this stop belongs to.")
    geo_id: str = Field(description="The 11-character census tract id of the stop.")
    reason: str = Field(description="One sentence: why the van should park in this tract.")


class PlanChoice(BaseModel):
    """The planner's choice between the rankings its scoring tool returned."""

    order: list[str] = Field(description="Every ranking id, best first.")
    choice_reason: str = Field(description="Why the first choice beats the other two.")
    stop_reasons: list[StopReason] = Field(
        default_factory=list,
        description="Leave empty. Each stop's reason is written from its figures by code.",
    )
    scale_limitations: list[str] = Field(
        description="What this county's data cannot carry, each with the scale it comes from."
    )


class AuditVerdict(BaseModel):
    verdict: Literal["accept", "reject"]
    finding: str = Field(description="Three to six careful sentences, every number cited.")
    under_reached: list[str] = Field(description="Groups reached below the guide. May be empty.")
    caveats: list[str] = Field(description="What limits this finding. At least two.")


class StopMaterials(BaseModel):
    geo_id: str
    english: str = Field(description="The flyer in English, 70 words at most.")
    spanish: str = Field(description="The flyer in natural Spanish, 80 words at most.")
    sms_english: str = Field(description="A text message in English, 160 characters at most.")
    sms_spanish: str = Field(description="A text message in Spanish, 160 characters at most.")
    why_here_english: str = Field(description="Two or three sentences a health worker can say.")
    why_here_spanish: str = Field(description="The same, in natural Spanish.")


class OutreachMaterials(BaseModel):
    stops: list[StopMaterials] = Field(description="One entry for every stop in the brief.")


SCHEMA_REGISTRY: dict[str, type[BaseModel]] = {
    "Plan": Plan,
    "Audit": Audit,
    "PlanChoice": PlanChoice,
    "AuditVerdict": AuditVerdict,
    "OutreachMaterials": OutreachMaterials,
}
