# Changelog - StructBX v0.7.1

## New Features & Enhancements (Added)

* Revalidate static web files at origin (#229).

---

# Changelog - StructBX v0.7.0

## New Features & Enhancements (Added)

* Export and import a database schema as a JSON document (#222).
* Import a schema inside an existing database with identifier (#222).
* Tabbed databases settings with cards (#222).
* Transfer a whole database as a .structbx bundle (#222).
* Add searchable select for import destinations (#222, #224).
* Add verification harness and test targets (#225).
* Add recoverable trash for schema and rows (#223).
* Add trash listings for columns and views (#223).
* Enforce unique names on schema objects (#223).

---

## Bug Fixes (Fixed)

* Harden transfer import and split settings cards (#222).
* Preserve temporal columns in transfers (#222).
* Consume flash messages on every page (#223).
* Order page boot and queue overlapping reads (#228).
* Repaint open pages without reloading (#224).

---

# Changelog - StructBX v0.6.2

## New Features & Enhancements (Added)

* Preview linked records from selection cells (#135).
* Register every endpoint declared in the code at startup (#200).
* Mirror the endpoints table from the code and store i18n keys in (#200).
* Enforce the database and table status as a real access lock (#195).
* Restore archived tables and databases (#195).
* Let API examples send names or identifiers (#220).
* Display instance version in the sidebar (#221).
* Highlight written rows and dedupe toasts (#155).

---

## Bug Fixes (Fixed)

* Show the username in linked record details (#135).

---

# Changelog - StructBX v0.6.1

## Bug Fixes (Fixed)

* Keep the resident memory flat under load (#219).

---

# Changelog - StructBX v0.6.0

## New Features & Enhancements (Added)

* Mark a view as the default view of a table (#207).
* Create missing columns from the data import and rebuild the import (#209).
* Phantom Column Migration (#75).
* Migrate column type changes through a phantom column (#75, #208, #210).
* Choose the source format of a date column change and add the (#75, #208, #212).
* Add per-column options menu to the table header (#215).
* Add searchable custom select for the column type (#211).
* Add database selector step to the login (#213).
* Manage the permissions of a group as a single batch matrix (#216).
* Duplicate selected records from the batch actions bar (#217).

---

## Bug Fixes (Fixed)

* Reuse the modify button wait state.

---

# Changelog - StructBX v0.5.0

## New Features & Enhancements (Added)

* Read linked tables from public forms without exposing them (#196).
* Keep the public form answers in the browser and block it with a (#196).
* Add API tab with snippets to table settings (#180).
* Resolve database from table and verify access (#186, #202).
* Set identifier on the modify modal (#158).
* Reconcile table rows in place instead of rebuilding the grid (#205).
* Add instance-wide favorites for tables and databases (#204).
* Add simple-selection column type with metadata options (#130).

---

## Bug Fixes (Fixed)

* Restore readable theme on public forms (#196).
* Add page parameter to read API example.
* Unify data table selection styling.

---

## Architectural & Interface Refactoring (Changed)

* Run the public form queries in process instead of proxying (#196).

---

## Documentation (Changed)

* Reposition StructBX as a No Code database builder on MariaDB/MySQL (#206).

---

## Internal Build System (Under the Hood)

* Streamline Function and Action request pipeline (#201).

---

# Changelog - StructBX v0.4.1

## Internal Build System (Under the Hood)

* Install Conan deps for release builds (#199).

---

# Changelog - StructBX v0.4.0

## New Features & Enhancements (Added)

* Improve main data table layout, row numbering and record counter (#166).
* Format dates, normalize imported decimals and auto-scroll on drag (#166).
* Refresh table settings, duplicate tables and add sidebar bulk (#166).
* Open duplicated table and flash its result (#189).
* Add per-table date format and copy views when duplicating a table (#170, #187, #189).
* Render the app shell as static HTML and load one controller per (#166).
* Redesign the home layout and split table settings into tabs (#166).
* Rebuild the settings forms on a card, grid and inline-edit layout (#166).

---

## Bug Fixes (Fixed)

* Allow color-only edits and refine table tools (#186).
* Render date columns with the table date format and the right icon (#170, #187).
* Keep sidebar nav items stacked in one column (#166).
* Portal custom select panel into modals (#166).
* Keep modal tab strip from clipping labels (#166).
* Pin batch actions bar to viewport bottom (#166).
* Run schema updates on existing installs.
* Repair the Docker, release and build workflows (#199).

---

## Architectural & Interface Refactoring (Changed)

* Rebuild modals, selects and feedback UI (#166).

---

## Internal Build System (Under the Hood)

* Update repository references to nebulacsf.

---

# Changelog - StructBX v0.3.2

## Architectural & Interface Refactoring (Changed)

* Replaced configurable `database_id_cookie_name` setting with a hardcoded `structbx-database` cookie, removing Base64 encoding/decoding of the cookie value (#181).

---

# Changelog - StructBX v0.3.1

## Bug Fixes (Fixed)

* Fixed **ambiguous column errors** on self-referencing selection joins by prefixing main-table columns with the table alias (#168).

---

# Changelog - StructBX v0.3.0

## New Features & Enhancements (Added)

* Added **git describe** to automatically derive version from tags (#144).
* Implemented **user delegation and system user support** for flexible access control (#146).
* Added **i18n system for backend error codes** to support multilingual error messaging (#153).

---

## Bug Fixes (Fixed)

* Fixed **timestamp handling** for Row-Level Security conditions (#145).
* Fixed **user type column** issues in display column resolution (#147).
* Fixed **user session methods** and RLS condition evaluation (#148).
* Fixed **session by id** retrieval (#151).
* Added **password validation** to prevent same password reuse (#152).
* Fixed **error codes synchronization** between backend and frontend (#154).

---

## Internal Build System (Under the Hood)

* Improved **RLS getter** logic and fixed RLS condition handling (#149).
* Updated **Conan dependencies** to latest versions (#150).
* Improved **database schema and queries** for better performance (#155).

---

# Changelog - StructBX v0.2.2

## Bug Fixes (Fixed)

* Fix Dockerfile and improve Github Actions (#143) (reopen).

---

# Changelog - StructBX v0.2.1

## Bug Fixes (Fixed)

* Fix Dockerfile and improve Github Actions (#143).

---

# Changelog - StructBX v0.2.0

## New Features & Enhancements (Added)

* **Security & Access Control:**
* Implemented a complete **Row-Level Security (RLS) system** to restrict data access at the row level based on user permissions and ownership (#129).

* **Data Management & Columns:**
* Added **mass editing and deletion** capabilities for efficient batch operations on table records (#58).
* Introduced a **Main column** concept for each table, serving as the primary identifying field (#92).
* Added an **enum Column Type** to allow constrained value selection from a predefined list (#36).
* Implemented **Setup Default View and Display Column** configuration to control which column is shown by default in linked contexts (#111).
* Allowed using either the record **identifier or column name** when performing Add or Modify operations (#123).

* **Frontend Enhancements:**
* Improved **realtime updates** across the frontend for live data synchronization (#116).
* Added **dark/light themes** with dark as the default theme (#126).
* Enhanced UI with **detailed info** displays for better data visibility (#124).
* Improved **error notification** handling and presentation in the frontend (#125).
* Translated backend error messages to English and added **frontend i18n translations** for all error codes (#117).

* **Developer Workflow & Build:**
* Changed the build output to produce a **statically linked binary** for easier distribution and deployment (#118).
* Created a **DB initializer** module to automate database schema setup and seeding (#119).
* Added **descriptive names to Controller actions** for clearer API endpoint documentation and debugging (#120).
* Renamed `main.cpp` to a **top-level name** aligning with the project's identity (#115).

---

## Bug Fixes (Fixed)

* Fixed import errors that prevented proper module loading (#122).
* Fixed forms not reloading to their **default values** after operations (#131).
* Ensured the **first created column** is automatically set as the default display column (#132).
* Resolved **column redimensioning** issues in the table layout (#133).
* Set **`utf8mb4_unicode_ci`** as the default collation for database creation to support full Unicode (#136).
* Fixed **record modification** failures when a column is of type `user` (#137).
* Fixed errors when a linked column's **display column** (in the referenced table) is of type `user` or `current-user` (#138).
* Fixed foreign key configuration on linked columns to use **`UPDATE CASCADE`** and **`DELETE SET NULL`** (#139).
* Added validation to **prevent deletion of the last remaining items** in critical contexts (#140).
* Fixed **database deletion** logic to properly clean up all associated resources (#141).

---

## Internal Build System (Under the Hood)

* Upgraded the **build system** to support static linking workflows and the new DB initializer module (#118, #119).


---

# Changelog - StructBX v0.1.5

## New Features & Enhancements (Added)

* **Dynamic Headless API & Security:**
* Implemented an **API Key system**, allowing external software, mobile apps, or third-party integrations to securely connect and query data views (#107).

* **Data Layout & Discovery Engine:**
* Added a native **Dynamic Filter system** to allow runtime row isolation and on-the-fly query narrowing (#108).
* Implemented a specialized **Filters interpreter** (#90) and **Sorts interpreter** (#96) to translate user-defined UI constraints cleanly into backend actions.
* Added support for standard metadata record tracing by setting up `created-date` and `updated-date` column data types (#110).

* **Developer Workflow:**
* Integrated the **Continue AI Code Agent** configurations into the local VS Code workspace pipeline to accelerate backend and frontend code generation scaffolding (#98).

---

## Architectural & Interface Refactoring (Changed)

* **Web Interface Modernization (The JavaScript MVC Shift):**
* Successfully implemented a full **MVC (Model-View-Controller) architecture on the Web Interface**, establishing strict separation of concerns, modular files, and decoupled callbacks (#102, #106).
* Refactored the web frontend packaging lifecycle by transitioning to standard node module management, setting up explicit **npm dependencies** for the `web/` directory (#104).
* Established **universal classes** for JavaScript event orchestration across the interface DOM elements, standardizing interaction lifetimes (#93).

* **Data Normalization & Core Decoupling:**
* Optimized view loading pipelines to **make exactly one unified network request** to the target Table Identifier or View Identifier, vastly reducing API roundtripping overhead (#101).
* Simplified table column runtime initialization and structural layouts (#82).
* Migrated internal schema definitions to **stop using native database foreign keys**, handling structural metadata integrity directly via the C++ meta-model layer (#85).
* Upgraded core schemas to replace raw `id` fields with explicit, unified `identifier` metadata tracking fields (#97).
* Renamed system reference properties from `id_naf_user` to the cleaner, standardized `id_user` pattern (#63).
* Polished UI layout presentation pipelines and general **View Improvements** (#86).

---

## Bug Fixes (Fixed)

* Fixed structural resolution type issues regarding `user` and `current-user` column configurations, enforcing proper contextual mapping (#109).
* Resolved interpreter parsing discrepancies and general bug boundaries found during filter edge-case handling (#99).

---

## Internal Build System (Under the Hood)

* Implemented a native, robust **git/cmake based tag assignment system** to automatically bind release version metadata to binary compilation outputs (#79, #80, #91).

---

> **Note on Pull Requests & Merges:** This release consolidates the integration branches for multiple core feature sequences including Iss79, Iss86, Iss90, Iss97, and Iss102.


---

# Changelog - StructBX v0.1.4

## Issues closed

- Disable viewing of any module if you do not have read permissionen #9 
- Add color backgrounds to Fieldsenhancement #66
- Setup header color for data recordsenhancement #71
- Add intermediate permission to just read data for selects #72 
- Setup monorepo and Improve Build system #76 
- Setup organization image #10 
- Rename Main classes to Base #28
- Setup input data form #59
- Change table identifier to readonly and random 20 characters #62
- Add endpoint to read the permissions enabled to the current user #68
- Improve Data::Read to read specific records and delete Data::ReadSpecific #69 
- Add table permission to set if user can manage just his owned records #70 


---

# Changelog - StructBX v0.1.3

## Issues

- Configure data import from files #2
- Add functions controller to read and modify the instance logo #48
- Add custom file size verification to Files::FileManager #49
- Improve Error and Debug messages to can track issues easily #50
- Create Script Bash for Configuration and Installation of the Project #47
- Change CommonResponses to ResponseManager #51
- Change 'Forms' To 'Tables' #56
- Create views #52
- Add Doxygen documentation #57
- Information recharge without updating the page completely #54
- Change 'Spaces' to 'Databases' #60