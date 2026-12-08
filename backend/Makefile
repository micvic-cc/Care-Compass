SERVICE := clinic-plan-api
REGION := us-east1
IMAGE := clinic-plan-api:local

-include .env
export

.PHONY: install toolbox deploy-queries web api eval test test-all lint docker deploy check-project

install:
	uv sync

# Google's MCP Toolbox binary, about 300 MB. The agents run without it, minus MCP lookups.
toolbox:
	cd .. && bash scripts/get_toolbox.sh

deploy-queries: check-project
	cd .. && bash scripts/deploy_toolbox.sh $(GOOGLE_CLOUD_PROJECT) $(REGION)

web:
	uv run adk web agents

api:
	uv run uvicorn api.main:app --host 127.0.0.1 --port 8000 --reload --reload-dir api --reload-dir agents

EVALSETS ?= fulton limits bronx

eval:
	@for set in $(EVALSETS); do \
		uv run adk eval agents tests/eval/$$set.evalset.json \
			--config_file_path tests/eval/test_config.json --print_detailed_results || exit 1; \
	done

test:
	uv run pytest

test-all:
	uv run pytest -m ""

lint:
	uv run ruff check . && uv run ruff format --check .

docker:
	docker build -t $(IMAGE) .

check-project:
	@test -n "$(GOOGLE_CLOUD_PROJECT)" || (echo "Set GOOGLE_CLOUD_PROJECT in .env" && exit 1)

deploy: check-project
	gcloud run deploy $(SERVICE) --source . --project $(GOOGLE_CLOUD_PROJECT) --region $(REGION) \
		--no-allow-unauthenticated \
		--set-env-vars=GOOGLE_GENAI_USE_ENTERPRISE=TRUE,GOOGLE_CLOUD_PROJECT=$(GOOGLE_CLOUD_PROJECT),GOOGLE_CLOUD_LOCATION=global,BIGQUERY_DATASET=$(BIGQUERY_DATASET),OTEL_TO_CLOUD=true,ADK_CAPTURE_MESSAGE_CONTENT_IN_SPANS=false
