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
  `install`, `doxygen`, `web-deps`, `docker-image`, `docker-run`, `changelog`, `release-tag`, `version`,
  `test`, `test-i18n`, `test-schema`, `test-smoke`.
  Overridable variables: `BUILD_DIR`, `RELEASE_DIR`, `BUILD_TYPE`, `BUILD_STATIC`, `JOBS`,
  `INSTALL_PREFIX`, `SUDO`, `VERSION`, `STRUCTBX_URL`, `STRUCTBX_USER`.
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

**No test framework, linter, or formatter is configured.** What exists is a
shell harness under `tests/` (curl + a JSON reader, no new dependency) plus the
`make test*` targets that drive it. See "Testing & verification" below.

## Testing & verification

The harness lives in `tests/` and needs only `bash`, `curl` and one JSON reader
(`jq`, `python3` or `node`, in that order of preference). `make test-smoke` boots
its own disposable instance and drops it before returning; `make test-smoke-live`
runs the same lifecycle against a server that is already running.

| Command | What it checks | Starts a server |
|---------|----------------|-----------------|
| `make test-i18n` | every `ERR_*` of `src/core/error_codes.h` has an entry in `web/assets/js/i18n/errorCodes.js`; every `endpoint.*` title declared in `src/controllers/` exists in `web/assets/js/i18n/uiTexts.js` | no |
| `make test-schema` | a repeat `--db-update` applies no patch, and every `PatchDef` of `kPatches` is recorded in `schema_patches` | no (reads the metadata database) |
| `make test-smoke` | end to end API lifecycle on a **throwaway instance**: picks a free port, `--db-init`s its own metadata database, runs the lifecycle, stops the server and drops the databases | yes, its own |
| `make test-smoke-live` | the same lifecycle against the server already at `STRUCTBX_URL` | no |
| `make test` | `test-i18n` + `test-schema` | no |

The lifecycle: login → API key → logical database → table → column → row → read
back → delete everything (verified) → revoke the API key.

Variables: `STRUCTBX_URL` (default `https://localhost:3001`), `STRUCTBX_USER`,
`STRUCTBX_PASSWORD` for `test-smoke-live`; `STRUCTBX_CONFIG`,
`STRUCTBX_SERVER_BIN`, `STRUCTBX_TEST_PORT` (default: first free from 3101) and
`STRUCTBX_KEEP=1` (keep the throwaway instance and its directory for
inspection) for `test-smoke`; `STRUCTBX_DB_*` for `test-schema`.

Fixed order for any change:

1. `make test-i18n` — catches the two contracts that fail silently at runtime.
2. `make test-schema` — catches a patch that never reaches an installation.
3. `make test-smoke` — the real lifecycle, no setup needed on your side.

A clean build is a prerequisite: the server binary must be newer than the
sources it is tested against (`make dev` or `make release`).

### Running a disposable instance

`make test-smoke` does all of this for you; the recipe below is what it does,
and what you need when you want to poke at the instance by hand.

Never run the harness against your real metadata database. Every flag the server
accepts is listed by `structbx-server --help`; the ones that matter for testing:

| Flag | Use |
|------|-----|
| `--port` / `--host` | bind a different port so you do not fight the running instance |
| `--db-name` | **a separate metadata database** — the point of a disposable instance |
| `--db-host` / `--db-port` / `--db-user` / `--db-password` | override the connection from the YAML file |
| `--no-ssl` | serve plain HTTP (no certificate needed) |
| `--log-file` | keep the harness log out of the installation log |
| `--debug` | verbose logging, useful when a check fails |

`make run` uses `$(BUILD_DIR)/config-files/properties.yaml`, generated by CMake
from `conf/properties-dev.yaml.template`; that template already sets
`directory_base` to the source tree's `web/`. To keep `properties.yaml` untouched,
copy it and edit the copy:

```sh
cp build/Debug/config-files/properties.yaml /tmp/sbx-harness.yaml
# in the copy: db_name, port, directory_for_uploaded_files, logger_output_file
./build/Debug/structbx-server --config /tmp/sbx-harness.yaml --db-init
./build/Debug/structbx-server --config /tmp/sbx-harness.yaml &
make test-smoke-live STRUCTBX_URL=http://localhost:<port>
```

`--db-init` is idempotent but noisy: on an existing database it reports warnings
for every index and foreign key that is already there. It is **not** destructive,
but it belongs to the disposable database only. On a **fresh** database it must
create every metadata table without a `Warning (table)` line; if one appears, the
DDL of that table is broken and every later call that touches it will fail.
`tests/smoke_instance.sh` fails on that line for exactly this reason.

Two behaviours to plan around:

- **`--no-ssl` breaks session cookies.** `structbx-sid` and `structbx-database`
  are issued with the `Secure` attribute, so over plain HTTP a cookie jar
  silently drops them. The harness therefore sends the session cookie explicitly
  and then switches to the API key (next section).
- **Sessions live in the process memory** (`SessionsManager`). Restarting the
  server invalidates every login, so each run must authenticate on its own.

### Authenticating a test client

Two ways in; use the API key for anything scripted.

1. `POST /api/auth/login` with a form body (`username`, `password`). The seed
   data of `--db-init` creates `admin@admin` / `admin`. The response sets
   `structbx-sid`.
2. `PUT /api/general/users/apikey/generate` with that session cookie. It returns
   `{"api_key": "sbx_<44 chars>"}` and stores it in `users.api_key`.
3. From then on send `X-API-Key: sbx_...` on every request, or `?api_key=` on
   the query string. `RootHandler::VerifyApiKey_` resolves the user from the
   key, so no cookie and no session are involved.
4. `PUT /api/general/users/apikey/revoke` clears it; do that at the end of a run
   instead of leaving a live key behind.

The seed user is of type `admin`, and `SecurityVerification` lets an `admin`
bypass **every** endpoint permission check. A permissions test therefore needs a
second, non-admin user; a check that "the endpoint answered 200" proves nothing
about authorization while you are authenticated as the seed user.

### The API contract lives in the database

`SELECT endpoint, action, title FROM endpoints ORDER BY endpoint;` is the
trustworthy inventory of the API of a running instance: `FunctionsCatalog::Register_()`
writes it at startup, so it always matches the code that is running. Use it
before editing a controller, and never treat a missing row as an endpoint that
does not exist — a removed endpoint stays in the table.

The `title` column holds an i18n key, never display text.

Payload shapes are not documented anywhere; they are the call the UI actually
makes. Read them from `web/assets/js/models/*.js` — `Table.js`, `TableColumn.js`,
`TableData.js`, `Database.js` are the four that cover the schema and data flow.
The client sends `FormData` (`application/x-www-form-urlencoded` works the same
way for curl), and `Query`/`a.b` naming keeps the dashes: `table-identifier`,
`columnPrev`, `view-identifier`.

Response envelopes:

- list endpoints answer `{"columns": [...], "data": [...]}`;
- `JSONResponse_` answers `{"status": ..., "message": ..., "error_code": ...}`
  with an HTTP 200 on success and 4xx on validation failure;
- most endpoints answer **200 with an error payload** for an application-level
  failure, so check the body, not only the status code.

### Verifying a schema patch

1. Point `STRUCTBX_CONFIG` at a disposable database that is already at the
   current schema (`--db-init`, or a restored copy).
2. Append the `PatchDef` to `kPatches` and rebuild.
3. `structbx-server --config <that file> --db-update` — the new patch is the only
   line that should say `Patch applied:`.
4. Run it a second time: nothing is applied. This is the idempotence guard.
5. Confirm the row is in `schema_patches`:
   `SELECT patch_id FROM schema_patches ORDER BY patch_id;`
6. `make test-schema` repeats steps 3-5 for the whole vector.

A patch that fails logs the error and init continues — check the output of step 3
for `Error applying patch`, not only the exit code.

### Browser checks

There is **no CORS header anywhere in `src/`**, so the UI cannot be tested from
an origin other than the server's own. Anything at browser level must be
same-origin: open `https://localhost:3001/` (accept the self-signed certificate),
log in, and navigate the UI there. A cross-origin test script fails on the
preflight, not on a StructBX bug. The relevant entry points are `/login/`,
`/table/`, `/settings/` and `/` — all served from `web/`.

### What a change must satisfy before claiming done

- The build is clean (`make dev` / `make release` with no new warnings).
- `--db-update` applied on a database at the previous schema without
  `Error applying patch`; a second run applies nothing.
- i18n is in sync: `make test-i18n` passes (new `ERR_*` → `errorCodes.js`, new
  endpoint title → `uiTexts.js`).
- A new endpoint is registered in `endpoints` after a start, with an
  `endpoint.*` title.
- `make test-smoke` passes against a disposable instance.
- Every resource the harness created is deleted by the run that created it, and
  the API key it generated is revoked.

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
