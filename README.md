[![banner](docs/images/banner.webp)][homepage]
[![C++17](docs/images/badge-C++17.svg)][compilers_versions]
[![License](docs/images/badge-license.svg)](LICENSE)
[![Platform](docs/images/badge-platform.svg)]()
[![Build](docs/images/badge-build.svg)]()
[![Build StructBX](https://github.com/nebulacsf/structbx/actions/workflows/cmake.yml/badge.svg)](https://github.com/nebulacsf/structbx/actions/workflows/cmake.yml)
[![Publish StructBX Docker image](https://github.com/nebulacsf/structbx/actions/workflows/docker.yml/badge.svg)](https://github.com/nebulacsf/structbx/actions/workflows/docker.yml)
[![Upload StructBX Release Assets](https://github.com/nebulacsf/structbx/actions/workflows/release.yml/badge.svg)](https://github.com/nebulacsf/structbx/actions/workflows/release.yml)

# StructBX

> StructBX: the No Code tool for building databases on MariaDB/MySQL.

StructBX is a **No Code** tool to create and manage **MariaDB/MySQL** databases directly from your browser. Define tables, columns, relations, forms and views through a visual interface — no SQL to write — and let a native **C++ engine** run the queries and handle the information efficiently.

## Why StructBX?

- **No Code model** — the database is built from the interface: tables, columns, relations and views, without writing DDL or SQL.
- **MariaDB/MySQL backend** — everything you create lives in a real relational database you fully own and can query with standard SQL.
- **Native C++ engine** — a compiled, self-contained binary executes the queries and the data handling instead of an interpreted runtime. This gives you:
  - **Performance** — starts in milliseconds, minimal RAM and CPU usage.
  - **Simplicity** — a single `structbx-server` binary. No runtime, no dependencies, no "extras" in production.
  - **Security** — reduced attack surface compared to interpreted stacks.
  - **Portability** — runs on any Linux x86_64 without additional software.

## Installation

### 1. Binary install (recommended)

```sh
curl -fsSL https://github.com/nebulacsf/structbx/releases/latest/download/install.sh | sh
```

Downloads the static binary and web assets from the latest GitHub release, then configures everything automatically.

> **Requirements:** A Linux x86_64 system with a running MariaDB/MySQL server.

### 2. Docker

```sh
docker pull ghcr.io/nebulacsf/structbx:latest
docker run -d --name structbx -p 3001:3001 ghcr.io/nebulacsf/structbx:latest
```

### 3. Build from source (developers)

```sh
git clone https://github.com/nebulacsf/structbx.git
cd structbx

# Install build dependencies (Debian/Ubuntu)
sudo apt install cmake g++ libpoco-dev libmariadb-dev libyaml-cpp-dev libssl-dev zlib1g-dev

# Build (all tasks are driven by the Makefile — see `make help`)
make release BUILD_STATIC=OFF

# Install
make install BUILD_DIR=build
```

## Quick start

After installation, edit the configuration file with your database credentials:

```sh
sudo nano /etc/structbx/properties.yaml
# Set db_host, db_port, db_name, db_user, db_password
```

Then start the server:

```sh
sudo structbx-server --db-init --config /etc/structbx/properties.yaml # to init the database schema
sudo structbx-server --config /etc/structbx/properties.yaml
```

`--db-init` is only for a brand new database. On an existing installation use
`sudo structbx-server --db-update --config /etc/structbx/properties.yaml` to apply the
pending schema patches; `install.sh` runs it automatically when it detects a previous
installation (a failed migration never aborts the install, the command is printed again
at the end so you can retry it).

Open `https://localhost:3001` in your browser.

## Screenshots

![Screenshot 1](docs/images/screenshot1.webp)
![Screenshot 2](docs/images/screenshot2.webp)

## Documentation

- [Overview](docs/OVERVIEW.md) — what StructBX is, how it is built and what it is not.
- [Releasing StructBX](docs/RELEASING.md) — the step-by-step release procedure.
- API reference and user guides are still work in progress.

## Contact

- **GitHub**: [@nebulacsf](https://github.com/nebulacsf/)

## License

This project is licensed under [Apache-2.0](http://www.apache.org/licenses/LICENSE-2.0) — see the [LICENSE](LICENSE) file for details.

[homepage]: https://nebulacsf.github.io/structbx/
[compilers_versions]: https://en.cppreference.com/w/cpp/compiler_support
