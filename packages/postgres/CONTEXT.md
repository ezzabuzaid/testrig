# Postgres

A Postgres database that belongs to one test. The package owns the server, the name of the database, its pools and its drop. The schema and the rows belong to the test.

The words engine, handle, shared server, dedicated server, owner, reaper and undo step come from [`@testrig/containers`](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/CONTEXT.md). They have the same meaning here.

## Language

### Databases

**Database**:
An empty database with a random name on a shared server. `database()` creates it for one test, and the disposal of its handle drops it.
_Avoid_: Schema (a namespace inside a database), instance

**Data directory**:
The tmpfs mount of a server that holds its databases and its WAL. Its size sets the size of the WAL.
_Avoid_: Volume (a Docker volume outlives its container)

### Templates

**Template database**:
A database that a shared server holds for one key, and that each clone copies, as [Postgres names it](https://www.postgresql.org/docs/18/manage-ag-templatedbs.html). It takes no connection, and it goes with its server.
_Avoid_: Snapshot (in Testcontainers, a copy that replaces one database), golden database, seed database

**Key**:
The text that names everything that a build reads, such as a hash of the migration files. The same key on the same server, image and user gives the same template database.
_Avoid_: Name, version

**Build**:
The function of the test that fills an empty database, which then becomes the template database. It runs once for each server and key.
_Avoid_: Migration (one thing that a build can run), seed

**Clone**:
A database that `database()` of a template creates as a copy of the template database. One test owns it, and its disposal drops it.
_Avoid_: Copy, instance (the word of pgtestdb)

### Pools

**Pool**:
A `pg.Pool` that a handle or `postgresPool` gives. Its disposal ends it and waits until its clients have closed.
_Avoid_: Connection

**Client**:
One connection of a pool, as `pg` names it.
_Avoid_: Connection, session (the same connection as the server sees it)

**Leak**:
A client that is still checked out when the disposal of its pool starts. The disposal destroys it, and then rejects.
_Avoid_: Open client (an idle client is open too)
