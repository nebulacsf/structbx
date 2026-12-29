#!/usr/bin/env bash
# Static cross-checks of the two translation contracts AGENTS.md promises:
#
#   1. Every ERR_ constant of src/core/error_codes.h has an entry in
#      web/assets/js/i18n/errorCodes.js with the same "file:func:task:error_id"
#      key, so the browser can translate every error the server can answer.
#   2. Every endpoint.* title declared by a controller exists in
#      web/assets/js/i18n/uiTexts.js, because endpoints.title stores the key and
#      the browser resolves it.
#
# Both checks are pure text processing: no build, no server and no new
# dependency. They fail with a non zero exit code and print what is missing.

set -uo pipefail

. "$(dirname "$0")/lib.sh"

cd "$(dirname "$0")/.." || die_ "cannot resolve the repository root"

ERROR_CODES_HEADER="src/core/error_codes.h"
ERROR_CODES_JS="web/assets/js/i18n/errorCodes.js"
UI_TEXTS_JS="web/assets/js/i18n/uiTexts.js"

[ -f "$ERROR_CODES_HEADER" ] || die_ "$ERROR_CODES_HEADER not found"
[ -f "$ERROR_CODES_JS" ] || die_ "$ERROR_CODES_JS not found"
[ -f "$UI_TEXTS_JS" ] || die_ "$UI_TEXTS_JS not found"

# --- 1. error_codes.h <-> errorCodes.js --------------------------------------

printf '\nerror codes\n'

# The header declares each constant as
#   #define ERR_NAME ERR_CODE("file", "func", "task", "err_id")
# and the JS file keys its entries by the string that macro produces.
HEADER_KEYS="$(grep -E '^[[:space:]]*#define[[:space:]]+ERR_[A-Z0-9_]+[[:space:]]+ERR_CODE\(' "$ERROR_CODES_HEADER" \
    | sed -E 's/^[[:space:]]*#define[[:space:]]+ERR_[A-Z0-9_]+[[:space:]]+ERR_CODE\((.*)\)[[:space:]]*$/\1/' \
    | sed -E 's/[[:space:]]*,[[:space:]]*/:/g' \
    | tr -d '"' \
    | sort -u)"

if [ -z "$HEADER_KEYS" ]; then
    fail_ "no ERR_CODE declarations found in $ERROR_CODES_HEADER"
else
    pass_ "$(printf '%s\n' "$HEADER_KEYS" | wc -l | tr -d ' ') error codes declared in $ERROR_CODES_HEADER"
fi

MISSING_ERROR_CODES=0
while IFS= read -r key; do
    [ -z "$key" ] && continue
    if ! grep -Fq "\"$key\"" "$ERROR_CODES_JS"; then
        fail_ "error code without translation: $key"
        MISSING_ERROR_CODES=$((MISSING_ERROR_CODES + 1))
    fi
done <<< "$HEADER_KEYS"

if [ "$MISSING_ERROR_CODES" -eq 0 ] && [ -n "$HEADER_KEYS" ]; then
    pass_ "every error code has a translation in errorCodes.js"
fi

# --- 2. controller titles <-> uiTexts.js -------------------------------------

printf '\nendpoint titles\n'

# Only the literals handed to Functions::Function as the title are relevant:
# every controller declares them as "endpoint.<path with dots>".
DECLARED_TITLES="$(grep -rhoE '"endpoint\.[A-Za-z0-9_.-]+"' src/controllers/ \
    | tr -d '"' \
    | sort -u)"

if [ -z "$DECLARED_TITLES" ]; then
    fail_ "no endpoint.* title found under src/controllers/"
else
    pass_ "$(printf '%s\n' "$DECLARED_TITLES" | wc -l | tr -d ' ') endpoint titles declared in src/controllers/"
fi

MISSING_TITLES=0
while IFS= read -r title; do
    [ -z "$title" ] && continue
    if ! grep -Fq "\"$title\"" "$UI_TEXTS_JS"; then
        fail_ "endpoint title without translation: $title"
        MISSING_TITLES=$((MISSING_TITLES + 1))
    fi
done <<< "$DECLARED_TITLES"

if [ "$MISSING_TITLES" -eq 0 ] && [ -n "$DECLARED_TITLES" ]; then
    pass_ "every endpoint title has a translation in uiTexts.js"
fi

summary_
