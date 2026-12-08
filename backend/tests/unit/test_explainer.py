"""Unit tests for the Community Explainer agent configuration and prompt formatting."""

import pytest
from agents.core.loader import AgentCatalog
from agents.core.settings import AGENTS_DIR, get_agent_settings


def test_explainer_agent_in_catalog(catalog):
    assert "explainer" in catalog.agents
    spec = catalog.agents["explainer"]
    assert "English and Spanish" in spec.description
    assert "toolbox_outreach" in spec.tools
    assert spec.output_schema == "OutreachMaterials"
    assert spec.output_key == "explainer_materials"


def test_explainer_builds_with_factory(catalog, build_factory):
    factory = build_factory(catalog)
    explainer = factory.build("explainer")
    assert explainer.name == "explainer"
    assert "English and Spanish" in explainer.description


def test_explainer_prompt_contains_required_sections():
    prompt_file = AGENTS_DIR / "explainer" / "prompt.md"
    assert prompt_file.exists()
    content = prompt_file.read_text()
    assert "flyer in English and a flyer in Spanish" in content
    assert "text message in English and in Spanish" in content
    assert "community health worker" in content
    assert "sixth-grade reading level" in content
    assert "Never mention race, ethnicity" in content
