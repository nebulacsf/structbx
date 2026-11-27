#!/usr/bin/env bash
#
# StructBX release helper.
#
# Builds the CHANGELOG.md entry for a release out of the git commit messages and
# creates the annotated release tag. Only git and awk are required: no external
# changelog tool is involved.
#
# Commit subjects are expected to follow the project convention
# (feat:, fix:, chore:, doc:, refactor:) and issue references are read from a
# `Rel: #NNN` line in the body, falling back to a `#NNN` token in the subject.
#
# Usage:
#   ./release.sh changelog X.Y.Z [--dry-run]
#   ./release.sh tag X.Y.Z [--yes]

set -euo pipefail

readonly CHANGELOG_FILE="CHANGELOG.md"
readonly CHANGELOG_TITLE="# Changelog - StructBX"
readonly RELEASE_COMMIT_PREFIX="chore: update CHANGELOG.md for"

WORK_DIR="$(mktemp -d)"
cleanup()
{
	rm -rf -- "$WORK_DIR"
}
trap cleanup EXIT

die()
{
	printf 'Error: %s\n' "$*" >&2
	exit 1
}

warn()
{
	printf 'Warning: %s\n' "$*" >&2
}

usage()
{
	cat <<'EOF'
StructBX release helper

Usage:
  release.sh changelog X.Y.Z [--dry-run]   Build (or refresh) the CHANGELOG.md entry
  release.sh tag X.Y.Z [--yes]             Commit CHANGELOG.md and create the release tag

Options:
  --dry-run   Print the generated entry without modifying CHANGELOG.md
  --yes       Skip the interactive confirmation prompt (tag only)

The changelog is generated from the commit subjects between the previous tag and
HEAD, grouped by the commit type (feat, fix, refactor, doc, chore).
EOF
}

validate_version()
{
	local version="$1"

	[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] \
		|| die "invalid version '$version'. Expected format: X.Y.Z"
}

previous_ref()
{
	local ref

	if ref="$(git describe --tags --abbrev=0 HEAD 2>/dev/null)"; then
		printf '%s' "$ref"
		return 0
	fi
	ref="$(git rev-list --max-parents=0 HEAD | head -n 1)"
	[ -n "$ref" ] || die "could not determine the previous release reference"
	warn "no previous tag found, using initial commit $ref"
	printf '%s' "$ref"
}

# Reads a commit body on stdin and prints the issue references declared with
# `Rel:`, joined by commas. Prints nothing when the body has no Rel line.
refs_from_body()
{
	awk '
		/^[[:space:]]*Rel:/ && !found {
			line = $0
			found = 1
		}
		END {
			if (!found)
				exit 0
			out = ""
			n = 0
			s = line
			while (match(s, /#[0-9]+/)) {
				ref = substr(s, RSTART, RLENGTH)
				if (!(ref in seen)) {
					seen[ref] = 1
					n++
					out = (n > 1 ? out ", " : "") ref
				}
				s = substr(s, RSTART + RLENGTH)
			}
			print out
		}
	'
}

# Prints one "subject<TAB>refs" record per commit of the given range.
collect_records()
{
	local range="$1"
	local sha raw subject refs

	while IFS= read -r sha; do
		[ -n "$sha" ] || continue
		raw="$(git log -1 --format='%B' "$sha")"
		subject="${raw%%$'\n'*}"
		refs="$(printf '%s\n' "$raw" | refs_from_body)"
		printf '%s\t%s\n' "$subject" "$refs"
	done < <(git log "$range" --no-merges --reverse --format='%H')
}

# Classifies every record on stdin into the changelog sections and prints the
# complete entry for the given tag. Exits with 1 when there is nothing to list.
render_changelog()
{
	local tag="$1"

	awk -v title="$CHANGELOG_TITLE" -v tag="$tag" -v release_prefix="$RELEASE_COMMIT_PREFIX" '
		function trim(text)
		{
			sub(/^[[:space:]]+/, "", text)
			sub(/[[:space:]]+$/, "", text)
			return text
		}

		function capitalize(text)
		{
			if (text == "")
				return text
			return toupper(substr(text, 1, 1)) substr(text, 2)
		}

		function extract_refs(text,   out, n, s, ref, found)
		{
			out = ""
			n = 0
			s = text
			split("", found)
			while (match(s, /#[0-9]+/)) {
				ref = substr(s, RSTART, RLENGTH)
				if (!(ref in found)) {
					found[ref] = 1
					n++
					out = (n > 1 ? out ", " : "") ref
				}
				s = substr(s, RSTART + RLENGTH)
			}
			return out
		}

		function section_for(type)
		{
			if (type == "feat")
				return "New Features & Enhancements (Added)"
			if (type == "fix")
				return "Bug Fixes (Fixed)"
			if (type == "refactor")
				return "Architectural & Interface Refactoring (Changed)"
			if (type == "doc" || type == "docs")
				return "Documentation (Changed)"
			if (type == "chore" || type == "build" || type == "ci")
				return "Internal Build System (Under the Hood)"
			return "Other Changes"
		}

		BEGIN {
			FS = "\t"
			n_order = 0
			order[++n_order] = "New Features & Enhancements (Added)"
			order[++n_order] = "Bug Fixes (Fixed)"
			order[++n_order] = "Architectural & Interface Refactoring (Changed)"
			order[++n_order] = "Documentation (Changed)"
			order[++n_order] = "Internal Build System (Under the Hood)"
			order[++n_order] = "Other Changes"
		}

		{
			subject = trim($1)
			refs = ""
			for (i = 2; i <= NF; i++)
				refs = refs (i > 2 ? " " : "") $i
			refs = extract_refs(refs)

			if (subject == "")
				next
			if (subject ~ /^Merge (pull request|branch|remote-tracking)/)
				next
			if (index(subject, release_prefix) == 1)
				next

			description = subject
			type = ""
			if (match(subject, /^[A-Za-z]+/)) {
				word = tolower(substr(subject, 1, RLENGTH))
				rest = substr(subject, RLENGTH + 1)
				if (rest ~ /^(\([^)]*\))?!?:[[:space:]]/) {
					type = word
					sub(/^(\([^)]*\))?!?:[[:space:]]+/, "", rest)
					description = rest
				}
			}

			if (refs == "")
				refs = extract_refs(description)
			sub(/[[:space:]]*\(#[0-9]+([[:space:]]*,[[:space:]]*#[0-9]+)*\)[[:space:]]*$/, "", description)
			description = trim(description)
			sub(/\.+$/, "", description)
			description = capitalize(description)
			if (description == "")
				next

			line = "* " description
			if (refs != "")
				line = line " (" refs ")"
			line = line "."
			if (line in duplicated)
				next
			duplicated[line] = 1

			section = section_for(type)
			count[section]++
			items[section, count[section]] = line
		}

		END {
			body = ""
			for (i = 1; i <= n_order; i++) {
				section = order[i]
				if (count[section] == 0)
					continue
				body = body "## " section "\n\n"
				for (j = 1; j <= count[section]; j++)
					body = body items[section, j] "\n"
				body = body "\n---\n\n"
			}
			if (body == "")
				exit 1
			printf "%s %s\n\n%s", title, tag, body
		}
	'
}

# Writes the block in the first argument into CHANGELOG_FILE: replaces an
# existing entry for the same version or prepends a new one.
apply_block()
{
	local block_file="$1"
	local header="$2"
	local out="$WORK_DIR/CHANGELOG.md.new"

	if [ ! -f "$CHANGELOG_FILE" ]; then
		cat -- "$block_file" > "$CHANGELOG_FILE"
		return 0
	fi

	if grep -qxF -- "$header" "$CHANGELOG_FILE"; then
		awk -v header="$header" -v blockfile="$block_file" '
			BEGIN {
				block = ""
				while ((getline line < blockfile) > 0)
					block = block line "\n"
				close(blockfile)
			}
			{
				if (!found && $0 == header) {
					found = 1
					replacing = 1
					printf "%s", block
					next
				}
				if (replacing) {
					if ($0 ~ /^---[[:space:]]*$/) {
						replacing = 0
						skipping = 1
						next
					}
					if ($0 ~ /^# Changelog - StructBX/) {
						replacing = 0
					} else {
						next
					}
				}
				if (skipping) {
					if ($0 ~ /^[[:space:]]*$/)
						next
					skipping = 0
				}
				print
			}
		' "$CHANGELOG_FILE" > "$out"
	else
		cat -- "$block_file" "$CHANGELOG_FILE" > "$out"
	fi

	cat -- "$out" > "$CHANGELOG_FILE"
}

cmd_changelog()
{
	local version=""
	local dry_run=0
	local arg

	for arg in "$@"; do
		case "$arg" in
			--dry-run)
				dry_run=1
				;;
			-*)
				die "unknown option '$arg'"
				;;
			*)
				[ -z "$version" ] || die "unexpected argument '$arg'"
				version="$arg"
				;;
		esac
	done

	[ -n "$version" ] || die "VERSION is required. Usage: make changelog VERSION=0.3.0"
	validate_version "$version"

	local tag="v$version"
	local header="$CHANGELOG_TITLE $tag"
	local previous
	local count

	previous="$(previous_ref)"
	count="$(git rev-list --count "$previous..HEAD")"
	if [ "$count" -eq 0 ]; then
		warn "no commits since $previous"
		return 0
	fi

	local block
	if ! block="$(collect_records "$previous..HEAD" | render_changelog "$tag")"; then
		die "no changelog entry could be built from the commits since $previous"
	fi

	printf 'New version:  %s\n' "$tag"
	printf 'Previous tag: %s\n' "$previous"
	printf 'Commits:      %s\n\n' "$count"

	if [ "$dry_run" -eq 1 ]; then
		printf '%s\n\n' "$block"
		return 0
	fi

	local block_file="$WORK_DIR/entry.md"
	local backup="$WORK_DIR/CHANGELOG.md.orig"

	printf '%s\n\n' "$block" > "$block_file"
	if [ -f "$CHANGELOG_FILE" ]; then
		cp -- "$CHANGELOG_FILE" "$backup"
	else
		: > "$backup"
	fi
	apply_block "$block_file" "$header"

	if cmp -s -- "$backup" "$CHANGELOG_FILE"; then
		printf 'Info: %s already contains the %s entry\n' "$CHANGELOG_FILE" "$tag"
		return 0
	fi

	printf 'Updated %s with the %s entry\n\n' "$CHANGELOG_FILE" "$tag"
	printf 'Next steps:\n'
	printf '  Review the draft:  git diff %s\n' "$CHANGELOG_FILE"
	printf '  Create the tag:    make release-tag VERSION=%s\n' "$version"
}

cmd_tag()
{
	local version=""
	local assume_yes=0
	local arg

	for arg in "$@"; do
		case "$arg" in
			--yes)
				assume_yes=1
				;;
			-*)
				die "unknown option '$arg'"
				;;
			*)
				[ -z "$version" ] || die "unexpected argument '$arg'"
				version="$arg"
				;;
		esac
	done

	[ -n "$version" ] || die "VERSION is required. Usage: make release-tag VERSION=0.3.0"
	validate_version "$version"

	local tag="v$version"
	local header="$CHANGELOG_TITLE $tag"
	local previous
	local count

	if git rev-parse --verify --quiet "refs/tags/$tag" >/dev/null; then
		die "tag '$tag' already exists"
	fi

	if ! grep -qxF -- "$header" "$CHANGELOG_FILE"; then
		die "$CHANGELOG_FILE has no entry for $tag. Run: make changelog VERSION=$version"
	fi

	previous="$(previous_ref)"
	count="$(git rev-list --count "$previous..HEAD")"
	if [ "$count" -eq 0 ]; then
		warn "no commits since $previous"
		return 0
	fi

	printf 'New version:  %s\n' "$tag"
	printf 'Previous tag: %s\n' "$previous"
	printf 'Commits:      %s\n\n' "$count"
	git log "$previous..HEAD" --oneline --reverse
	printf '\n'

	local others
	others="$(git status --porcelain | awk -v file="$CHANGELOG_FILE" '$2 != file { print "  " $0 }')"
	if [ -n "$others" ]; then
		warn "the working tree has other uncommitted changes; only $CHANGELOG_FILE will be committed"
		printf '%s\n' "$others" >&2
	fi

	if [ "$assume_yes" -eq 0 ]; then
		printf 'Continue with release? (y/N) '
		read -r reply
		case "$reply" in
			y|Y)
				;;
			*)
				printf 'Release cancelled.\n'
				return 0
				;;
		esac
	fi

	if git diff --quiet -- "$CHANGELOG_FILE" && git diff --cached --quiet -- "$CHANGELOG_FILE"; then
		printf 'Info: %s is already committed\n' "$CHANGELOG_FILE"
	else
		git add -- "$CHANGELOG_FILE"
		git commit -m "$RELEASE_COMMIT_PREFIX $tag" -- "$CHANGELOG_FILE"
	fi

	git tag -a "$tag" -m "Release $tag"

	printf '\nRelease %s created.\n' "$tag"
	printf 'Next steps:\n'
	printf '  git push origin %s\n' "$(git rev-parse --abbrev-ref HEAD)"
	printf '  git push origin %s\n' "$tag"
}

main()
{
	if [ "$#" -eq 0 ]; then
		usage >&2
		exit 1
	fi

	git rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "not inside a git repository"
	cd "$(git rev-parse --show-toplevel)"

	local command="$1"
	shift

	case "$command" in
		changelog)
			cmd_changelog "$@"
			;;
		tag)
			cmd_tag "$@"
			;;
		-h|--help|help)
			usage
			;;
		*)
			usage >&2
			die "unknown command '$command'"
			;;
	esac
}

main "$@"
