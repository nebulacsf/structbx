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
RELEASE_DIR ?= build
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

.PHONY: help deps configure dev dev-run dev-db-init release run run-db-init run-db-update clean \
	clean-dev install doxygen web-deps docker-image docker-run changelog release-tag version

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
	@echo "  JOBS           parallel build jobs               ($(JOBS))"
	@echo "  INSTALL_PREFIX install prefix                    ($(INSTALL_PREFIX))"
	@echo "  SUDO           installer command                 ($(SUDO))"
	@echo "  VERSION        release version (X.Y.Z)           (-)"
	@echo "  DRY_RUN        print the changelog without writing it (changelog)"
	@echo "  ASSUME_YES     skip the release confirmation     (release-tag)"

# --- Dependencies ------------------------------------------------------------

deps: ## Install Conan dependencies into BUILD_DIR
	@mkdir -p "$(BUILD_DIR)"
	@echo "- Detecting Conan profile"
	@cd "$(SOURCE_DIR)" && conan profile detect --force
	@echo "- Installing Conan dependencies ($(BUILD_TYPE)) in $(BUILD_DIR)"
	@cd "$(SOURCE_DIR)" && conan install . \
		--output-folder="$(BUILD_DIR)" \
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
release: ## Release build in RELEASE_DIR (clears the CMake cache, static by default)
	@echo "- Preparing $(RELEASE_DIR) (Release, BUILD_STATIC=$(BUILD_STATIC))"
	@mkdir -p "$(RELEASE_DIR)"
	@rm -rf "$(RELEASE_DIR)/CMakeCache.txt" "$(RELEASE_DIR)/CMakeFiles"
	@$(call configure_cmd,$(RELEASE_DIR),$(BUILD_TYPE))
	@echo "- Building $(RELEASE_DIR)"
	@cmake --build "$(RELEASE_DIR)" --parallel $(JOBS)

# --- Run ---------------------------------------------------------------------

run: ## Run the server built in BUILD_DIR
	@"$(SERVER_BIN)" --config "$(CONFIG_FILE)"

run-db-init: ## Run the server with --db-init
	@"$(SERVER_BIN)" --config "$(CONFIG_FILE)" --db-init

run-db-update: ## Run the server with --db-update
	@"$(SERVER_BIN)" --config "$(CONFIG_FILE)" --db-update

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
