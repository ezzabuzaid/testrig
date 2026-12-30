# SQLite

A SQLite database that one test owns, and a write lock that another process holds. The tables and the data belong to the test.

## Language

**Database**:
A SQLite file in a temporary directory of its own, which one test acquires and disposes.
_Avoid_: Memory database (another process cannot open it)

**Handle**:
What `database()` returns: the path of the database, its connection and its disposal.
_Avoid_: Instance, connection (one part of the handle)

**Disposal**:
The end of a handle or of a write lock. `await using` does it at the end of the scope, also when the test fails.
_Avoid_: Teardown

**Write lock**:
The lock of SQLite that lets one connection write. Reads stay possible in the journal modes `delete` and `wal`. `BEGIN IMMEDIATE` takes it.
_Avoid_: Mutex

**Holder**:
The process that has the write lock for a test.
_Avoid_: Owner, worker

**Busy timeout**:
The time that a connection waits for a lock before its statement fails with `database is locked`. SQLite sets it with [`PRAGMA busy_timeout`](https://www.sqlite.org/pragma.html#pragma_busy_timeout).
_Avoid_: Lock duration (the time that the holder keeps the lock)
