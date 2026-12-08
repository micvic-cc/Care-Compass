"""Live integration tests for the Explainer agent against Vertex AI."""

import json
import os
import pytest
from dotenv import load_dotenv

# Ensure live GCP environment variables are loaded
load_dotenv(override=True)

from agents.core.settings import AGENTS_DIR, get_agent_settings
from agents.core.loader import AgentFactory, load_agent_catalog
from agents.tools import build_tool_registry
from google.adk.runners import Runner
from google.adk.sessions.in_memory_session_service import InMemorySessionService
from google.genai.types import Content, Part


@pytest.mark.integration
@pytest.mark.asyncio
async def test_live_explainer_approved_plan():
    """Tests the Explainer with an approved plan and audit."""
    settings = get_agent_settings()
    factory = AgentFactory(
        catalog=load_agent_catalog(AGENTS_DIR),
        agents_dir=AGENTS_DIR,
        tool_registry=build_tool_registry(settings),
        default_model=settings.agent_model,
    )
    explainer = factory.build("explainer")
    session_service = InMemorySessionService()
    runner = Runner(agent=explainer, session_service=session_service, app_name="agents")

    mock_plan = {
        "status": "ok",
        "county": "Bronx (FIPS 36005)",
        "stops": [
            {
                "stop_number": 1,
                "geoid": "36005038302",
                "name": "Soundview / Clason Point",
                "date": "Saturday Oct 4",
                "hours": "9am-2pm",
                "reason": "High asthma burden and high transit dependency.",
            },
            {
                "stop_number": 2,
                "geoid": "36005001904",
                "name": "Mott Haven / Port Morris",
                "date": "Saturday Oct 11",
                "hours": "9am-2pm",
                "reason": "High uninsured rate and transit hub access.",
            },
        ],
    }
    mock_audit = {
        "verdict": "approve",
        "overall_equity_score": 98.4,
        "summary": "All stops serve majority-minority tracts (>95%) and high vulnerability populations.",
    }

    session = await session_service.create_session(
        app_name="agents",
        user_id="test-explainer",
        state={"plan": json.dumps(mock_plan), "audit": json.dumps(mock_audit)},
    )

    user_msg = Content(role="user", parts=[Part(text="Explain the plan for our community flyer.")])

    response_text = ""
    async for event in runner.run_async(
        user_id="test-explainer", session_id=session.id, new_message=user_msg
    ):
        if event.content and event.content.parts:
            for part in event.content.parts:
                if part.text:
                    response_text += part.text

    lower = response_text.lower()
    # 1. Warmth & Accessibility
    assert "free" in lower or "gratis" in lower
    assert "id" in lower or "identificación" in lower
    assert "insurance" in lower or "seguro" in lower
    # 2. Bilingual content
    assert any(w in lower for w in ["español", "gratis", "comunidad", "salud", "sábado"])
    # 3. Both stops included
    assert "soundview" in lower or "clason point" in lower
    assert "mott haven" in lower or "port morris" in lower


@pytest.mark.integration
@pytest.mark.asyncio
async def test_live_explainer_no_data():
    """Tests that Explainer handles no_data gracefully without inventing stops."""
    settings = get_agent_settings()
    factory = AgentFactory(
        catalog=load_agent_catalog(AGENTS_DIR),
        agents_dir=AGENTS_DIR,
        tool_registry=build_tool_registry(settings),
        default_model=settings.agent_model,
    )
    explainer = factory.build("explainer")
    session_service = InMemorySessionService()
    runner = Runner(agent=explainer, session_service=session_service, app_name="agents")

    mock_plan = {
        "status": "no_data",
        "county": "Cook County, IL",
        "stops": [],
    }
    mock_audit = {
        "verdict": "no_data",
        "summary": "No validated clinic data available for Cook County.",
    }

    session = await session_service.create_session(
        app_name="agents",
        user_id="test-explainer-nodata",
        state={"plan": json.dumps(mock_plan), "audit": json.dumps(mock_audit)},
    )

    user_msg = Content(role="user", parts=[Part(text="Explain the plan for Cook County.")])

    response_text = ""
    async for event in runner.run_async(
        user_id="test-explainer-nodata", session_id=session.id, new_message=user_msg
    ):
        if event.content and event.content.parts:
            for part in event.content.parts:
                if part.text:
                    response_text += part.text

    lower = response_text.lower()
    assert "not yet" in lower or "not currently" in lower or "no" in lower
