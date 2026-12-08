"""Unit tests for the Community Explainer agent configuration and prompt formatting."""

import json
import pytest
from agents.core.loader import AgentCatalog
from agents.core.settings import AGENTS_DIR, get_agent_settings


def test_explainer_agent_in_catalog(catalog):
    assert "explainer" in catalog.agents
    spec = catalog.agents["explainer"]
    assert spec.description == "Explains the plan to residents in plain English and Spanish."
    assert "resolution-check" in spec.skills
    assert spec.output_key == "explanation"


def test_explainer_builds_with_factory(catalog, build_factory):
    factory = build_factory(catalog)
    explainer = factory.build("explainer")
    assert explainer.name == "explainer"
    assert explainer.description == "Explains the plan to residents in plain English and Spanish."


def test_explainer_prompt_contains_required_sections():
    prompt_file = AGENTS_DIR / "explainer" / "prompt.md"
    assert prompt_file.exists()
    content = prompt_file.read_text()
    assert "{plan}" in content
    assert "{audit}" in content
    assert "COMMUNICATION GUIDELINES" in content
    assert "BILINGUAL PRESENTATION" in content
    assert "HANDLING NO DATA & AUDIT FINDINGS" in content
    assert "ANSWERING COMMUNITY QUESTIONS" in content
    assert "Spanish Version" in content
