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


SCHEMA_REGISTRY: dict[str, type[BaseModel]] = {
    "Plan": Plan,
    "Audit": Audit,
}
