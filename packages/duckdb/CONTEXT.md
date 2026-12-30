# DuckDB

A DuckDB database in memory that one test owns. The tables and the data belong to the test.

## Language

**Database**:
A DuckDB database in the memory of the process, which one test acquires and disposes.
_Avoid_: File, server

**Instance**:
The `DuckDBInstance` of `@duckdb/node-api` that holds a database. The package owns it, and the handle does not give it.
_Avoid_: Database (what the test uses)

**Handle**:
What `database()` returns: the connection to the database and its disposal.
_Avoid_: Connection (one part of the handle)

**Disposal**:
The end of a handle: it closes the connection, and then the instance. `await using` does it at the end of the scope, also when the test fails.
_Avoid_: Teardown
