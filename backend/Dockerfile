FROM python:3.13-slim

COPY --from=ghcr.io/astral-sh/uv:0.11.8 /uv /bin/uv

WORKDIR /code
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PROJECT_ENVIRONMENT=/code/.venv

COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

COPY api ./api
COPY agents ./agents

# Google's MCP Toolbox binary for Linux. The agents start it over stdio as their MCP
# server (agents/toolbox/tools.yaml). It is not committed (300 MB, per platform), so the
# image fetches the same version scripts/get_toolbox.sh does.
ADD https://storage.googleapis.com/mcp-toolbox-for-databases/v1.19.0/linux/amd64/toolbox /code/agents/bin/toolbox
RUN chmod 755 /code/agents/bin/toolbox

RUN useradd --create-home --uid 1000 appuser && chown -R appuser /code
USER appuser

ENV PORT=8080 PATH="/code/.venv/bin:$PATH"
EXPOSE 8080
CMD ["sh", "-c", "uvicorn api.main:app --host 0.0.0.0 --port $PORT"]
