#!/usr/bin/env bash
# Verifies the schema patch contract described in AGENTS.md:
#
#   1. Running the server with --db-update twice applies no patch on the
#      second run.
#   2. Every PatchDef of src/query/schema_initializer.cpp (kPatches) is recorded
#      in the schema_patches table of the metadata database.
#
# The contract is the second run, not the first: a metadata database that has
# not received the patches of the current binary yet applies them on the first
# run and must then be idle. A patch applied twice on the second run means the
# tracking row was never written, which is exactly the failure mode a broken
# patch introduces. The first run is still checked for a failed patch, because
# a patch that throws is recorded nowhere and would stay pending forever. The
# second check catches a patch that was appended to kPatches and never reached
# an installation.
#
# Usage:
#
#     tests/schema.sh
#     STRUCTBX_CONFIG=build/Debug/config-files/properties.yaml tests/schema.sh
#
# The database connection is read from the properties file and can be overridden
# per run (STRUCTBX_DB_HOST, STRUCTBX_DB_PORT, STRUCTBX_DB_NAME, STRUCTBX_DB_USER,
# STRUCTBX_DB_PASSWORD). The script only reads the metadata database; it never
# modifies it beyond what the server binary itself applies.
#
# A disposable metadata database (a separate --db-name) is the intended target,
# see AGENTS.md, "Running a disposable instance".

set -uo pipefail

. "$(dirname "$0")/lib.sh"

cd "$(dirname "$0")/.." || die_ "cannot resolve the repository root"

SERVER_BIN="${STRUCTBX_SERVER_BIN:-build/Debug/structbx-server}"
CONFIG_FILE="${STRUCTBX_CONFIG:-build/Debug/config-files/properties.yaml}"
SCHEMA_SOURCE="src/query/schema_initializer.cpp"

[ -x "$SERVER_BIN" ] || die_ "$SERVER_BIN not found — build first (make dev)"
[ -f "$CONFIG_FILE" ] || die_ "$CONFIG_FILE not found — run make configure (or pass STRUCTBX_CONFIG)"
[ -f "$SCHEMA_SOURCE" ] || die_ "$SCHEMA_SOURCE not found"
command -v mysql >/dev/null 2>&1 || die_ "the 'mysql' client is required to read schema_patches"

# --- Connection settings -----------------------------------------------------

config_value_()
{
    local key="$1"
    sed -nE "s/^[[:space:]]*${key}[[:space:]]*:[[:space:]]*\"?([^\"]*)\"?[[:space:]]*$/\1/p" "$CONFIG_FILE" | head -1
}

DB_HOST="${STRUCTBX_DB_HOST:-$(config_value_ db_host)}"
DB_PORT="${STRUCTBX_DB_PORT:-$(config_value_ db_port)}"
DB_NAME="${STRUCTBX_DB_NAME:-$(config_value_ db_name)}"
DB_USER="${STRUCTBX_DB_USER:-$(config_value_ db_user)}"
DB_PASSWORD="${STRUCTBX_DB_PASSWORD:-$(config_value_ db_password)}"

[ -n "$DB_NAME" ] || die_ "db_name is not set in $CONFIG_FILE (pass STRUCTBX_DB_NAME)"
[ -n "$DB_USER" ] || die_ "db_user is not set in $CONFIG_FILE (pass STRUCTBX_DB_USER)"

# The password travels through the environment, never on the command line, so it
# never shows up in `ps`.
MYSQL_PWD="$DB_PASSWORD"
export MYSQL_PWD

query_()
{
    mysql --protocol=TCP --host="$DB_HOST" --port="$DB_PORT" \
        --user="$DB_USER" --database="$DB_NAME" \
        --batch --skip-column-names -e "$1" 2>&1
}

# --- 1. Patch identifiers declared in the source -----------------------------

printf '\npatches declared in the source\n'

# Only the body of the kPatches vector is read: the example PatchDef inside the
# comment block above it is documentation, not a patch that has to be applied.
DECLARED_PATCHES="$(awk '
    /const std::vector<PatchDef> kPatches/ { inside = 1; next }
    inside && /^[[:space:]]*};/ { inside = 0 }
    inside
' "$SCHEMA_SOURCE" \
    | grep -oE '"[0-9]{3}_[A-Za-z0-9_]+"' \
    | tr -d '"' \
    | sort -u)"

if [ -z "$DECLARED_PATCHES" ]; then
    fail_ "no PatchDef identifier found in $SCHEMA_SOURCE"
else
    pass_ "$(printf '%s\n' "$DECLARED_PATCHES" | wc -l | tr -d ' ') patches declared in kPatches"
fi

# --- 2. A second --db-update applies nothing --------------------------------

printf '\n--db-update idempotence\n'

# First run: brings the metadata database up to date, so it may legitimately
# apply the patches this binary declares. It must not fail a patch, though.
FIRST_OUTPUT="$("$SERVER_BIN" --config "$CONFIG_FILE" --db-update 2>&1)"
FIRST_STATUS=$?

if [ "$FIRST_STATUS" -ne 0 ]; then
    fail_ "the first --db-update exited with status $FIRST_STATUS" "$FIRST_OUTPUT"
else
    FIRST_APPLIED="$(printf '%s\n' "$FIRST_OUTPUT" | grep -c 'Patch applied:')"
    info_ "the first --db-update applied $FIRST_APPLIED patch(es)"

    if printf '%s\n' "$FIRST_OUTPUT" | grep -q 'Error applying patch'; then
        fail_ "the first --db-update reported a failed patch" \
            "$(printf '%s\n' "$FIRST_OUTPUT" | grep 'Error applying patch')"
    fi

    # Second run: the contract of AGENTS.md. Nothing may be applied again.
    SECOND_OUTPUT="$("$SERVER_BIN" --config "$CONFIG_FILE" --db-update 2>&1)"
    SECOND_STATUS=$?

    if [ "$SECOND_STATUS" -ne 0 ]; then
        fail_ "the second --db-update exited with status $SECOND_STATUS" "$SECOND_OUTPUT"
    else
        REPLAYED="$(printf '%s\n' "$SECOND_OUTPUT" | grep -c 'Patch applied:')"
        if [ "$REPLAYED" -eq 0 ]; then
            pass_ "a second --db-update applies no patch"
        else
            fail_ "a second --db-update re-applied $REPLAYED patch(es)" \
                "$(printf '%s\n' "$SECOND_OUTPUT" | grep 'Patch applied:')"
        fi
    fi
fi

# --- 3. Every declared patch is recorded ------------------------------------

printf '\nschema_patches table\n'

RECORDED_PATCHES="$(query_ "SELECT patch_id FROM schema_patches ORDER BY patch_id ASC;" | sort -u)"

if [ -z "$RECORDED_PATCHES" ] || printf '%s' "$RECORDED_PATCHES" | grep -qi '^ERROR'; then
    fail_ "cannot read schema_patches from $DB_NAME" "$RECORDED_PATCHES"
else
    pass_ "$(printf '%s\n' "$RECORDED_PATCHES" | wc -l | tr -d ' ') patches recorded in schema_patches"
fi

MISSING_PATCHES=0
while IFS= read -r patch; do
    [ -z "$patch" ] && continue
    if ! printf '%s\n' "$RECORDED_PATCHES" | grep -Fxq "$patch"; then
        fail_ "patch declared but not applied: $patch"
        MISSING_PATCHES=$((MISSING_PATCHES + 1))
    fi
done <<< "$DECLARED_PATCHES"

if [ "$MISSING_PATCHES" -eq 0 ] && [ -n "$DECLARED_PATCHES" ]; then
    pass_ "every patch of kPatches is recorded in schema_patches"
fi

summary_
