"""Fast checks with no network. They catch config typos before a demo."""

import pytest
from pydantic import ValidationError

from agents.core.loader import AgentCatalog, AgentSpec

ORCHESTRATED_AGENTS = {"planner", "auditor", "explainer"}


def test_every_agent_folder_is_found(catalog):
    assert set(catalog.agents) == ORCHESTRATED_AGENTS


def test_every_agent_builds(catalog, build_factory):
    factory = build_factory(catalog)

    built = [factory.build(name) for name in catalog.agents]

    assert [agent.name for agent in built] == list(catalog.agents)


def test_agent_without_model_uses_default(catalog, build_factory):
    agent = build_factory(catalog).build("planner")

    assert agent.model == "test-model"


def test_unknown_key_is_rejected(catalog):
    raw = catalog.model_dump(mode="json")
    raw["agents"]["planner"]["temprature"] = 0.2

    with pytest.raises(ValidationError):
        AgentCatalog.model_validate(raw)


def test_unknown_sub_agent_is_rejected(catalog):
    raw = catalog.model_dump(mode="json")
    raw["agents"]["planner"]["sub_agents"] = ["nobody"]

    with pytest.raises(ValidationError, match="unknown sub_agents"):
        AgentCatalog.model_validate(raw)


def test_sub_agent_cycle_is_rejected(catalog):
    raw = catalog.model_dump(mode="json")
    raw["agents"]["planner"]["sub_agents"] = ["auditor"]
    raw["agents"]["auditor"]["sub_agents"] = ["planner"]

    with pytest.raises(ValidationError, match="cycle"):
        AgentCatalog.model_validate(raw)


def test_missing_prompt_file_is_reported(catalog, build_factory):
    catalog.agents["ghost"] = AgentSpec(description="Has no folder.")

    with pytest.raises(ValueError, match="ghost/prompt.md does not exist"):
        build_factory(catalog)


def test_unknown_tool_is_reported(catalog, build_factory):
    catalog.agents["planner"].tools.append("bigqery")

    with pytest.raises(ValueError, match="unknown tool"):
        build_factory(catalog)


def test_unknown_skill_is_reported(catalog, build_factory):
    catalog.agents["planner"].skills.append("no-such-skill")

    with pytest.raises(ValueError, match="no SKILL.md"):
        build_factory(catalog)


def test_unknown_output_schema_is_reported(catalog, build_factory):
    catalog.agents["planner"].output_schema = "Plna"

    with pytest.raises(ValueError, match="unknown output_schema"):
        build_factory(catalog)
