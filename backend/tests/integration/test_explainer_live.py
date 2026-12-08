"""Live integration tests for the Explainer agent against Vertex AI."""

import json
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
    """Tests the Explainer with an outreach brief for 4 stops."""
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

    mock_brief = {
        "county": "Bronx County, New York",
        "what_the_van_offers": "blood pressure checks and blood sugar checks with a nurse practitioner",
        "fill_in_exactly": ["[place]", "[date and time]", "[cost and insurance: confirm]"],
        "communication": {
            "pct_limited_english": 24.5,
            "pct_no_internet": 18.2,
        },
        "stops": [
            {
                "geo_id": "36005038302",
                "saturday": 1,
                "neighborhood": "Soundview / Clason Point",
                "next_neighborhood_name": "Castle Hill",
                "facts": [
                    {"what": "adults without health insurance", "value": 18.4, "unit": "%"},
                    {"what": "households without a car", "value": 74.2, "unit": "%"},
                ],
                "next_neighborhood": [
                    {"what": "adults without health insurance", "value": 12.1, "unit": "%"},
                ],
            }
        ],
    }

    session = await session_service.create_session(
        app_name="agents",
        user_id="test-explainer",
        state={},
    )

    user_msg = Content(role="user", parts=[Part(text=json.dumps(mock_brief))])

    response_text = ""
    async for event in runner.run_async(
        user_id="test-explainer", session_id=session.id, new_message=user_msg
    ):
        if event.content and event.content.parts:
            for part in event.content.parts:
                if part.text:
                    response_text += part.text

    lower = response_text.lower()
    # 1. Warmth, Spanish, flyer content
    assert any(w in lower for w in ["español", "salud", "presión", "comunidad", "flyer", "spanish"])
    assert "soundview" in lower or "clason point" in lower
