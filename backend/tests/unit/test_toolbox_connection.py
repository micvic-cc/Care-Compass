"""Which Toolbox server each county connects to, and how identity tokens are reused."""

from dataclasses import replace

import pytest
from google.adk.tools.mcp_tool import StreamableHTTPConnectionParams
from google.adk.tools.mcp_tool.mcp_session_manager import StdioConnectionParams

from agents.siting import params as config
from agents.tools import toolbox_mcp
from agents.tools.identity_token import (
    FAILURE_BACKOFF_S,
    REFRESH_MARGIN_S,
    TOKEN_LIFETIME_S,
    IdentityTokenError,
    IdentityTokens,
)

FULTON_URL = "https://toolbox-fulton.example.run.app"
LOCAL_BINARY = "/usr/local/bin/toolbox"


def fulton(toolbox_url: str) -> config.County:
    return replace(config.COUNTIES["13121"], toolbox_url=toolbox_url)


class Clock:
    def __init__(self):
        self.now = 0.0

    def __call__(self) -> float:
        return self.now


class CountingMint:
    def __init__(self, failures: int = 0):
        self.calls = 0
        self.failures = failures

    def __call__(self, audience: str) -> str:
        self.calls += 1
        if self.calls <= self.failures:
            raise FileNotFoundError("gcloud")
        return f"t{self.calls}"


def test_county_with_a_service_url_connects_over_http():
    connection = toolbox_mcp.connection_for(fulton(FULTON_URL + "/"), LOCAL_BINARY)

    assert isinstance(connection, StreamableHTTPConnectionParams)
    assert connection.url == FULTON_URL + "/mcp"


def test_county_without_a_url_uses_the_local_binary():
    connection = toolbox_mcp.connection_for(fulton(""), LOCAL_BINARY)

    assert isinstance(connection, StdioConnectionParams)


def test_county_with_neither_cannot_connect():
    assert toolbox_mcp.connection_for(fulton(""), None) is None


def test_county_that_cannot_connect_gets_no_toolset():
    assert toolbox_mcp.county_toolsets(["county_snapshot"], [fulton("")], None) == []


def test_token_audience_is_the_service_url_without_a_slash():
    assert toolbox_mcp.service_base(FULTON_URL + "/") == FULTON_URL


async def test_token_is_reused_until_near_expiry():
    clock, mint = Clock(), CountingMint()
    tokens = IdentityTokens(mint=mint, clock=clock)

    first = await tokens.bearer_header(FULTON_URL)
    clock.now = TOKEN_LIFETIME_S - REFRESH_MARGIN_S - 1
    second = await tokens.bearer_header(FULTON_URL)

    assert first == second == {"Authorization": "Bearer t1"}


async def test_token_is_minted_again_near_expiry():
    clock, mint = Clock(), CountingMint()
    tokens = IdentityTokens(mint=mint, clock=clock)

    await tokens.bearer_header(FULTON_URL)
    clock.now = TOKEN_LIFETIME_S - REFRESH_MARGIN_S
    refreshed = await tokens.bearer_header(FULTON_URL)

    assert refreshed == {"Authorization": "Bearer t2"}


async def test_failed_mint_is_not_retried_during_backoff():
    clock, mint = Clock(), CountingMint(failures=1)
    tokens = IdentityTokens(mint=mint, clock=clock)

    for _ in range(2):
        with pytest.raises(IdentityTokenError):
            await tokens.bearer_header(FULTON_URL)

    assert mint.calls == 1


async def test_mint_is_retried_after_backoff():
    clock, mint = Clock(), CountingMint(failures=1)
    tokens = IdentityTokens(mint=mint, clock=clock)

    with pytest.raises(IdentityTokenError):
        await tokens.bearer_header(FULTON_URL)
    clock.now = FAILURE_BACKOFF_S
    header = await tokens.bearer_header(FULTON_URL)

    assert header == {"Authorization": "Bearer t2"}
