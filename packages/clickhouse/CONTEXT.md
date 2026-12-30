# ClickHouse

A ClickHouse server for one test, in a Docker container. The package owns the start, the wait until ready and the removal. The image, the tables and the client belong to the test.

The words engine, wait strategy, startup time limit, owner and reaper have the meaning that they have in the glossary of [`@testrig/containers`](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/CONTEXT.md).

## Language

**Dedicated server**:
A ClickHouse server that one handle owns. `start()` gives it, and its disposal removes its container. Its users and its functions are of this server only.
_Avoid_: Shared server (this package has none), instance

**Handle**:
What `start()` gives: the address of the server, its container and its disposal.
_Avoid_: Connection, client (the test makes its own)

**HTTP interface**:
Port 8123 of ClickHouse, which takes a query as an HTTP request. It is the one port that the engine publishes.
_Avoid_: Native protocol (port 9000, which is not published)

**Ready**:
The state in which the server answers `SELECT 1` in its container.
_Avoid_: Started (the container runs, but the server can still refuse a query), healthy (Docker's word for the status of a HEALTHCHECK)
