# ── United States of LLMs ─────────────────────────────────────────────────────
# One entrypoint for every routine task. Run `make` or `make help` for the list.
#
# Targets stay short; anything longer than a few lines lives in scripts/.

.DEFAULT_GOAL := help
SHELL := /bin/bash

COMPOSE      := docker compose
COMPOSE_PROD := docker compose -f docker-compose.yml -f docker-compose.prod.yml
# UID/GID are shell variables, not environment ones, so compose cannot see
# them unless they are passed in. Without them the pipeline containers write
# data/ as root into the host working tree.
COMPOSE_PIPE := UID=$(shell id -u) GID=$(shell id -g) docker compose -f pipeline/docker-compose.yml

.PHONY: help
help: ## Show this help
	@echo ""
	@echo "  United States of LLMs — development commands"
	@echo ""
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) \
		| sort \
		| awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-18s\033[0m %s\n", $$1, $$2}'
	@echo ""

# ── Setup ─────────────────────────────────────────────────────────────────────

.PHONY: setup
setup: ## First-time setup: env file, Python deps, git hooks
	@bash scripts/setup.sh

.PHONY: env
env: ## Create .env from .env.example if it does not exist
	@test -f .env || (cp .env.example .env && echo "Created .env — fill in your API keys.")

.PHONY: doctor
doctor: ## Check what is set up, what is missing, and what to run next
	@bash scripts/doctor.sh

.PHONY: sync
sync: ## Install/update Python dependencies (uv)
	uv sync --all-extras

.PHONY: hooks
hooks: ## Install the pre-commit and commit-msg git hooks
	uv run pre-commit install --install-hooks
	uv run pre-commit install --hook-type commit-msg

# ── Docker: development ───────────────────────────────────────────────────────

.PHONY: build-base
build-base: ## Build the shared council-base image (run before build/up)
	@bash scripts/build-base.sh

.PHONY: build
build: build-base ## Build all service images
	$(COMPOSE) build

.PHONY: up
up: build-base ## Start the dev stack (hot reload, ports exposed)
	$(COMPOSE) up -d
	@echo ""
	@echo "  Frontend  http://localhost:3000"
	@echo "  API       http://localhost:8000/docs"
	@echo "  Qdrant    http://localhost:6333/dashboard"
	@echo ""

.PHONY: up-ollama
up-ollama: build-base ## Start the dev stack with a containerised Ollama
	$(COMPOSE) --profile ollama up -d

.PHONY: down
down: ## Stop the stack
	$(COMPOSE) down

.PHONY: restart
restart: down up ## Restart the stack

.PHONY: logs
logs: ## Tail all logs (make logs S=api for one service)
	$(COMPOSE) logs -f $(S)

.PHONY: ps
ps: ## Show running containers
	$(COMPOSE) ps

.PHONY: shell
shell: ## Open a shell in the api container
	$(COMPOSE) exec api /bin/bash

# ── Docker: production ────────────────────────────────────────────────────────

.PHONY: prod-build
prod-build: build-base ## Build production images
	$(COMPOSE_PROD) build

.PHONY: prod-up
prod-up: build-base ## Start the production stack
	$(COMPOSE_PROD) up -d

.PHONY: prod-down
prod-down: ## Stop the production stack
	$(COMPOSE_PROD) down

.PHONY: prod-logs
prod-logs: ## Tail production logs
	$(COMPOSE_PROD) logs -f $(S)

# ── Corpus pipeline ───────────────────────────────────────────────────────────

# These build first on purpose. `docker compose run` happily reuses a stale
# image, and council-core lives in the base image, so a pipeline run against
# an old build fails in ways that point at the data rather than the image.

# Docker creates a missing bind-mount target as root before the container
# starts, and the container then runs unprivileged and cannot write into it.
# Making the directories here, as the invoking user, avoids both halves.
.PHONY: data-dirs
data-dirs:
	@mkdir -p data/cache/raw data/index data/runs data/scratch

.PHONY: fetch
fetch: build-base data-dirs ## Download the curated corpus (reads corpus/manifests/)
	$(COMPOSE_PIPE) build fetcher
	$(COMPOSE_PIPE) run --rm fetcher

.PHONY: index
index: build-base data-dirs ## Chunk, embed, and index the corpus (runtime stack must be up)
	$(COMPOSE_PIPE) build indexer
	$(COMPOSE_PIPE) run --rm indexer

.PHONY: index-local
index-local: ## Index on the host under a memory cap (no Docker; see MEM_CAP)
	@bash scripts/index-safely.sh

.PHONY: corpus
corpus: fetch index ## Fetch and index in one go

# Sharing a built index (ADR 0014): one machine embeds, the others import.
# These run on the host against the dev stack's Qdrant on localhost:6333.
.PHONY: export-index
export-index: ## Package this machine's index into data/bundles/ (stack must be up)
	uv run python -I -m indexer.bundle export

.PHONY: import-index
import-index: data-dirs ## Load an index bundle, e.g. make import-index FILE=ihl-index-<hash>.tar
	@test -n "$(FILE)" || { echo "usage: make import-index FILE=path/to/ihl-index-<hash>.tar" >&2; exit 1; }
	uv run python -I -m indexer.bundle import "$(FILE)"

.PHONY: index-status
index-status: ## Show this machine's index fingerprint and check it adds up
	@uv run python -I -m indexer.bundle status

.PHONY: reindex
reindex: ## Wipe the Qdrant collection and rebuild the index
	@bash scripts/reset-index.sh
	$(MAKE) index

# ── Quality ───────────────────────────────────────────────────────────────────

.PHONY: lint
lint: ## Lint Python (ruff) and type-check the frontend
	uv run ruff check .
	uv run ruff format --check .
	@cd runtime/frontend && npx tsc --noEmit

.PHONY: fmt
fmt: ## Auto-fix lint issues and format
	uv run ruff check --fix .
	uv run ruff format .

.PHONY: test
test: ## Run the unit test suite (fast, no network, no model calls)
	uv run pytest
	@cd runtime/frontend && npm run test --silent

.PHONY: test-py
test-py: ## Python tests only
	uv run pytest

.PHONY: test-fe
test-fe: ## Frontend tests only (vitest)
	@cd runtime/frontend && npm run test --silent

.PHONY: replay
replay: ## Frontend alone, replaying the fixture — no API, no models, no Docker
	@cd runtime/frontend && [ -d node_modules ] || npm install
	@echo "Open http://localhost:3000/?replay=1 and press 'Play the recorded debate'."
	@cd runtime/frontend && npm run dev

.PHONY: test-cov
test-cov: ## Run tests with a coverage report
	uv run pytest --cov=council_core --cov=app --cov-report=term-missing

.PHONY: check
check: lint test ## Everything CI runs, locally

# ── Figures ───────────────────────────────────────────────────────────────────

.PHONY: figures
figures: ## Regenerate the design figures (SVG, stdlib only)
	@cd docs/diagrams && for f in fig*.py; do uv run python3 "$$f"; done

# ── Evaluation ────────────────────────────────────────────────────────────────

.PHONY: eval
eval: ## Run the full ablation harness (SLOW — consumes API quota)
	uv run python -m harness.run --all-arms $(ARGS)

.PHONY: eval-arm
eval-arm: ## Run one arm, e.g. make eval-arm ARM=full_council
	uv run python -m harness.run --arm $(ARM) $(ARGS)

.PHONY: eval-settings
eval-settings: ## Show this machine's evaluation settings and check them against the frozen ones
	uv run python -m harness.settings

.PHONY: eval-freeze
eval-freeze: ## Record this machine's settings as the frozen ones (then commit the file)
	uv run python -m harness.settings --freeze

.PHONY: pages
pages: ## Build the static site of recorded runs (GitHub Pages) into runtime/frontend/dist
	python3 evaluation/harness/pages.py --out runtime/frontend/public/runs
	cd runtime/frontend && VITE_STATIC_RUNS=1 npx vite build --base=/UnitedStatesofLLMs/
	@echo "Preview: cd runtime/frontend && npx vite preview --base=/UnitedStatesofLLMs/"

.PHONY: eval-report
eval-report: ## Rebuild the evaluation report from existing results
	uv run python -m metrics.report

# ── Git workflow ──────────────────────────────────────────────────────────────
# Merge commits are made with --no-verify because two pre-commit hooks
# necessarily fire on them: `no-commit-to-branch` (merging INTO develop or main
# means being on it) and `conventional-pre-commit` (git's merge message format
# is deliberately not a Conventional Commit). Everything being merged has
# already passed both hooks commit by commit.

.PHONY: merge-develop
merge-develop: check ## Merge the current feature branch into develop
	@branch=$$(git rev-parse --abbrev-ref HEAD); \
	if [ "$$branch" = "develop" ] || [ "$$branch" = "main" ]; then \
		echo "Already on $$branch — check out a feature branch first."; exit 1; \
	fi; \
	git checkout develop && \
	git merge --no-ff --no-verify -m "Merge $$branch into develop" "$$branch" && \
	echo "Merged $$branch into develop."

.PHONY: merge-main
merge-main: ## Merge develop into main (release)
	git checkout main && \
	git merge --no-ff --no-verify -m "Merge develop into main" develop && \
	echo "Merged develop into main."

# ── Housekeeping ──────────────────────────────────────────────────────────────

.PHONY: clean
clean: ## Remove caches and build artifacts (keeps data/ and corpus/)
	find . -type d -name __pycache__ -prune -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name .pytest_cache -prune -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name .ruff_cache -prune -exec rm -rf {} + 2>/dev/null || true
	rm -rf runtime/frontend/dist runtime/frontend/.vite htmlcov .coverage

.PHONY: clean-runs
clean-runs: ## Delete all saved debate runs (destructive)
	@read -p "Delete every run in data/runs/? [y/N] " ok && [[ $$ok == [yY] ]] && rm -rf data/runs/* || echo "Cancelled."

.PHONY: nuke
nuke: down ## Stop everything and remove volumes (destructive — wipes the index and pulled models)
	@read -p "Remove all Docker volumes, including the Qdrant index and pulled models? [y/N] " ok && [[ $$ok == [yY] ]] && $(COMPOSE) down -v || echo "Cancelled."

.PHONY: reset-qdrant
reset-qdrant: ## Delete the Qdrant volume and start clean (keeps pulled models)
	@read -p "Delete the Qdrant volume and rebuild it empty? [y/N] " ok && [[ $$ok == [yY] ]] || { echo "Cancelled."; exit 0; }; \
	$(COMPOSE) rm -sf qdrant >/dev/null 2>&1 || true; \
	docker volume rm council_qdrant_data >/dev/null 2>&1 || true; \
	$(COMPOSE) up -d qdrant; \
	echo "Qdrant volume recreated, empty. Run 'make corpus' to repopulate."

# ── Docker housekeeping ───────────────────────────────────────────────────────
# Build cache grows quietly: every rebuild writes new layers and the old ones
# are kept until something evicts them. These targets only ever touch THIS
# project's images plus genuinely unreferenced cache — they never remove another
# project's images or any volume.

.PHONY: docker-usage
docker-usage: ## Show what Docker is holding on disk
	@docker system df
	@echo ""
	@echo "This project's images:"
	@docker images --filter "reference=council-*" \
		--format "  {{.Repository}}:{{.Tag}}  {{.Size}}  ({{.CreatedSince}})" || true

.PHONY: docker-clean
docker-clean: ## Reclaim space: dangling images + build cache older than 7 days
	@echo "Removing dangling images…"
	@docker image prune -f
	@echo "Pruning build cache older than 7 days…"
	@docker builder prune --filter "until=168h" -f
	@echo ""
	@docker system df

.PHONY: docker-clean-all
docker-clean-all: ## Reclaim harder: also drop unshared build cache (safe; slower next build)
	@docker image prune -f
	@docker builder prune -f
	@echo ""
	@docker system df

.PHONY: docker-clean-project
docker-clean-project: ## Remove ONLY this project's images (keeps volumes and other projects)
	@echo "Removing council-* images. Volumes and other projects are untouched."
	@docker rmi -f council-api:latest council-frontend:latest council-base:latest 2>/dev/null || true
	@docker builder prune -f
	@echo ""
	@docker system df
