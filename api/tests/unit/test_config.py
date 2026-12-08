"""Fast checks with no network. They catch config typos before a demo."""

from pathlib import Path

import pytest
from pydantic import ValidationError

from app.app_utils.loader import AgentsConfig


def test_every_configured_agent_builds(agents_config, build_factory):
    factory = build_factory(agents_config)

    built = [factory.build(name) for name in agents_config.agents]

    assert [agent.name for agent in built] == list(agents_config.agents)


def test_unknown_key_is_rejected(agents_config):
    raw = agents_config.model_dump(mode="json")
    raw["agents"]["planner"]["temprature"] = 0.2

    with pytest.raises(ValidationError):
        AgentsConfig.model_validate(raw)


def test_unknown_sub_agent_is_rejected(agents_config):
    raw = agents_config.model_dump(mode="json")
    raw["agents"]["planner"]["sub_agents"] = ["nobody"]

    with pytest.raises(ValidationError, match="unknown sub_agents"):
        AgentsConfig.model_validate(raw)


def test_sub_agent_cycle_is_rejected(agents_config):
    raw = agents_config.model_dump(mode="json")
    raw["agents"]["planner"]["sub_agents"] = ["auditor"]
    raw["agents"]["auditor"]["sub_agents"] = ["planner"]

    with pytest.raises(ValidationError, match="cycle"):
        AgentsConfig.model_validate(raw)


def test_missing_prompt_file_is_reported(agents_config, build_factory):
    agents_config.agents["planner"].prompt = Path("prompts/does-not-exist.md")

    with pytest.raises(ValueError, match="prompt file"):
        build_factory(agents_config)


def test_unknown_tool_is_reported(agents_config, build_factory):
    agents_config.agents["planner"].tools.append("bigqery")

    with pytest.raises(ValueError, match="unknown tool"):
        build_factory(agents_config)


def test_unknown_skill_is_reported(agents_config, build_factory):
    agents_config.agents["planner"].skills.append("no-such-skill")

    with pytest.raises(ValueError, match="no SKILL.md"):
        build_factory(agents_config)


def test_unknown_output_schema_is_reported(agents_config, build_factory):
    agents_config.agents["planner"].output_schema = "Plna"

    with pytest.raises(ValueError, match="unknown output_schema"):
        build_factory(agents_config)
