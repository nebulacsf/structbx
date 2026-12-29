#!/usr/bin/env bash
# End to end smoke run against a running StructBX instance.
#
# It walks the whole lifecycle a StructBX user performs through the UI:
#
#   authenticate -> create a logical database -> create a table -> add a
#   column -> insert a row -> read the row back -> delete the row -> delete the
#   table -> delete the logical database
#
# Everything the run creates is deleted by the same run, and every deletion is
# verified by reading the resource back. The script talks to the HTTP API with
# the API key, never through the browser, because the session cookies are
# issued with the Secure attribute and would not travel over a server started
# with --no-ssl (see AGENTS.md, "Authenticating a test client").
#
# Usage:
#
#     tests/smoke.sh
#     STRUCTBX_URL=http://localhost:3101 tests/smoke.sh
#
# The instance it runs against must be disposable: use a separate metadata
# database (--db-name) so the seed data of the real installation is never
# touched.

set -uo pipefail

. "$(dirname "$0")/lib.sh"

require_server_
require_json_reader_

STAMP="$(date +%s)$$"
DATABASE_NAME="Harness ${STAMP}"
TABLE_NAME="harness_${STAMP}"
COLUMN_NAME="note_${STAMP}"
COLUMN_VALUE="value_${STAMP}"

DATABASE_IDENTIFIER=""
TABLE_IDENTIFIER=""
COLUMN_IDENTIFIER=""
RECORD_IDENTIFIER=""

# --- 1. Authentication -------------------------------------------------------

printf '\nauthentication\n'

if ! login_; then
    die_ "login failed for $STRUCTBX_USER at $STRUCTBX_URL — check STRUCTBX_USER/STRUCTBX_PASSWORD and that the instance ran --db-init"
fi
pass_ "session cookie issued"

if ! generate_api_key_; then
    fail_ "API key generation" "status $LAST_STATUS — the seed user must exist (run --db-init on this instance)"
    summary_ | tail -1
    exit 1
fi

case "$API_KEY" in
    sbx_*) pass_ "API key generated (sbx_ prefix)" ;;
    *)     fail_ "API key has the expected shape" "got: $API_KEY" ;;
esac

# The key must work on its own: every later call relies on it
VERSION_BODY="$(api_ GET /api/general/version/read)"
if [ "$LAST_STATUS" = "200" ]; then
    pass_ "API key authenticates a request (GET /api/general/version/read)"
else
    fail_ "API key authenticates a request" "status $LAST_STATUS: $VERSION_BODY"
fi

# --- 2. Logical database -----------------------------------------------------

printf '\nlogical database\n'

CREATE_DB_BODY="$(api_ POST /api/databases/add "name=$DATABASE_NAME" "description=smoke run $STAMP")"
if [ "$LAST_STATUS" = "200" ]; then
    pass_ "POST /api/databases/add"
else
    fail_ "POST /api/databases/add" "status $LAST_STATUS: $CREATE_DB_BODY"
fi
info_ "name: $DATABASE_NAME"

DATABASES_BODY="$(api_ GET /api/databases/read)"
if [ "$LAST_STATUS" != "200" ]; then
    die_ "GET /api/databases/read failed: status $LAST_STATUS: $DATABASES_BODY"
fi

DATABASE_IDENTIFIER="$(json_find_ "$DATABASES_BODY" name "$DATABASE_NAME" identifier)"
if [ -n "$DATABASE_IDENTIFIER" ]; then
    pass_ "new database appears in the inventory"
else
    fail_ "new database appears in the inventory" "$DATABASES_BODY"
    summary_ | tail -1
    exit 1
fi
info_ "identifier: $DATABASE_IDENTIFIER"

# --- 3. Table ----------------------------------------------------------------

printf '\ntable\n'

CREATE_TABLE_BODY="$(api_ POST /api/tables/add "name=$TABLE_NAME" "description=smoke table")"
if [ "$LAST_STATUS" = "200" ]; then
    pass_ "POST /api/tables/add"
else
    fail_ "POST /api/tables/add" "status $LAST_STATUS: $CREATE_TABLE_BODY"
fi

TABLES_BODY="$(api_ GET /api/tables/read)"
TABLE_IDENTIFIER="$(json_find_ "$TABLES_BODY" name "$TABLE_NAME" identifier)"
if [ -n "$TABLE_IDENTIFIER" ]; then
    pass_ "new table appears in GET /api/tables/read"
else
    fail_ "new table appears in GET /api/tables/read" "$TABLES_BODY"
    summary_ | tail -1
    exit 1
fi
info_ "identifier: $TABLE_IDENTIFIER"

# --- 4. Column ---------------------------------------------------------------

printf '\ncolumn\n'

CREATE_COLUMN_BODY="$(api_ POST /api/tables/columns/add \
    "table-identifier=$TABLE_IDENTIFIER" \
    "name=$COLUMN_NAME" \
    "column_type=text" \
    "description=smoke column" \
    "required=0" \
    "default_value=" \
    "link_to=")"
if [ "$LAST_STATUS" = "200" ]; then
    pass_ "POST /api/tables/columns/add"
else
    fail_ "POST /api/tables/columns/add" "status $LAST_STATUS: $CREATE_COLUMN_BODY"
fi

COLUMNS_BODY="$(api_ GET "/api/tables/columns/read?table-identifier=$TABLE_IDENTIFIER&view-identifier=")"
COLUMN_IDENTIFIER="$(json_find_ "$COLUMNS_BODY" name "$COLUMN_NAME" identifier)"
if [ -n "$COLUMN_IDENTIFIER" ]; then
    pass_ "new column appears in GET /api/tables/columns/read"
else
    fail_ "new column appears in GET /api/tables/columns/read" "$COLUMNS_BODY"
fi
info_ "identifier: $COLUMN_IDENTIFIER"

# --- 5. Row ------------------------------------------------------------------

printf '\nrow\n'

# The data endpoints take the column name, not its identifier: the server
# remaps the request parameters to the column identifiers itself.
CREATE_ROW_BODY="$(api_ POST /api/tables/data/add \
    "table-identifier=$TABLE_IDENTIFIER" \
    "$COLUMN_NAME=$COLUMN_VALUE")"
if [ "$LAST_STATUS" = "200" ]; then
    pass_ "POST /api/tables/data/add"
else
    fail_ "POST /api/tables/data/add" "status $LAST_STATUS: $CREATE_ROW_BODY"
fi

RECORD_IDENTIFIER="$(json_get_ "$CREATE_ROW_BODY" message)"
if [ -n "$RECORD_IDENTIFIER" ]; then
    pass_ "created record identifier returned"
else
    fail_ "created record identifier returned" "$CREATE_ROW_BODY"
fi

READ_BODY="$(api_ GET "/api/tables/data/read?table-identifier=$TABLE_IDENTIFIER")"
if [ "$LAST_STATUS" != "200" ]; then
    fail_ "GET /api/tables/data/read" "status $LAST_STATUS: $READ_BODY"
else
    STORED_VALUE="$(json_find_ "$READ_BODY" identifier "$RECORD_IDENTIFIER" "$COLUMN_NAME")"
    if [ "$STORED_VALUE" = "$COLUMN_VALUE" ]; then
        pass_ "the row is read back with the value that was written"
    else
        fail_ "the row is read back with the value that was written" "expected '$COLUMN_VALUE', got '$STORED_VALUE': $READ_BODY"
    fi
fi

# --- 6. Cleanup, verified ----------------------------------------------------

printf '\ncleanup\n'

DELETE_ROW_BODY="$(api_ DEL "/api/tables/data/delete?identifier=$RECORD_IDENTIFIER&table-identifier=$TABLE_IDENTIFIER")"
if [ "$LAST_STATUS" = "200" ]; then
    pass_ "DEL /api/tables/data/delete"
else
    fail_ "DEL /api/tables/data/delete" "status $LAST_STATUS: $DELETE_ROW_BODY"
fi

READ_AFTER_ROW_DELETE="$(api_ GET "/api/tables/data/read?table-identifier=$TABLE_IDENTIFIER")"
REMAINING_VALUE="$(json_find_ "$READ_AFTER_ROW_DELETE" identifier "$RECORD_IDENTIFIER" "$COLUMN_NAME")"
if [ -z "$REMAINING_VALUE" ]; then
    pass_ "the row is gone after the delete"
else
    fail_ "the row is gone after the delete" "$READ_AFTER_ROW_DELETE"
fi

DELETE_TABLE_BODY="$(api_ DEL "/api/tables/delete?identifier=$TABLE_IDENTIFIER")"
if [ "$LAST_STATUS" = "200" ]; then
    pass_ "DEL /api/tables/delete"
else
    fail_ "DEL /api/tables/delete" "status $LAST_STATUS: $DELETE_TABLE_BODY"
fi

TABLES_AFTER_DELETE="$(api_ GET /api/tables/read)"
REMAINING_TABLE="$(json_find_ "$TABLES_AFTER_DELETE" identifier "$TABLE_IDENTIFIER" name)"
if [ -z "$REMAINING_TABLE" ]; then
    pass_ "the table is gone after the delete"
else
    fail_ "the table is gone after the delete" "$TABLES_AFTER_DELETE"
fi

DELETE_DB_BODY="$(api_ DEL "/api/databases/delete?identifier=$DATABASE_IDENTIFIER")"
if [ "$LAST_STATUS" = "200" ]; then
    pass_ "DEL /api/databases/delete"
else
    fail_ "DEL /api/databases/delete" "status $LAST_STATUS: $DELETE_DB_BODY"
fi

DATABASES_AFTER_DELETE="$(api_ GET /api/databases/read)"
REMAINING_DATABASE="$(json_find_ "$DATABASES_AFTER_DELETE" identifier "$DATABASE_IDENTIFIER" name)"
if [ -z "$REMAINING_DATABASE" ]; then
    pass_ "the logical database is gone after the delete"
else
    fail_ "the logical database is gone after the delete" "$DATABASES_AFTER_DELETE"
fi

# --- 7. Revoke the key this run created --------------------------------------

REVOKE_BODY="$(api_ PUT /api/general/users/apikey/revoke)"
if [ "$LAST_STATUS" = "200" ]; then
    pass_ "PUT /api/general/users/apikey/revoke"
else
    fail_ "PUT /api/general/users/apikey/revoke" "status $LAST_STATUS: $REVOKE_BODY"
fi

summary_
