import os

os.environ.setdefault("GOOGLE_CLOUD_PROJECT", "offline-test-project")

import pytest  # noqa: E402

from agents.core.loader import AgentCatalog, AgentFactory, load_agent_catalog  # noqa: E402
from agents.core.settings import AGENTS_DIR, get_agent_settings  # noqa: E402
from agents.tools import build_tool_registry  # noqa: E402


def offline_tool_registry() -> dict:
    """Same tool names as production, with no network toolsets behind them."""
    names = build_tool_registry(get_agent_settings())
    return {name: (lambda: lambda: None) for name in names}


@pytest.fixture
def catalog() -> AgentCatalog:
    return load_agent_catalog(AGENTS_DIR)


@pytest.fixture
def build_factory():
    def build(catalog: AgentCatalog) -> AgentFactory:
        return AgentFactory(catalog, AGENTS_DIR, offline_tool_registry(), "test-model")

    return build
