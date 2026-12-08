"""Google identity tokens for calling the private Toolbox services on Cloud Run.

On Cloud Run (`K_SERVICE` is set) the service account mints a token for the exact
service URL from the metadata server. On a laptop that server does not exist, and
probing for it costs about 9 seconds, so the token comes from `gcloud` instead.
Cloud Run accepts it from any user who has roles/run.invoker.

ADK calls the header provider inside async code, so minting runs in a worker thread
and never blocks other agent steps. A token lives one hour and is reused until five
minutes before that. A failed mint is remembered for five minutes, so a missing
`gcloud` login fails fast instead of stalling every agent step.
"""

import asyncio
import os
import subprocess
import time
from collections.abc import Callable

import google.auth.transport.requests
from google.oauth2 import id_token

TOKEN_LIFETIME_S = 3600
REFRESH_MARGIN_S = 300
FAILURE_BACKOFF_S = 300


class IdentityTokenError(RuntimeError):
    """No identity token could be minted for a Toolbox service."""


def mint_token(audience: str) -> str:
    if os.environ.get("K_SERVICE"):
        return id_token.fetch_id_token(google.auth.transport.requests.Request(), audience)
    return subprocess.run(
        ["gcloud", "auth", "print-identity-token"],
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()


class IdentityTokens:
    """Caches one token per audience. `mint` and `clock` are injected for tests."""

    def __init__(
        self,
        mint: Callable[[str], str] = mint_token,
        clock: Callable[[], float] = time.monotonic,
    ):
        self._mint = mint
        self._clock = clock
        self._tokens: dict[str, tuple[str, float]] = {}
        self._failures: dict[str, tuple[Exception, float]] = {}
        self._locks: dict[str, asyncio.Lock] = {}

    async def bearer_header(self, audience: str) -> dict[str, str]:
        async with self._locks.setdefault(audience, asyncio.Lock()):
            return {"Authorization": f"Bearer {await self._token(audience)}"}

    async def _token(self, audience: str) -> str:
        now = self._clock()
        token, expires_at = self._tokens.get(audience, ("", 0.0))
        if now < expires_at - REFRESH_MARGIN_S:
            return token
        error, failed_at = self._failures.get(audience, (None, 0.0))
        if error is not None and now < failed_at + FAILURE_BACKOFF_S:
            raise IdentityTokenError(f"no identity token for {audience}") from error
        try:
            token = await asyncio.to_thread(self._mint, audience)
        except Exception as e:
            self._failures[audience] = (e, now)
            raise IdentityTokenError(f"no identity token for {audience}") from e
        self._failures.pop(audience, None)
        self._tokens[audience] = (token, now + TOKEN_LIFETIME_S)
        return token
