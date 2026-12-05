# Performance and memory footprint

This note describes how StructBX keeps its resident memory flat and how to verify it
on a deployment.

## Why the resident memory grew before

The server used to open a new MariaDB connection for every `Action`, rebuilt the whole
tree of endpoints on every request and buffered every downloaded file in memory. On top
of that, `max_threads` was set to `4096`, so a busy instance created thousands of worker
threads. Each thread makes the glibc allocator create its own arena, and those arenas
**never give their segments back to the operating system**, so the RSS climbed with every
page reload and stayed there.

## Settings

| Setting | Default | Meaning |
|---------|---------|---------|
| `max_threads` | `16` | Worker threads of the HTTP server. A connection with keep-alive holds one thread until the keep-alive timeout expires. |
| `max_queued` | `120` | Requests waiting for a free thread. Above `max_threads` the requests are queued, not rejected. |
| `max_keep_alive` | `15` | Keep-alive timeout in seconds. Lower values release the worker threads sooner. |
| `db_pool_min` | `2` | Sessions kept open in the database pool. |
| `db_pool_max` | `16` | Upper bound of open sessions. Keep it at or above `max_threads`. |
| `db_pool_idle_time` | `60` | Seconds before an idle pooled session is closed. |
| `malloc_arena_max` | `2` | Cap of the glibc malloc arenas. It is the main lever on the resident memory ceiling. |
| `debug` | `false` | Debug logging writes every action and every parameter to the log file. Enable it only while diagnosing. |

The environment variable `MALLOC_ARENA_MAX` takes precedence over the setting, so a
deployment can be tuned without touching the configuration file:

```
MALLOC_ARENA_MAX=2 ./structbx-server --config properties.yaml
```

The cap is applied with `mallopt(M_ARENA_MAX, ...)` at startup, before any thread is
created. This is deliberate: the release binary is statically linked, so interposing an
allocator with `LD_PRELOAD` (jemalloc, tcmalloc) does not work on it. On a libc without
`M_ARENA_MAX` support (musl) the call is a no-op and the server logs it in debug mode and
continues, it is never a fatal error.

## What changed in the code

- **Database session pool.** `Query::DatabaseManager` keeps a `Poco::Data::SessionPool`.
  `Action::Work_()` still calls `session_->close()`, but on a pooled session that returns
  the connection to the pool instead of closing the socket. `LAST_INSERT_ID()` remains
  correct because the same session is held for the whole `Work_()`.
- **Endpoint tree per thread.** `Functions::FunctionRegistry` builds the controllers once
  per worker thread and `(user, database)` pair, and resets the per-request state of every
  function and action on reuse (`ResetForRequest_`). The controllers are not rebuilt on
  every request anymore.
- **Streamed downloads.** `FileManager::DownloadFile_` copies the file with a fixed 64 KB
  buffer, so a download never allocates the size of the file. `FileResponse_` sends it with
  chunked transfer encoding, so the content length is not needed beforehand.
- **Temporary files.** `FileManager` tracks the files created by `handlePart` and removes
  the ones that were not moved to their final destination, which also fixes the orphan
  files that uploads used to leave in the temporary directory.
- **Sessions in memory.** `SessionsManager` drops the expired entries from its in-memory
  map, so a long uptime does not accumulate the sessions of every historical login.

## How to verify

1. Start the server and note the initial RSS and thread count:

   ```sh
   grep -E 'VmRSS|Threads' /proc/$(pgrep -f structbx-server)/status
   ```

2. Reload the frontend several times (20-30 reloads) and read the counters again. The
   RSS must reach a plateau instead of climbing on every reload, and `Threads` must stay
   below `max_threads` plus the fixed threads of the process.

3. Exercise concurrency:

   ```sh
   for i in $(seq 1 50); do curl -sk https://localhost:3001/api/general/instance/read & done; wait
   ```

   Above `max_threads` the extra requests wait in the queue: the symptom is latency, not
   an error.

4. Reuse check: log in with a user, open a table, log out and log in with another user.
   The second session must see its own data, which proves the per-thread endpoint tree is
   rebuilt when the `(user, database)` pair changes.

5. Database restart: restart MariaDB while the server keeps running. The pool discards
   the sessions that are no longer connected when they are returned, and the next request
   opens a new one. If a request fails right after the restart, retry it: the pool already
   purged the dead sessions.

## Notes for operators

- Keep `db_pool_max` at or below the MariaDB `max_connections` budget of the instance.
- Every backend request is served by one thread for its whole duration. A very slow query
  reduces the throughput of the whole instance, so keep `max_threads` sized to the real
  concurrency the instance needs.
- If the RSS ceiling is still above the expected value after these changes, measure with
  `MALLOC_ARENA_MAX=1` to separate allocator retention from real live memory.
