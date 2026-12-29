# StructBX — central task runner
#
# Every project workflow (Conan dependencies, development build, release build,
# installation, packaging, documentation and release tagging) lives here.
# Run `make` or `make help` to list the available targets.

SHELL := /bin/bash
.DEFAULT_GOAL := help

# --- Build options -----------------------------------------------------------
BUILD_DIR      ?= build/Debug
BUILD_TYPE     ?= Debug
BUILD_STATIC   ?= ON
# Directory where Conan generates the toolchain and the *-config.cmake files.
# It defaults to the development build directory, so `make dev` keeps working as
# before; `make release` overrides it with RELEASE_DIR to install the
# dependencies next to the release build instead of a separate directory.
DEPS_DIR       ?= $(BUILD_DIR)
JOBS           ?= $(shell nproc 2>/dev/null || echo 1)
INSTALL_PREFIX ?=
SUDO           ?= sudo

# --- Paths -------------------------------------------------------------------
SOURCE_DIR     := $(CURDIR)
CONFIG_FILE    ?= $(BUILD_DIR)/config-files/properties.yaml
SERVER_BIN     := $(BUILD_DIR)/structbx-server
DOXYGEN_DIR    := $(BUILD_DIR)/doc_doxygen
RELEASE_SCRIPT := $(SOURCE_DIR)/release.sh

# --- Packaging ---------------------------------------------------------------
DOCKER_IMAGE     ?= structbx:latest
DOCKER_CONTAINER ?= test-structbx
DOCKER_PORT      ?= 3001

# --- Release -----------------------------------------------------------------
RELEASE_DIR ?= build/Release
SERVER_BIN_RELEASE     := $(RELEASE_DIR)/structbx-server
VERSION     ?=
TAG         := v$(VERSION)

# Conan generates its own toolchain file. It is used only when present, so the
# same recipe works for Conan-based and system-package builds. The wildcard is
# expanded when the recipe runs, not when the Makefile is parsed, because the
# toolchain does not exist yet while `make deps` runs.
define configure_cmd
cmake -S "$(SOURCE_DIR)" -B "$(1)" -DCMAKE_BUILD_TYPE="$(2)" -DBUILD_STATIC="$(BUILD_STATIC)" \
	$(if $(INSTALL_PREFIX),-DCMAKE_INSTALL_PREFIX="$(INSTALL_PREFIX)") \
	$(if $(wildcard $(1)/conan_toolchain.cmake),-DCMAKE_TOOLCHAIN_FILE="$(1)/conan_toolchain.cmake")
endef

.PHONY: help deps configure dev release run run-release run-db-init run-db-update clean \
	clean-dev install doxygen web-deps docker-image docker-run changelog release-tag version \
	test test-i18n test-smoke test-schema

help: ## Show this help
	@echo "StructBX task runner"
	@echo ""
	@echo "Usage: make <target> [VAR=value]"
	@echo ""
	@grep -hE '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) \
		| awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'
	@echo ""
	@echo "Variables:"
	@echo "  BUILD_DIR      development build directory       ($(BUILD_DIR))"
	@echo "  RELEASE_DIR    release build directory           ($(RELEASE_DIR))"
	@echo "  BUILD_TYPE     Debug or Release                  ($(BUILD_TYPE))"
	@echo "  BUILD_STATIC   fully static binary               ($(BUILD_STATIC))"
	@echo "                 ON requires Conan (no system .a packages on Debian/Ubuntu), OFF uses -dev packages"
	@echo "  DEPS_DIR       Conan output directory            ($(DEPS_DIR))"
	@echo "  JOBS           parallel build jobs               ($(JOBS))"
	@echo "  INSTALL_PREFIX install prefix                    ($(INSTALL_PREFIX))"
	@echo "  SUDO           installer command                 ($(SUDO))"
	@echo "  VERSION        release version (X.Y.Z)           (-)"
	@echo "  DRY_RUN        print the changelog without writing it (changelog)"
	@echo "  ASSUME_YES     skip the release confirmation     (release-tag)"
	@echo "  STRUCTBX_URL   instance the smoke run talks to   ($(STRUCTBX_URL))"
	@echo "  STRUCTBX_USER  seed user for the harness         ($(STRUCTBX_USER))"

# --- Dependencies ------------------------------------------------------------

deps: ## Install Conan dependencies into DEPS_DIR
	@command -v conan >/dev/null 2>&1 || { \
		echo "Error: 'conan' not found in PATH."; \
		echo "  Install it (pip install conan) and rerun 'make deps',"; \
		echo "  or build against system packages with 'make release BUILD_STATIC=OFF'."; \
		exit 1; \
	}
	@mkdir -p "$(DEPS_DIR)"
	@echo "- Detecting Conan profile"
	@cd "$(SOURCE_DIR)" && conan profile detect --force
	@echo "- Installing Conan dependencies ($(BUILD_TYPE)) in $(DEPS_DIR)"
	@cd "$(SOURCE_DIR)" && conan install . \
		--output-folder="$(DEPS_DIR)" \
		--build=missing \
		-s build_type=$(BUILD_TYPE)

# --- Build -------------------------------------------------------------------

configure: ## Configure CMake in BUILD_DIR
	@echo "- Configuring $(BUILD_DIR) ($(BUILD_TYPE), BUILD_STATIC=$(BUILD_STATIC))"
	@$(call configure_cmd,$(BUILD_DIR),$(BUILD_TYPE))

dev: deps configure ## Development build (Debug + Conan dependencies)
	@echo "- Building $(BUILD_DIR)"
	@cmake --build "$(BUILD_DIR)" --parallel $(JOBS)

release: BUILD_TYPE := Release
release: ## Release build in RELEASE_DIR (Conan deps when BUILD_STATIC=ON)
	@echo "- Preparing $(RELEASE_DIR) (Release, BUILD_STATIC=$(BUILD_STATIC))"
ifeq ($(BUILD_STATIC),ON)
	@command -v conan >/dev/null 2>&1 || { \
		echo "Error: BUILD_STATIC=ON needs Conan, but 'conan' is not in PATH."; \
		echo "  Install it (pip install conan) and rerun 'make release',"; \
		echo "  or build against system packages with 'make release BUILD_STATIC=OFF'."; \
		exit 1; \
	}
	@echo "- Installing Conan dependencies (Release) in $(RELEASE_DIR)"
	@$(MAKE) --no-print-directory deps DEPS_DIR="$(RELEASE_DIR)" BUILD_TYPE=Release
	@if [ ! -f "$(RELEASE_DIR)/conan_toolchain.cmake" ]; then \
		echo "Error: $(RELEASE_DIR)/conan_toolchain.cmake not found after installing dependencies."; \
		echo "  CMake would fall back to the system Find modules, which cannot provide"; \
		echo "  static libraries. Rerun 'make deps DEPS_DIR=$(RELEASE_DIR) BUILD_TYPE=Release',"; \
		echo "  or build against system packages with 'make release BUILD_STATIC=OFF'."; \
		exit 1; \
	fi
else
	@echo "- BUILD_STATIC=OFF: using system packages (requires the -dev libraries)"
endif
	@mkdir -p "$(RELEASE_DIR)"
	@rm -rf "$(RELEASE_DIR)/CMakeCache.txt" "$(RELEASE_DIR)/CMakeFiles"
	@$(call configure_cmd,$(RELEASE_DIR),$(BUILD_TYPE))
	@echo "- Building $(RELEASE_DIR)"
	@cmake --build "$(RELEASE_DIR)" --parallel $(JOBS)

# --- Run ---------------------------------------------------------------------

run: ## Run the server built in BUILD_DIR
	@"$(SERVER_BIN)" --config "$(CONFIG_FILE)"

run-release: ## Run the server built in RELEASE_DIR
	@"$(SERVER_BIN_RELEASE)" --config "$(CONFIG_FILE)"

run-db-init: ## Run the server with --db-init
	@"$(SERVER_BIN)" --config "$(CONFIG_FILE)" --db-init

run-db-update: ## Run the server with --db-update
	@"$(SERVER_BIN)" --config "$(CONFIG_FILE)" --db-update

# --- Testing -----------------------------------------------------------------

# `make test-smoke` boots its own disposable instance (its own port and its own
# metadata database) and drops everything before returning. `make test-smoke-live`
# runs the same lifecycle against a server the caller already started.
# `test-i18n` and `test-schema` need neither a server nor a build of the client.
STRUCTBX_URL       ?= https://localhost:3001
STRUCTBX_USER      ?= admin@admin
STRUCTBX_PASSWORD  ?= admin
STRUCTBX_CONFIG    ?= $(CONFIG_FILE)
STRUCTBX_TEST_PORT ?=

test: test-i18n test-schema ## Static checks plus the schema patch verification
	@echo "- Static checks passed. Run 'make test-smoke' for the end to end run."

test-i18n: ## Cross-check error codes and endpoint titles against the i18n files
	@STRUCTBX_URL="$(STRUCTBX_URL)" bash "$(SOURCE_DIR)/tests/i18n.sh"

test-schema: ## Verify --db-update is idempotent and every patch is recorded
	@STRUCTBX_CONFIG="$(STRUCTBX_CONFIG)" bash "$(SOURCE_DIR)/tests/schema.sh"

test-smoke: ## Boot a disposable instance and run the end to end API lifecycle
	@STRUCTBX_SERVER_BIN="$(SERVER_BIN)" STRUCTBX_CONFIG="$(STRUCTBX_CONFIG)" \
		$(if $(STRUCTBX_TEST_PORT),STRUCTBX_TEST_PORT="$(STRUCTBX_TEST_PORT)") \
		bash "$(SOURCE_DIR)/tests/smoke_instance.sh"

test-smoke-live: ## End to end API run against the server already at STRUCTBX_URL
	@STRUCTBX_URL="$(STRUCTBX_URL)" STRUCTBX_USER="$(STRUCTBX_USER)" \
		STRUCTBX_PASSWORD="$(STRUCTBX_PASSWORD)" bash "$(SOURCE_DIR)/tests/smoke.sh"

# --- Maintenance -------------------------------------------------------------

clean: ## Remove build and release directories
	@for dir in "$(BUILD_DIR)" "$(RELEASE_DIR)"; do \
		case "$$dir" in ""|"."|"/"|"..") echo "Refusing to remove '$$dir'"; exit 1;; esac; \
		if [ -d "$$dir" ]; then echo "- Removing $$dir"; rm -rf "$$dir"; fi; \
	done

clean-dev: ## Clear the contents of BUILD_DIR (keeps the directory)
	@case "$(BUILD_DIR)" in ""|"."|"/"|"..") echo "Refusing to clean '$(BUILD_DIR)'"; exit 1;; esac
	@if [ -d "$(BUILD_DIR)" ]; then \
		echo "- Clearing $(BUILD_DIR)"; \
		find "$(BUILD_DIR)" -mindepth 1 -maxdepth 1 -exec rm -rf {} +; \
	fi

install: ## Install from BUILD_DIR (SUDO= to skip sudo)
	@echo "- Installing from $(BUILD_DIR)"
	@$(SUDO) cmake --install "$(BUILD_DIR)" \
		$(if $(INSTALL_PREFIX),--prefix "$(INSTALL_PREFIX)")

doxygen: ## Generate API documentation from BUILD_DIR (HTML + PDF)
	@if [ ! -f "$(BUILD_DIR)/Doxyfile" ]; then \
		echo "Error: $(BUILD_DIR)/Doxyfile not found. Run 'make configure' first."; exit 1; \
	fi
	@cd "$(BUILD_DIR)" && doxygen
	@if [ -d "$(DOXYGEN_DIR)/latex" ]; then \
		$(MAKE) -C "$(DOXYGEN_DIR)/latex"; \
	else \
		echo "- LaTeX sources not generated, skipping PDF"; \
	fi

web-deps: ## Install frontend dependencies (npm)
	@cd "$(SOURCE_DIR)/web" && npm install

version: ## Print the version derived from git tags
	@git describe --tags --always --dirty

# --- Docker ------------------------------------------------------------------

docker-image: ## Build the Docker image
	docker build -t "$(DOCKER_IMAGE)" .

docker-run: ## Run the Docker image with the local build volumes
	docker run -t \
		-v "$(SOURCE_DIR)/$(BUILD_DIR)/docker-volume:/etc/structbx" \
		-v "$(SOURCE_DIR)/$(BUILD_DIR)/structbx-web-uploaded:/var/www/structbx-web-uploaded" \
		--name $(DOCKER_CONTAINER) \
		-p $(DOCKER_PORT):3001 \
		--init --rm \
		$(DOCKER_IMAGE)

# --- Release tagging ---------------------------------------------------------
#
# Releases are a two step process:
#   1. make changelog VERSION=X.Y.Z   writes the entry built from the commits
#   2. review it with `git diff CHANGELOG.md` and fix the wording if needed
#   3. make release-tag VERSION=X.Y.Z commits the entry and creates the tag
#
# The changelog is derived from the commit messages (feat:, fix:, chore:, doc:,
# refactor: plus `Rel: #NNN`); no external tool is involved.

changelog: ## Generate the CHANGELOG.md entry for a release (VERSION=X.Y.Z)
	@"$(RELEASE_SCRIPT)" changelog "$(VERSION)" $(if $(filter-out 0,$(DRY_RUN)),--dry-run)

release-tag: ## Create the git tag for a reviewed changelog entry (VERSION=X.Y.Z)
	@"$(RELEASE_SCRIPT)" tag "$(VERSION)" $(if $(filter-out 0,$(ASSUME_YES)),--yes)

deploy: ## merge to dev and push master and dev
	git checkout master && git merge dev
	git checkout dev
	git push github master dev
	git push github --tags
