# Releasing StructBX

Quick reference for publishing a new version. The short version:

> one issue → commits on `dev` → one tag `vX.Y.Z` → **publish a GitHub Release** → CI does the rest.

Pushing the tag alone publishes nothing. Publishing the Release is the switch that
builds the binary, uploads the assets and publishes the Docker image.

## 0. Pre-flight

- `make dev` and `make release` build cleanly on your machine.
- Every commit subject follows the convention, otherwise it lands in *Other Changes*
  in the changelog: `feat:`, `fix:`, `refactor:`, `doc:`, `chore:`.
- Issue references go in a `Rel: #123` body line. `release.sh` reads that line first
  and falls back to a `#123` token in the subject.
- `dev` is up to date and the working tree has no unrelated changes.

Release tags always use the `v` prefix and only the patch version moves:
`v0.3.2` → `v0.3.3`. `release.sh` rejects anything that is not `X.Y.Z`, `docker.yml`
derives the image tags from the same string with `type=semver`, and
`cmake/version.cmake` embeds it in the binary through `git describe --tags`.

## 1. Generate the changelog

```sh
make changelog VERSION=0.3.3 DRY_RUN=1    # print the draft, write nothing
```

When the draft looks right, write it:

```sh
make changelog VERSION=0.3.3
git diff CHANGELOG.md                      # review and reword if needed
```

`make changelog` only edits `CHANGELOG.md`. `make release-tag` refuses to run unless
`CHANGELOG.md` already contains the `# Changelog - StructBX v0.3.3` header, so this
step cannot be skipped.

## 2. Create the tag

```sh
make release-tag VERSION=0.3.3             # add ASSUME_YES=1 to skip the prompt
```

This commits `CHANGELOG.md` as `chore: update CHANGELOG.md for v0.3.3` and creates the
annotated tag `v0.3.3`. **Nothing is published yet**, and `release.sh` does not push:
it prints the two commands for you to run.

## 3. Push the branch and the tag

```sh
git push origin dev
git push origin v0.3.3
```

Still nothing is published. A pushed tag does not trigger any workflow.

## 4. Publish the GitHub Release

```sh
gh release create v0.3.3 --draft --title "StructBX v0.3.3" --generate-notes
# or: gh release create v0.3.3 --draft --title "StructBX v0.3.3" --notes-file <(...)
# then publish it from the web UI, or:
gh release edit v0.3.3 --draft=false
```

**Publishing is the trigger.** A draft Release does not start anything.

## What CI does after you publish

| Workflow | Trigger | Produces | Typical time |
|----------|---------|----------|--------------|
| `Build StructBX` (`cmake.yml`) | `release: published` | Static binary + web tarball as run artifacts | 10-60 min (cold Conan cache: the upper end) |
| `Upload StructBX Release Assets` (`release.yml`) | `workflow_run` of *Build StructBX*, only when it succeeded and was started by a Release | Attaches the assets to the Release | < 1 min |
| `Publish StructBX Docker image` (`docker.yml`) | `release: published` | `ghcr.io/nebulacsf/structbx:X.Y.Z` and `:latest`, signed with cosign | 5-15 min |

`docker.yml` and `cmake.yml` start in parallel. `release.yml` waits for
`cmake.yml` to finish, because the assets it uploads are the artifacts of that run.

Asset names are part of the public contract — `install.sh` resolves them by name:

- `structbx-server-linux-amd64`
- `structbx-web.tar.gz`
- `install.sh`
- `LICENSE`

`install.sh` resolves `structbx-server-${OS}-${ARCH}` and `structbx-web.tar.gz` from
`releases/download/<tag>/`, so renaming an asset breaks the installer silently.

## 5. Verify

```sh
# The four assets must be listed
gh release view v0.3.3 --json assets --jq '.assets[].name'

# The installer endpoint answers again
curl -fsSL https://github.com/nebulacsf/structbx/releases/latest/download/install.sh | head -1

# Both image tags exist and are signed
docker manifest inspect ghcr.io/nebulacsf/structbx:0.3.3 > /dev/null && echo ok
docker pull ghcr.io/nebulacsf/structbx:latest
docker run --rm --entrypoint /usr/bin/structbx-server ghcr.io/nebulacsf/structbx:latest --version
```

`docker run … --version` doubles as the container health check command, so a green
result means the image is not going to sit in `unhealthy`.

## Things that commonly go wrong

- **The Release is live but has no assets yet.** Expected while `cmake.yml` runs. On a
  cold Conan cache this window lasts up to an hour, and during it
  `releases/latest/download/…` returns 404, so `curl … | sh` fails. Wait for the run.
- **`Build StructBX` failed.** `release.yml` will not run at all, because it requires
  `conclusion == 'success'`. Fix the build, then use *Re-run jobs* on the same run —
  it re-emits the artifacts and `release.yml` picks them up.
- **The build succeeded but the upload failed.** Upload manually, from a clean checkout
  of the tag:
  ```sh
  gh release upload v0.3.3 structbx-server-linux-amd64 structbx-web.tar.gz install.sh LICENSE --clobber
  ```
- **The Docker image is missing or the tags point to the wrong build.** Check the
  `docker.yml` run for the same Release. `Publish StructBX Docker image` runs once per
  Release; a manual `workflow_dispatch` from a branch publishes only a `sha-…` tag, by
  design, so it never overwrites `:latest`.
- **The package is private.** `docker pull` from the README then fails with an auth
  error. Set the `structbx` package visibility to public in the repository's Packages
  settings.
- **Nothing triggers at all.** Draft Releases do not trigger workflows, and neither
  does a pushed tag. Only publishing the Release does.
