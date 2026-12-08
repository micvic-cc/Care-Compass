AGENTS_DIR := .
APP := clinic_plan
EVAL_SET := $(APP)/evals/smoke.evalset.json
EVAL_CONFIG := $(APP)/evals/test_config.json
SERVICE := clinic-agent
REGION := us-east1

-include .env
export

.PHONY: install toolbox web web-cloud api eval test test-all lint deploy check-project

install:
	uv sync

# Google's MCP Toolbox binary, about 300 MB. The agents run without it, minus MCP lookups.
toolbox:
	cd ../.. && bash scripts/get_toolbox.sh

web:
	uv run adk web $(AGENTS_DIR)

web-cloud:
	uv run adk web --otel_to_cloud $(AGENTS_DIR)

api:
	uv run adk api_server --otel_to_cloud $(AGENTS_DIR)

eval:
	uv run adk eval $(APP) $(EVAL_SET) --config_file_path $(EVAL_CONFIG) --print_detailed_results

test:
	uv run pytest

test-all:
	uv run pytest -m ""

lint:
	uv run ruff check . && uv run ruff format --check .

check-project:
	@test -n "$(GOOGLE_CLOUD_PROJECT)" || (echo "Set GOOGLE_CLOUD_PROJECT in .env" && exit 1)

deploy: check-project
	uv export --no-dev --no-hashes --no-emit-project --format requirements-txt > $(APP)/requirements.txt
	uv run adk deploy cloud_run --project $(GOOGLE_CLOUD_PROJECT) --region $(REGION) \
		--service_name $(SERVICE) --otel_to_cloud $(APP) \
		-- --set-env-vars=GOOGLE_CLOUD_LOCATION=global,ADK_CAPTURE_MESSAGE_CONTENT_IN_SPANS=false; \
		status=$$?; rm -f $(APP)/requirements.txt; exit $$status
