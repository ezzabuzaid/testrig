# SQL Server

A SQL Server database for one test. The package owns the server, its image, the create and the drop of each database, and the logins. The schema, the grants and the client belong to the test.

The words engine, owner, reaper, undo step and startup time limit have the meaning that they have in the glossary of [`@testrig/containers`](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/CONTEXT.md).

## Language

### The server

**Shared server**:
The server that the test processes with the same options use at the same time. `database()` starts it when no process has one. It ends with its last user.
_Avoid_: Global server, singleton

**Dedicated server**:
A server that one handle owns. `start()` gives it, and its disposal removes it.
_Avoid_: Private server, own server

**Full-Text Search image**:
The one image of each server: SQL Server 2025 CU11 by digest, with the package `mssql-server-fts` of the same version. The fixture builds it on the engine, and its tag has the hash of its Dockerfile.
_Avoid_: FTS variant, custom image

**Emulation**:
An engine that runs the amd64 image of SQL Server on another architecture, such as an arm64 Mac. Microsoft does not support it. `SqlServer.emulation()` gives the reason, or `false`.
_Avoid_: Cross-platform

### The database

**Handle**:
What `database()` and `start()` give: the connection options of one database, `login()` and the disposal. It has no connection of its own for the test.
_Avoid_: Connection, pool (a pool belongs to a client)

**Stock**:
The empty databases that a shared server has ready. `database()` takes the oldest one with a rename. The process of each take fills the stock again in the background.
_Avoid_: Pool (the connections of a client), cache

**Take**:
To give a database of the stock the name of a test. When another session was first, the take tries the next database. When the stock is empty, it creates one.
_Avoid_: Checkout, lease

### The login

**Login**:
A login of the server that `login()` creates for one test, with a user of the same name in the database of the handle. It has no permission before the test grants one. Its disposal ends its sessions, then drops the user and the login.
_Avoid_: Account, read-only user (the grants of the test say what it can do)

**User**:
The principal in one database that a login connects as. A user that owns something, such as a schema, stays until the drop of its database.
_Avoid_: Login (it belongs to the server)
