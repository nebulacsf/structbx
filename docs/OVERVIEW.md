# StructBX Overview

This document is the canonical description of what StructBX is. Marketing copy,
documentation and UI strings across the repository must stay consistent with it.

## What StructBX is

StructBX is a **No Code tool for creating databases on MariaDB/MySQL**.

The database model — tables, columns, relations, forms and views — is defined
through a visual interface in the browser, without writing SQL or DDL. The result
is a normal relational database on MariaDB/MySQL that you own and can query with
standard SQL from any other application.

The queries and the data handling are executed by a **native C++ engine**: a
compiled, self-contained server instead of an interpreted runtime.

In one line:

> StructBX is a No Code database builder on MariaDB/MySQL, powered by a native C++ engine.

## How it is built

StructBX has three parts:

1. **The workspace (frontend)** — the browser interface where databases, tables,
   columns, relations, forms, views, filters and sorts are defined and where the
   records are managed.
2. **The C++ server** — a single compiled binary that validates the requests,
   translates the interface definitions into queries, applies the security and
   session rules and returns the results.
3. **The database (MariaDB/MySQL)** — the real storage. StructBX keeps its own
   metadata schema (kept up to date with `--db-update`) and creates the user
   tables inside the configured database.

The C++ engine is the implementation detail that makes the No Code model usable:
it is what turns an interface definition into an executed query without a
scripting layer in between.

## What it replaces

- **Writing SQL and DDL by hand** for the everyday data structures of an internal
  application: create the table, add a column, relate two tables, expose a filtered
  view.
- **Maintaining a separate interpreted stack** on top of the database just to give
  the team a data-entry and browsing surface.

StructBX covers both: the structure is defined without code, and the engine that
serves the queries is compiled and self-contained.

## Use cases

- **Internal catalogues** — inventories, products, suppliers, contacts.
- **Back-office** — operational records managed by a team that does not write SQL.
- **Data prototypes** — validate a data model quickly and keep it on a real
  MariaDB/MySQL database instead of a throwaway file.
- **Administrative panels** — filtered views and forms over existing data.

## What StructBX is not

- **It is not a spreadsheet.** There is no grid of free cells, no formulas, no
  cell-level model. StructBX works with a relational schema: typed columns,
  primary keys, relations between tables, forms and views. Do not describe it as
  "a spreadsheet" or "spreadsheet-like"; that metaphor does not match the product.
- **It is not an ORM.** It does not map objects of a host language to tables; it
  is an application that builds and serves the database itself.
- **It is not a generic SQL client.** It is not meant to run arbitrary SQL
  statements typed by the user; the database is created and managed through the
  interface, and the queries are produced by the engine.
- **It is not a No Code platform for building arbitrary applications.** The scope
  is data: databases, tables, columns, relations, forms, views, filters and sorts.

## Glossary

- **Database** — a MariaDB/MySQL database managed by StructBX.
- **Table** — a set of columns that stores records.
- **Column** — a typed field of a table; its type and options define what the table
  accepts.
- **Form** — the data-entry surface generated from a table and its columns.
- **View** — a saved presentation of a table with a specific set of filters, sorts
  and visible columns.
- **Filter** — a saved condition that narrows the records shown in a view.
- **Sort** — a saved ordering applied to the records shown in a view.
