# StructBX — Agent instructions

## What StructBX is

StructBX is a **No Code tool for building databases on MariaDB/MySQL**: the schema
(tables, columns, relations, forms, views) is defined through a visual interface
without writing SQL, and a native **C++ engine** executes the queries and the data
handling. `docs/OVERVIEW.md` is the canonical positioning document.

- Never describe StructBX as a spreadsheet, "spreadsheet-like" or as a replacement
  for one. It is a No Code database builder on a relational backend.
- Keep READMEs, `docs/OVERVIEW.md`, the login UI copy (`login.*` keys in
  `web/assets/js/i18n/uiTexts.js`) and any new user-facing text aligned with that
  single message.

## Build & dev

- **Build system**: CMake 3.16+ with Conan (`conanfile.txt`) for C++ deps, driven by the root `Makefile`.
- **Static linking**: Enabled by default (`BUILD_STATIC=ON`). The binary is self-contained.
  - To disable (faster dev iterations): `make dev BUILD_STATIC=OFF`
- **Dev setup**:
  1. `make deps` — runs `conan install` into `build/Debug`
  2. `make dev` — configures + builds `build/Debug` (equivalent to `make configure` + build)
- **Release build**: `make release` — clears the CMake cache in `build/` and builds a static Release binary.
- **Quick build** (without Conan, using system packages):
  ```
  sudo apt install cmake g++ libpoco-dev libmariadb-dev libyaml-cpp-dev libssl-dev zlib1g-dev
  make release BUILD_STATIC=OFF
  ```
- **Every other task goes through the `Makefile`** — `make help` lists the targets:
  `deps`, `configure`, `dev`, `release`, `run`, `run-db-init`, `clean`, `clean-dev`,
  `install`, `doxygen`, `web-deps`, `docker-image`, `docker-run`, `changelog`, `release-tag`, `version`.
  Overridable variables: `BUILD_DIR`, `RELEASE_DIR`, `BUILD_TYPE`, `BUILD_STATIC`, `JOBS`,
  `INSTALL_PREFIX`, `SUDO`, `VERSION`.
- **Releasing** is documented step by step in `docs/RELEASING.md` — read it before
  publishing. The parts an agent must not break:
  - `release.sh` (git + awk only, no external tool) is driven through
    `make changelog VERSION=X.Y.Z` and `make release-tag VERSION=X.Y.Z`. It writes the
    `CHANGELOG.md` entry, commits it and creates the annotated tag; **it never pushes**.
  - Entries are grouped by commit type (`feat:`, `fix:`, `refactor:`, `doc:`, `chore:`), so
    commit subjects must stay descriptive and issue references belong in a `Rel: #NNN`
    body line.
  - The binary, the release assets and the Docker image are published only when the
    GitHub Release is published (`release: published` for `cmake.yml` and `docker.yml`,
    then `release.yml` on the `workflow_run` of `cmake.yml`). A pushed tag triggers
    nothing.
- **No in-source builds** — CMake enforces this (`cmake/build.cmake`).
- **Run**: `make run` (or `make run-db-init` to initialize the schema)
- **Port**: 3001 (HTTPS, configurable in YAML).
- **Config**: CMake generates `properties.yaml`, `cert.pem`, `key.pem` from templates in `conf/`.
- **Version**: auto-derived via `git describe --tags`.
- **Docker**: multi-stage (gcc:12 → debian:12-slim). Build: `docker build -t structbx:latest .`
- **Install from pre-built binary** (any Linux):
  ```sh
  curl -fsSL https://github.com/nebulacsf/structbx/releases/latest/download/install.sh | sh
  ```

## Project layout

- `src/structbx-server.cpp` — entrypoint
- `src/` — C++ server (controllers/, core/, handlers/, http/, query/, security/, sessions/, tools/)
- `web/` — Vanilla JS + Bootstrap 5 frontend (static files served by the C++ server)
- `Makefile` — central task runner for every workflow (deps, build, run, install, docs, docker, release)
- `cmake/` — CMake modules (build, find_packages, version, source, install)
- `conf/` — YAML config templates, DB schema (`db.sql`), SSL cert/key templates
- `docs/` — `RELEASING.md` (the release procedure) plus Doxygen config and images
- `.continue/rules/rules.md` — detailed coding standards (Allman style, Poco conventions, DB naming, commit format)

## Dependencies

| Layer | Manager | Install |
|-------|---------|---------|
| C++ (Poco, yaml-cpp, MariaDB) | Conan or system packages | `apt install cmake g++ libssl-dev libpoco-dev libmariadb-dev libyaml-cpp-dev` |
| JS (Bootstrap 5) | npm | Run `npm install` in `web/` |

## Tests, lint, format

**None configured.** No test framework, test targets, linter, or formatter.

## CI

GitHub Actions (`.github/workflows/docker.yml`) — **only on GitHub release**:
1. Builds and pushes Docker image to `ghcr.io/nebulacsf/structbx` (dynamic linking)
2. Builds **static binary** + web tarball and uploads them as release assets (used by `install.sh`)

## Internationalization (i18n) & error messages

The project supports **English** and **Spanish** (and more languages may be added later).  
Every user-facing text MUST go through the i18n system — never hardcode strings.

### Frontend (JavaScript / HTML)

- **Translation file**: `web/assets/js/i18n/uiTexts.js`
- **Usage from JS**: `window.structbxI18n.t('section.key')` or `i18n.t('section.key')`
- **Usage from HTML**: `data-i18n="section.key"` (textContent), `data-i18n-html="section.key"` (innerHTML), `data-i18n-placeholder="section.key"`, `data-i18n-title="section.key"`
- **Adding a new translation**: Add an entry under the relevant section in `uiTexts.js` with `en` and `es` keys.
- **Variable interpolation**: Use `${param}` in the string and pass `{param: value}` as second arg to `i18n.t()`.

### Backend (C++)

- **Error code file**: `src/core/error_codes.h`
- **Error code format**: `ERR_AREA_DESCRIPTION` → produces `"file:func:task:error_id"`
- **Usage**: `action->set_custom_error_code(ERR_MY_ERROR);` or `self.JSONResponse_(..., ERR_MY_ERROR);`
- **Sync requirement**: Every constant in `error_codes.h` MUST have a matching entry in `web/assets/js/i18n/errorCodes.js` with en/es translations.

### Rule of thumb

If a string is visible to the user (text, error, tooltip, placeholder, title, aria-label) it MUST
use the i18n system. Hardcoded display strings in any language are forbidden.

## Database schema patches

Every structural change to the metadata database (new tables, columns, indexes,
constraints, seed data) **MUST** be implemented as a patch instead of modifying
`CREATE TABLE IF NOT EXISTS` statements alone, because existing installations
already have the schema and `CREATE TABLE IF NOT EXISTS` is a no-op.

### CLI flags

Two flags control schema operations:

| Flag | What it does | When to use |
|------|-------------|-------------|
| `--db-init` | Full initialization: tables → indexes → foreign keys → seed data → patches | **New installations only** (empty database) |
| `--db-update` | Lightweight: connects and applies only pending patches | **Existing installations** (adds incremental schema changes) |

On an existing database **always use `--db-update`**. Using `--db-init` on an
existing installation produces warnings for indexes and foreign keys that
already exist, though it is not destructive.

### How to add a patch

1. Open `src/query/schema_initializer.cpp` and locate the `kPatches` vector in
   the anonymous namespace.
2. Append a new `PatchDef` entry **at the end** with:
   - `id`: zero-padded 3-digit sequential number + underscore + short name
     (e.g. `002_add_user_avatar_column`)
   - `description`: human-readable summary
   - `sql`: the exact MySQL statement(s) to execute. For multiple statements,
     wrap in a `BEGIN` / `END` block or use a single statement per patch.
3. The patch is automatically applied by `--db-init` on next server start.
   Already-applied patches are skipped (tracked in `schema_patches` table).

### Endpoints do not need a patch

The `endpoints` table is a mirror of the code, not a hand written list. Every
`Functions::Function` declares its title next to its definition
(`std::make_shared<Functions::Function>("<endpoint>", <method>, "<title>")`), and
`Controllers::FunctionsCatalog::Register_()` runs at startup (and after
`--db-init` / `--db-update`) issuing one `INSERT ... ON DUPLICATE KEY UPDATE` per
endpoint, before the server accepts the first request.

- A new endpoint is registered automatically: **never** add a patch to insert a
  row in `endpoints`, and never add entries to a seed list.
- The code wins: the startup statement overwrites `title` and `action` of every
  existing row, so renaming a title or changing the HTTP verb in a controller
  reaches every installation on the next start. Editing a row by hand is
  pointless, the next start reverts it.
- `endpoints.title` stores an **i18n key** (`endpoint.tables.add`), never the
  display text. The convention is `endpoint.` + the path without `/api/` and
  with `/` replaced by `.` (dashes are kept). The browser resolves it with
  `i18n.t()`, so every key declared in a controller **must** exist in
  `web/assets/js/i18n/uiTexts.js` (section `// Endpoint titles`).
- Rows are never deleted, so an endpoint removed from the code stays in the
  table (and visible in the permissions UI).
- A function created without a title is registered anyway, with a warning and
  its path as the title; a title that does not start with `endpoint.` logs a
  warning too. Neither case breaks startup.

### Rules

- **Never** edit an already-released patch — write a new one.
- **Never** put seed data changes (INSERT/UPDATE/DELETE of user-facing data) in
  a patch. Seed data belongs in `InsertSeedData_()` (idempotent via `INSERT
  IGNORE` or `SELECT COUNT(*)` check).
- A patch may contain `ALTER TABLE`, `CREATE INDEX`, `DROP INDEX`, `CREATE
  TABLE`, or any DDL that modifies the metadata schema.
- If a patch fails, the error is logged but init continues (failures are
  non-fatal for backwards compatibility).

## Git conventions

- Branch: `iss[number]` (features/fixes), merge into `dev` via PR.
- Commit: `[feat|chore|doc|fix]: title \n\n body \n\n Rel: #[issue number]`
- Versioning: semver via git tags.
