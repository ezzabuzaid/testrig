# MySQL

A MySQL or MariaDB database that belongs to one test. The package owns the server, the name of the database, its pools and its drop. The schema and the rows belong to the test.

The words engine, handle, shared server, dedicated server, owner, reaper and undo step come from [`@testrig/containers`](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/CONTEXT.md). They have the same meaning here.

## Language

**MySQL family**:
MySQL and MariaDB: the two servers that speak the protocol of MySQL. Each has its own entry, its own driver and its own client.
_Avoid_: MySQL (for both servers)

**Entry**:
An import path of the package. `@testrig/mysql` is for MySQL, and `@testrig/mysql/mariadb` is for MariaDB.
_Avoid_: Area, module

**Driver**:
The npm package that connects a test to a server: `mysql2` or `mariadb`.
_Avoid_: Client (the program in the image)

**Client**:
The command-line program in the image of the server, `mysql` or `mariadb`. `query()` runs it in the container.
_Avoid_: Driver, connection

**Database**:
An empty database with a random name on a shared server. `database()` creates it for one test, and the disposal of its handle drops it.
_Avoid_: Schema (in MySQL, another word for a database), instance

**Pool**:
A pool of the driver that a handle, `mysqlPool` or `mariadbPool` gives. It has no `end()`: its owner ends it.
_Avoid_: Connection

**Connection**:
One member of a pool, as both drivers name it.
_Avoid_: Client, session (the same connection as the server sees it)

**Leak**:
A connection that is still checked out when the disposal of its pool starts. The disposal ends it, and then rejects.
_Avoid_: Open connection (an idle connection is open too)
