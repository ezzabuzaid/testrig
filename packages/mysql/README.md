# @testrig/mysql

An empty MySQL or MariaDB database for each test in `node:test`. The server runs in a Docker container that the test processes share, and each test gets a database of its own on it. The disposal of the database drops it, also when the test fails.

The words in these documents have one meaning each. See the glossary in [CONTEXT.md](./CONTEXT.md).

## Use it

The package has one entry for each server. An entry loads only its own driver, so install the driver of the entry that you use:

| Import                   | Gives                    | Driver to install        |
| ------------------------ | ------------------------ | ------------------------ |
| `@testrig/mysql`         | `Mysql`, `mysqlPool`     | `mysql2` 3.26 or later   |
| `@testrig/mysql/mariadb` | `Mariadb`, `mariadbPool` | `mariadb` 3.5.4 or later |

### MySQL

```sh
npm install --save-dev @testrig/mysql mysql2
```

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { RowDataPacket } from 'mysql2/promise';

import { Mysql } from '@testrig/mysql';

const mysql = new Mysql({ environment: process.env });

test('counts the items', async (t) => {
  await using database = await mysql.database({ signal: t.signal });
  const pool = database.pool({ connectionLimit: 2 });
  await pool.query('CREATE TABLE item (id int)');
  await pool.query('INSERT INTO item VALUES (1), (2)');

  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT COUNT(*) AS n FROM item',
  );

  assert.equal(rows[0]?.['n'], 2);
});
```

### MariaDB

```sh
npm install --save-dev @testrig/mysql mariadb
```

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Mariadb } from '@testrig/mysql/mariadb';

const mariadb = new Mariadb({ environment: process.env });

test('stores an item', async (t) => {
  await using database = await mariadb.database({ signal: t.signal });
  const pool = database.pool({ connectionLimit: 2 });
  await pool.query('CREATE TABLE item (name text)');
  await pool.query('INSERT INTO item VALUES (?)', ['lamp']);

  const rows = await pool.query('SELECT name FROM item');

  assert.equal(rows[0].name, 'lamp');
});
```

Use `Mariadb` for each image of MariaDB: MariaDB 11 and later have no `mysql` client, which `Mysql` runs in the container.

### The engine and the limit

The test needs a Docker engine that runs. The `environment` selects the engine, as the Docker CLI does. The README of [`@testrig/containers`](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/README.md) tells how to select an engine, how the processes share a server, and [what goes when a test process ends](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/README.md#what-goes-when-a-test-process-ends).

Pass `t.signal`, and give the runner a limit that also covers the pull of the image and the start of the server:

```sh
node --test --test-timeout=300000
```

Then a call that waits on a slow engine rejects at the limit with the reason of the signal, and leaves no database or dedicated server of its own.

## Select the database

| Call                   | Gives                                                                        | Its disposal        |
| ---------------------- | ---------------------------------------------------------------------------- | ------------------- |
| `database({ signal })` | An empty database with a random name on a shared server.                     | Drops the database. |
| `start({ signal })`    | A dedicated server for this test. Its database is empty, and is named `app`. | Removes the server. |

Each gives the same handle: `connectionString`, `host`, `port`, `user`, `password`, `database`, `image`, `containerId`, `pool()`, `query()` and `cleanup()`. `cleanup()` does the same as the disposal. The user is always `root`.

When a test process is killed before the disposal, the reaper of the process drops the database.

## Set the server

| Option        | Default                      | What it sets                                                                    |
| ------------- | ---------------------------- | ------------------------------------------------------------------------------- |
| `environment` | none, it is required         | The environment that selects the engine, such as `process.env`.                 |
| `image`       | `mysql:lts` or `mariadb:lts` | The image of the server.                                                        |
| `password`    | `testpassword`               | The password of `root`.                                                         |
| `database`    | `app`                        | The name of the database of `start()`. `database()` always makes a random name. |
| `labels`      | none                         | More labels for the container.                                                  |

Two objects of one class with the same `image`, `password` and `labels` use the same shared server, also in two processes. Another value gives another server.

The data directory of a server is in memory, on a tmpfs. All the databases of a shared server share these limits:

| Limit               | Value                                                             |
| ------------------- | ----------------------------------------------------------------- |
| Data directory      | An eighth of the memory of the engine, and at least 512 MiB.      |
| `--max-connections` | One for each 4 MiB of an eighth of that memory, and at least 151. |

An engine with 64 GB of memory gives 1932 connections. The container has no memory limit.

## Take a pool from the database

`database.pool(options)` gives a pool that the handle owns: a pool of `mysql2/promise`, or a pool of `mariadb`. Give the pool to the code under test, not the connection string. Then the disposal ends the pool before it drops the database.

The options are those of the driver, without `database`, `user` and `password`, and for `mysql2` without `uri`. The handle sets these, so a pool of a handle is always a pool of its database. To send a pool through a proxy, such as one of [`@testrig/chaos`](https://www.npmjs.com/package/@testrig/chaos), give the `host` and the `port` of the proxy.

The pool has no `end()`, and `await using pool = database.pool()` does not compile: only the disposal of the handle ends it. The disposal does these steps:

1. `pool()` throws from now on.
2. It ends each connection that is still checked out.
3. It ends each pool, and waits until its connections have closed.
4. It drops the database. For `start()`, it removes the server.
5. If step 2 ended a connection, it rejects with the number of those connections.

The disposal does not wait for the test to release a connection. `await using` disposes in reverse order, so each scope that the test opened after the database has closed before. A connection that is still checked out then is a leak: a store that did not release it, or work that the test did not await. A connection that the test destroyed itself is not a leak.

For `mysql2`, step 2 destroys the connection. The server then ends a session that waits for a lock of `GET_LOCK` after about 1 s, and one in `SLEEP()` after up to 5 s. For `mariadb`, step 2 sends `KILL CONNECTION` on a connection of its own.

A child process or a worker thread cannot take a pool of the handle. Give it `connectionString`. Declare the handle of the child after the database, so the child ends before the drop.

## Connect with a client of your own

`connectionString` has the options that the driver needs:

```text
mysql://root:testpassword@127.0.0.1:51092/test_3c189589fef044f08ba3194b9103ae1d?allowPublicKeyRetrieval=true
mariadb://root:testpassword@127.0.0.1:51096/test_fb5e7e4edb3449f9a8e0bf5b9258e0f0?connectTimeout=10000
```

- **`mysql2` must ask the server for its public key.** It refuses this by default on a connection without TLS. The package allows it, because the server runs only for the tests and holds no real data. A pool that you make from `host`, `port`, `user` and `password` must set `allowPublicKeyRetrieval: true` too.
- **`mariadb` gets 10 s to connect.** Its default is 1 s for the whole handshake, which can be too short for an engine on another machine. The pools of the package have the same limit. A `connectTimeout` in the options of a pool wins.
- **The scheme of MariaDB is `mariadb://`.** The `mariadb` driver accepts no other.

## Run SQL without a driver

`database.query(sql)` runs the client of the image in the container, and gives the rows. Use it for a simple fact:

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Mysql } from '@testrig/mysql';

const mysql = new Mysql({ environment: process.env });

test('the item has no owner', async (t) => {
  await using database = await mysql.database({ signal: t.signal });
  await database.query('CREATE TABLE item (id int, owner text)');
  await database.query('INSERT INTO item (id) VALUES (1)');

  const rows = await database.query('SELECT id, owner FROM item');

  assert.deepEqual(rows, [{ id: '1', owner: null }]);
});
```

Each value is text, or `null`. The text `NULL` and an empty text in the last column are also `null`, and a value that has a tab or a newline gives wrong rows. Read such values through a pool.

## Start a server for one test

A user, or a setting of `SET GLOBAL`, belongs to the server and not to a database. On a shared server, the other tests would see it. Use `start()` for such a test.

`mysqlPool(options)` and `mariadbPool(config)` give a pool that connects as another user. The disposal ends the pool, and rejects when it ended a connection that was still checked out.

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Mysql, mysqlPool } from '@testrig/mysql';

test('a reader cannot write', async (t) => {
  await using server = await new Mysql({
    environment: process.env,
  }).start({ signal: t.signal });
  const root = server.pool();
  await root.query('CREATE TABLE item (id int)');
  await root.query("CREATE USER reader IDENTIFIED BY 'secret'");
  await root.query('GRANT SELECT ON item TO reader');
  await using reader = mysqlPool({
    host: server.host,
    port: server.port,
    database: server.database,
    user: 'reader',
    password: 'secret',
  });

  const write = reader.pool.query('INSERT INTO item VALUES (1)');

  await assert.rejects(write, { code: 'ER_TABLEACCESS_DENIED_ERROR' });
});
```

## Errors

| Error                                                              | When                                                                                                                                      |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `The disposal destroyed 1 connection of a pool of this database …` | A connection was still checked out at the disposal. The database is dropped. `mysqlPool` and `mariadbPool` say `of a pool`.               |
| `The disposal of this database has started.`                       | `pool()` was called during or after the disposal.                                                                                         |
| `mysql exited with 1: …`, or `mariadb exited with 1: …`            | A statement of `query()` failed. The message has the output of the client.                                                                |
| `signal.reason`                                                    | The signal of the call aborted.                                                                                                           |
| `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` of `mysql2`                     | A client of your own does not set `allowPublicKeyRetrieval`. See [Connect with a client of your own](#connect-with-a-client-of-your-own). |
| `Too many connections` of the server (`1040`)                      | The pools of all the tests on the server need more than `--max-connections`.                                                              |
| `Cannot find package 'mysql2'`, or `'mariadb'`                     | The driver of the entry is not installed.                                                                                                 |

A server that does not start rejects with [an error of `@testrig/containers`](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/README.md#errors). The server has 90 s to become ready.

## What the package does not do

- **It runs no migrations.** Your code builds the schema in the test.
- **It has no templates.** Each database starts empty. Only `@testrig/postgres` clones a database.
- **It does not isolate what belongs to the server**, such as users. Use `start()`.
- **It does not skip a test.** Without an engine, the test fails.

## The same concepts in other systems

| Concept            | Other systems                                                                                                                                                                                              |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A dedicated server | Testcontainers: [`MySqlContainer`](https://node.testcontainers.org/modules/mysql/) and [`MariaDbContainer`](https://node.testcontainers.org/modules/mariadb/). A test that needs isolation starts its own. |
| `query(sql)`       | `executeQuery` of `MySqlContainer`. It also runs the client in the container, and gives the output as one text.                                                                                            |

## API

```ts
// DatabaseOptions and Database are types of @testrig/containers/databases, shown
// here in full. CancelOptions ({ signal?: AbortSignal }) is a type of
// @zukhruf/docker.

export interface DatabaseOptions {
  /** The environment of this process, such as `process.env`: it selects the engine. */
  environment: Environment;
  image?: string;
  password?: string;
  /** The name of the database of `start()`. */
  database?: string;
  labels?: Record<string, string>;
}

/** The handle of both servers. */
export interface MysqlFamilyDatabase<
  Pool,
  PoolOptions,
> extends AsyncDisposable {
  connectionString: string;
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  image: string;
  containerId: string;
  /** A pool of this database. The disposal ends it before the drop. */
  pool(options?: PoolOptions): Pool;
  /** Runs the SQL with the client in the container. */
  query: (sql: string) => Promise<Record<string, string | null>[]>;
  /** Does the same as the disposal. */
  cleanup: () => Promise<void>;
}
```

`@testrig/mysql`, where `mysql` is `mysql2/promise`:

```ts
export type MysqlOptions = DatabaseOptions;

export declare class Mysql {
  constructor(options: MysqlOptions);
  /** An empty database on the shared server. */
  database(cancel?: CancelOptions): Promise<MysqlDatabase>;
  /** A dedicated server. The handle owns its container. */
  start(cancel?: CancelOptions): Promise<MysqlDatabase>;
}

export type MysqlDatabase = MysqlFamilyDatabase<MysqlPool, MysqlPoolOptions>;

export type MysqlPool = Omit<
  mysql.Pool,
  'end' | 'pool' | typeof Symbol.asyncDispose
>;

export type MysqlPoolOptions = Omit<
  mysql.PoolOptions,
  'uri' | 'database' | 'user' | 'password'
>;

/** A pool for a connection that no handle gives, such as one of another user. */
export declare function mysqlPool(
  options: mysql.PoolOptions,
): AsyncDisposable & { readonly pool: MysqlPool };
```

`@testrig/mysql/mariadb`, where `Pool` and `PoolConfig` are types of `mariadb`:

```ts
export type MariadbOptions = DatabaseOptions;

export declare class Mariadb {
  constructor(options: MariadbOptions);
  /** An empty database on the shared server. */
  database(cancel?: CancelOptions): Promise<MariadbDatabase>;
  /** A dedicated server. The handle owns its container. */
  start(cancel?: CancelOptions): Promise<MariadbDatabase>;
}

export type MariadbDatabase = MysqlFamilyDatabase<
  MariadbPool,
  MariadbPoolOptions
>;

export type MariadbPool = Omit<Pool, 'end' | typeof Symbol.asyncDispose>;

export type MariadbPoolOptions = Omit<
  PoolConfig,
  'database' | 'user' | 'password'
>;

/** A pool for a connection that no handle gives, such as one of another user. */
export declare function mariadbPool(
  config: PoolConfig,
): AsyncDisposable & { readonly pool: MariadbPool };
```

Both classes extend `MysqlFamilyServer`. Each entry exports it as a type, with the other types that its declarations use. A test does not need them.

## Documentation

These decisions of `@testrig/containers` hold for this package:

- [ADR 0026](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/docs/adr/0026-a-database-handle-owns-its-pools-and-its-disposal-ends-them-before-it-drops-the-database.md): a database handle owns its pools, and its disposal ends them before it drops the database.
- [ADR 0042](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/docs/adr/0042-a-database-server-takes-the-connections-that-an-eighth-of-the-engines-memory-holds-and-sql-server-gets-the-memory-of-its-default-workers.md): a database server takes the connections that an eighth of the engine's memory holds.
