# @testrig/postgres

An empty Postgres database for each test in `node:test`. The server runs in a Docker container that the test processes share, and each test gets a database of its own on it. The disposal of the database drops it, also when the test fails. A template holds a large schema once, and each test gets a clone of it.

The words in these documents have one meaning each. See the glossary in [CONTEXT.md](./CONTEXT.md).

## Use it

```sh
npm install --save-dev @testrig/postgres pg
```

With TypeScript, install `@types/pg` too.

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Postgres } from '@testrig/postgres';

const postgres = new Postgres({ environment: process.env });

test('counts the items', async (t) => {
  await using database = await postgres.database({ signal: t.signal });
  const pool = database.pool({ max: 2 });
  await pool.query('CREATE TABLE item (id int)');
  await pool.query('INSERT INTO item VALUES (1), (2)');

  const { rows } = await pool.query('SELECT count(*)::int AS n FROM item');

  assert.equal(rows[0].n, 2);
});
```

The test needs a Docker engine that runs. The `environment` selects the engine, as the Docker CLI does. The README of [`@testrig/containers`](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/README.md) tells how to select an engine, how the processes share a server, and [what goes when a test process ends](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/README.md#what-goes-when-a-test-process-ends).

Pass `t.signal`, and give the runner a limit that also covers the pull of the image and the start of the server:

```sh
node --test --test-timeout=300000
```

Then a call that waits on a slow engine rejects at the limit with the reason of the signal, and leaves no database or dedicated server of its own.

## Select the database

| Call                                   | Gives                                                                           | Its disposal        |
| -------------------------------------- | ------------------------------------------------------------------------------- | ------------------- |
| `database({ signal })`                 | An empty database with a random name on a shared server.                        | Drops the database. |
| `template({ key, build }).database(…)` | A clone of a template database on a shared server.                              | Drops the clone.    |
| `start({ signal })`                    | A dedicated server for this test. Its database is empty, and is named `testdb`. | Removes the server. |

Each gives the same handle: `connectionString`, `host`, `port`, `user`, `password`, `database`, `image`, `containerId`, `pool()` and `cleanup()`. `cleanup()` does the same as the disposal.

When a test process is killed before the disposal, the reaper of the process drops the database.

## Set the server

| Option        | Default              | What it sets                                                                                               |
| ------------- | -------------------- | ---------------------------------------------------------------------------------------------------------- |
| `environment` | none, it is required | The environment that selects the engine, such as `process.env`.                                            |
| `image`       | `postgres:18-alpine` | The image of the server.                                                                                   |
| `user`        | `postgres`           | The superuser of the server.                                                                               |
| `password`    | `testpassword`       | The password of that user.                                                                                 |
| `database`    | `testdb`             | The name of the database of `start()`. `database()` always makes a random name.                            |
| `labels`      | none                 | More labels for the container.                                                                             |
| `tmpFs`       | none                 | More tmpfs mounts, or another data directory. See [Change the data directory](#change-the-data-directory). |

Two `Postgres` objects with the same `image`, `user`, `password`, `labels` and `tmpFs` use the same shared server, also in two processes. Another value gives another server.

## Take a pool from the database

`database.pool(options)` gives a `pg.Pool` that the handle owns. Give the pool to the code under test, not the connection string. Then the disposal ends the pool before it drops the database, and no client gets the error of the drop.

The options are those of `pg`, without `connectionString`, `database`, `user` and `password`. The handle sets these, so a pool of a handle is always a pool of its database.

The disposal does these steps:

1. `pool()` throws from now on.
2. It ends each pool that the test did not end. The idle clients close.
3. It destroys each client that is still checked out, and waits until the socket of each client has closed.
4. It drops the database. For `start()`, it removes the server.
5. If it destroyed a client, it rejects with the number of clients that it destroyed.

The disposal does not wait for a client that is checked out. `await using` disposes in reverse order, so each scope that the test opened after the database has closed before. A client that is still checked out then is a leak: a store that did not release it, or work that the test did not await.

A child process or a worker thread cannot take a pool of the handle. Give it `connectionString`. Declare the handle of the child after the database, so the child ends before the drop.

## Clone each database from a template

A test whose schema is large spends most of its time on the migrations, because each `database()` starts empty. A template database holds the schema once, and each test gets a clone of it:

```ts
import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import { test } from 'node:test';

import { Postgres } from '@testrig/postgres';

// In a real suite: the text of the migration files.
const schema = `
  CREATE TABLE plan (name text PRIMARY KEY);
  INSERT INTO plan VALUES ('free'), ('team');
`;

const postgres = new Postgres({ environment: process.env });

const migrated = postgres.template({
  key: hash('sha256', schema),
  build: async (database) => {
    await database.pool().query(schema);
  },
});

test('a new database has the two plans', async (t) => {
  await using database = await migrated.database({ signal: t.signal });

  const { rows } = await database.pool().query('SELECT name FROM plan');

  assert.deepEqual(rows, [{ name: 'free' }, { name: 'team' }]);
});

test('a test can change its clone', async (t) => {
  await using database = await migrated.database({ signal: t.signal });

  const { rowCount } = await database.pool().query('DELETE FROM plan');

  assert.equal(rowCount, 2);
});
```

- **The first `database()` on a server builds the template.** It creates an empty database and calls `build` with its handle. Then it ends the pools of that handle and each other session of the database, because Postgres refuses to clone a database that has a session.
- **`key` names everything that `build` reads**, such as a hash of the migration files. A new key builds a new template, so a template is never stale. Another image or user also gives a new template.
- **One call builds, and the others wait.** The builder holds an advisory lock of the server during the build. The other calls, of this process and of other processes, wait for the lock and then clone the template.
- **A build that fails leaves no template.** `database()` rejects with the error of `build`, and the next call builds again. This is also so when the process dies during the build.
- **The signal does not stop a `build` that runs.** It ends each other wait of the call, also the wait for the lock.
- **A clone copies the files of the template.** A clone of a template of 78 MB took 29 ms on Postgres 18, and wrote no WAL. Postgres 17 and older also clone, with a slower copy ([ADR 0038](./docs/adr/0038-a-postgres-template-is-built-once-for-each-server-and-key-under-an-advisory-lock-and-each-database-of-it-is-a-file-copy-clone.md)).
- **A template lives as long as its shared server**, which ends with its last user. A run that overlaps with no other run builds the template again.
- **The templates take at most a quarter of the data directory.** After a build, `database()` drops the templates that were cloned least recently until the rest fits. It keeps the new one. The next `database()` of a dropped template builds it again.

The name of a template starts with `testrig_template_`. The table `testrig_templates` in the `postgres` database of the server has the time of the last clone of each.

`start()` takes no template: a dedicated server would build it for each test.

## Start a server for one test

A role, or a setting of `ALTER SYSTEM`, belongs to the server and not to a database. On a shared server, the other tests would see it. Use `start()` for such a test.

`postgresPool(config)` gives a pool that connects as another role. Its disposal ends the pool, and rejects when it destroyed a client that was still checked out.

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Postgres, postgresPool } from '@testrig/postgres';

test('a reader cannot write', async (t) => {
  await using server = await new Postgres({
    environment: process.env,
  }).start({ signal: t.signal });
  await server.pool().query(`
    CREATE TABLE item (id int);
    CREATE ROLE reader LOGIN PASSWORD 'secret';
    GRANT SELECT ON item TO reader;
  `);
  await using reader = postgresPool({
    host: server.host,
    port: server.port,
    database: server.database,
    user: 'reader',
    password: 'secret',
  });

  const write = reader.pool.query('INSERT INTO item VALUES (1)');

  await assert.rejects(write, { code: '42501' }); // insufficient_privilege
});
```

## Send a pool through a proxy

Give the host and the port of a proxy in the options of the pool. In this example, [`@testrig/chaos`](https://www.npmjs.com/package/@testrig/chaos) makes the network slow, and [`@zukhruf/net`](https://www.npmjs.com/package/@zukhruf/net) serves the proxy:

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Server, TcpEndpoint } from '@zukhruf/net';

import { Latency, Proxy } from '@testrig/chaos';
import { Postgres } from '@testrig/postgres';

const postgres = new Postgres({ environment: process.env });

test('a query fails when the answer is late', async (t) => {
  await using database = await postgres.database({ signal: t.signal });
  await using proxy = new Proxy(database, { clock: globalThis });
  await using hop = await new Server(proxy.forward, {
    allowHalfOpen: true,
  }).serve(new TcpEndpoint());
  const pool = database.pool({
    host: hop.address.address,
    port: hop.address.port,
    query_timeout: 500,
  });
  await pool.query('SELECT 1');
  using _slow = proxy.add(
    new Latency({ stream: 'downstream', latency: 5_000 }),
  );

  await assert.rejects(pool.query('SELECT 1'), /Query read timeout/);
});
```

Declare the proxy after the database. Its disposal then comes first, and its closed sockets end the clients that wait for an answer.

## Change the data directory

The data directory of a Postgres 18 server is in memory, on a tmpfs. All the databases of a shared server share these limits:

| Limit             | Value                                                             |
| ----------------- | ----------------------------------------------------------------- |
| Data directory    | An eighth of the memory of the engine, and at least 512 MiB.      |
| `max_wal_size`    | A quarter of the data directory.                                  |
| `max_connections` | One for each 8 MiB of an eighth of that memory, and at least 100. |

An engine with 64 GB of memory gives 966 connections. The container has no memory limit.

`tmpFs` maps a path in the container to the options of its tmpfs mount, as `HostConfig.Tmpfs` of the Engine API does. The path `/var/lib/postgresql` replaces the data directory:

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Postgres } from '@testrig/postgres';

test('the WAL gets a quarter of the disk', async (t) => {
  await using server = await new Postgres({
    environment: process.env,
    tmpFs: { '/var/lib/postgresql': 'rw,size=1g' },
  }).start({ signal: t.signal });

  const { rows } = await server.pool().query('SHOW max_wal_size');

  assert.deepEqual(rows, [{ max_wal_size: '256MB' }]);
});
```

`size=` is a number with an optional `k`, `m`, `g`, `t`, `p` or `e`. A mount with no `size=`, or with `size=0`, keeps the `max_wal_size` of Postgres. A path other than `/var/lib/postgresql` adds a mount and changes no limit.

The images of Postgres 17 and older keep the databases in a volume at `/var/lib/postgresql/data`, on the disk of the engine and not in memory. With such an image, give `tmpFs` that path to have them in memory. `max_wal_size` then keeps its value from the table.

## Errors

| Error                                                            | When                                                                                                      |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `The disposal destroyed 1 client of a pool of this database …`   | A client was still checked out at the disposal. The database is dropped. `postgresPool` says `of a pool`. |
| `The disposal of this database has started.`                     | `pool()` was called during or after the disposal.                                                         |
| `TypeError: The size=… of /var/lib/postgresql is not a number …` | The constructor got a `size=` that is not a number of bytes, such as `size=10%`.                          |
| `signal.reason`                                                  | The signal of the call aborted.                                                                           |
| The error of `build`                                             | `build` of a template threw.                                                                              |
| `sorry, too many clients already` of Postgres (`53300`)          | The pools of all the tests on the server need more than `max_connections`.                                |
| `No space left on device` of Postgres (`53100`)                  | The data directory is full.                                                                               |

A server that does not start rejects with [an error of `@testrig/containers`](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/README.md#errors). The server has 60 s to become ready.

## What the package does not do

- **It runs no migrations.** Your code builds the schema, in the test or in the `build` of a template.
- **It does not reset a database.** Each test takes a new one.
- **It does not isolate what belongs to the server**, such as roles. Use `start()`.
- **It does not skip a test.** Without an engine, the test fails.

## The same concepts in other systems

| Concept                     | Other systems                                                                                                                                                                            |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Template database and clone | Postgres: [template databases](https://www.postgresql.org/docs/18/manage-ag-templatedbs.html).                                                                                           |
| A template for each key     | Go: [pgtestdb](https://github.com/peterldowns/pgtestdb). Its migrator gives the hash, and it also builds under an advisory lock.                                                         |
| A dedicated server          | [Testcontainers](https://node.testcontainers.org/modules/postgresql/): `new PostgreSqlContainer(image).start()`. Its snapshot restores one database, so tests cannot use it at one time. |
| `tmpFs`                     | `withTmpFs` of Testcontainers.                                                                                                                                                           |

## API

```ts
// DatabaseOptions and Database are types of @testrig/containers/databases, shown
// here in full. CancelOptions ({ signal?: AbortSignal }) is a type of
// @zukhruf/docker.

export interface PostgresOptions {
  /** The environment of this process, such as `process.env`: it selects the engine. */
  environment: Environment;
  image?: string;
  user?: string;
  password?: string;
  /** The name of the database of `start()`. */
  database?: string;
  labels?: Record<string, string>;
  /** Each container path to the options of its tmpfs mount. */
  tmpFs?: Record<string, string>;
}

export declare class Postgres {
  constructor(options: PostgresOptions);
  /** An empty database on the shared server. */
  database(cancel?: CancelOptions): Promise<PostgresDatabase>;
  /** A dedicated server. The handle owns its container. */
  start(cancel?: CancelOptions): Promise<PostgresDatabase>;
  /** A template on the shared server. Its first `database()` builds it. */
  template(options: PostgresTemplateOptions): PostgresTemplate;
}

export interface PostgresDatabase extends AsyncDisposable {
  connectionString: string;
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  image: string;
  containerId: string;
  /** A pool of this database. The disposal ends it before the drop. */
  pool(options?: PostgresPoolOptions): pg.Pool;
  /** Does the same as the disposal. */
  cleanup: () => Promise<void>;
}

export type PostgresPoolOptions = Omit<
  pg.PoolConfig,
  'connectionString' | 'database' | 'user' | 'password'
>;

export interface PostgresTemplateOptions {
  /** The identity of what `build` makes, such as a hash of the migration files. */
  key: string;
  /** Builds the schema and the rows of the template in its empty database. */
  build(database: PostgresDatabase): Promise<void>;
}

export interface PostgresTemplate {
  /** A clone of the template. */
  database(options?: CancelOptions): Promise<PostgresDatabase>;
}

/** A pool for a connection that no handle gives, such as one of another role. */
export declare function postgresPool(
  config: pg.PoolConfig,
): AsyncDisposable & { readonly pool: pg.Pool };
```

## Documentation

- [ADR 0037](./docs/adr/0037-a-postgres-servers-data-directory-is-an-eighth-of-the-engines-memory-and-its-memory-limit-grows-by-that-disk.md): a Postgres server's data directory is an eighth of the engine's memory, and its memory limit grows by that disk.
- [ADR 0038](./docs/adr/0038-a-postgres-template-is-built-once-for-each-server-and-key-under-an-advisory-lock-and-each-database-of-it-is-a-file-copy-clone.md): a Postgres template is built once for each server and key, under an advisory lock, and each database of it is a file copy clone.

These decisions of `@testrig/containers` also hold for this package:

- [ADR 0026](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/docs/adr/0026-a-database-handle-owns-its-pools-and-its-disposal-ends-them-before-it-drops-the-database.md): a database handle owns its pools, and its disposal ends them before it drops the database.
- [ADR 0042](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/docs/adr/0042-a-database-server-takes-the-connections-that-an-eighth-of-the-engines-memory-holds-and-sql-server-gets-the-memory-of-its-default-workers.md): a database server takes the connections that an eighth of the engine's memory holds.
