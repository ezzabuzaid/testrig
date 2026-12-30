# @testrig/sqlserver

An empty SQL Server database for each test in `node:test`. The test processes that run at the same time share one server in a Docker container, and each `database()` gives a database of its own. The database goes with its disposal, also when the test fails. A test can also create a login that has no permission, or start a server of its own.

The server is SQL Server 2025 with Full-Text Search.

The words in these documents have one meaning each. See the glossary in [CONTEXT.md](./CONTEXT.md).

## Use it

```sh
npm install --save-dev @testrig/sqlserver mssql
```

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import sql from 'mssql';

import { SqlServer } from '@testrig/sqlserver';

const sqlServer = new SqlServer({ environment: process.env });

test('counts the items', async (t) => {
  await using database = await sqlServer.database({ signal: t.signal });
  const pool = await new sql.ConnectionPool(database.config).connect();
  await using _closing = { [Symbol.asyncDispose]: () => pool.close() };

  await pool.query('CREATE TABLE item (id int); INSERT INTO item VALUES (1)');
  const { recordset } = await pool.query('SELECT COUNT(*) AS n FROM item');

  assert.equal(recordset[0].n, 1);
});
```

The test needs a Docker engine that runs. The `environment` selects the engine, as the Docker CLI does. The README of [`@testrig/containers`](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/README.md) says how, what a test can do with a container, and what goes when a test process ends.

The first call on an engine builds the image of the server, which takes a few minutes ([Build the image before the tests](#build-the-image-before-the-tests)). `t.signal` aborts only when the runner has a limit. Give one that covers the build and the start of the server:

```sh
node --test --test-timeout=600000
```

## Connect to the database

The handle gives `config`, the connection options of its database. `new sql.ConnectionPool(database.config)` of `mssql` takes it as it is, and so does `new MssqlDataSource(database.config)` of `@zukhruf/sql`. Add your own options with a spread, such as `{ ...database.config, pool: { max: 2 } }`.

The handle also has `connectionString`, `host`, `port`, `user`, `password`, `database`, `image` and `containerId`. A child process or a worker thread takes `connectionString` or the values of `config`.

- **The test owns each client that it makes.** Declare the client after the handle. Then `await using` closes it before the handle drops the database.
- **The disposal ends each session that is still in the database**, and then drops it. A session that the test left open makes the drop about 3 s slower.
- **`cleanup()` does the same as the disposal**, for a test that does not use `await using`.
- **The server uses no TLS of its own.** So `config` has `encrypt: false`. The user is `sa`.
- **Each database has `READ_COMMITTED_SNAPSHOT` and `ALLOW_SNAPSHOT_ISOLATION` on**, as an Azure SQL Database has, and `AUTO_CLOSE` off.

## Log in as a user with only some permissions

`database.login()` creates a login for the test, with a user of the same name in the database. The user has no permission. The test grants what it needs over a connection of `database.config`, then connects with `login.config` ([ADR 0054](./docs/adr/0054-a-sql-server-database-creates-a-login-with-no-permission-and-the-logins-disposal-ends-its-sessions-before-it-drops-it.md)):

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import sql from 'mssql';

import { SqlServer } from '@testrig/sqlserver';

const sqlServer = new SqlServer({ environment: process.env });

test('a reader reads the items and cannot add one', async (t) => {
  await using database = await sqlServer.database({ signal: t.signal });
  const owner = await new sql.ConnectionPool(database.config).connect();
  await using _owner = { [Symbol.asyncDispose]: () => owner.close() };
  await owner.query('CREATE TABLE dbo.item (id int)');

  await using login = await database.login({ signal: t.signal });
  await owner.query(`GRANT SELECT ON dbo.item TO [${login.user}]`);
  const reader = await new sql.ConnectionPool(login.config).connect();
  await using _reader = { [Symbol.asyncDispose]: () => reader.close() };

  const { recordset } = await reader.query('SELECT id FROM dbo.item');
  assert.equal(recordset.length, 0);
  await assert.rejects(reader.query('INSERT INTO dbo.item VALUES (1)'), {
    number: 229,
  });
});
```

To run an app as the owner of this one database, and not as `sa` of the whole server, add the login to `db_owner`. The app can then create its tables and schemas, and it cannot reach the database of another test:

```ts
await owner.query(`ALTER ROLE db_owner ADD MEMBER [${login.user}]`);
```

- **Each call gives a new login**, with a new name and password. The password policy of the server does not apply to it (`CHECK_POLICY = OFF`).
- **A login belongs to the server, not to the database.** So it has a disposal of its own, which ends each of its sessions and then drops its user and the login. A second disposal does nothing.
- **A user that owns something stays** until the drop of the database, for example the user of an app that created a schema. The login goes.
- **When the test process is killed**, the reaper drops the login. A login of a dedicated server goes with the server.

## Search text with Full-Text Search

The images of Microsoft have no Full-Text Search, so `CONTAINSTABLE` and `FREETEXTTABLE` fail on them. The image of this package has it. A full-text index fills in the background, so wait until its population ends. The example waits with [`@testrig/eventually`](https://github.com/ezzabuzaid/testrig/blob/main/packages/eventually/README.md).

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import sql from 'mssql';

import { waitFor } from '@testrig/eventually';
import { SqlServer } from '@testrig/sqlserver';

const sqlServer = new SqlServer({ environment: process.env });

test('finds a passage by a word', async (t) => {
  await using database = await sqlServer.database({ signal: t.signal });
  const pool = await new sql.ConnectionPool(database.config).connect();
  await using _closing = { [Symbol.asyncDispose]: () => pool.close() };
  await pool.batch(`
    CREATE TABLE passage (id int NOT NULL CONSTRAINT pk_passage PRIMARY KEY, body nvarchar(200));
    INSERT INTO passage VALUES (1, N'The lease ends when the holder exits');
    CREATE FULLTEXT CATALOG passage_catalog AS DEFAULT;
    CREATE FULLTEXT INDEX ON passage (body) KEY INDEX pk_passage WITH CHANGE_TRACKING AUTO;
  `);

  const found = await waitFor(
    async () => {
      const { recordset } = await pool.query(
        `SELECT [KEY] AS id FROM CONTAINSTABLE(passage, body, N'"lease"')`,
      );
      assert.equal(recordset.length, 1);
      return recordset;
    },
    { signal: t.signal },
  );

  assert.equal(found[0].id, 1);
});
```

A test that asserts that a search finds nothing must first wait until `OBJECTPROPERTYEX(OBJECT_ID('passage'), 'TableFulltextPopulateStatus')` is 0.

The server also has `VECTOR` and `VECTOR_DISTANCE`.

## Start a server of the test

`start()` runs a server that only this handle uses, for a test that changes the server itself. It gives the same handle as `database()`. Its database has the name `testdb`, or the `database` of the options. The disposal removes the server.

```ts
await using server = await sqlServer.start({ signal: t.signal });
```

Use `database()` for each other test. A start takes many seconds, and a database of a server that runs takes a few milliseconds.

## Share the server between test processes

`node --test` runs each test file in a process of its own. The processes that call `database()` with the same options at the same time use one server. Another `password` or other `labels` give another server. The server ends with its last user, so a later run starts a new one. `@testrig/containers` has [the rules of a shared server](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/README.md#share-a-server-between-test-processes).

**The server keeps a stock of empty databases.** `database()` takes one from the stock and gives it a random name. This is a rename, about 2 ms of work for the server, where a `CREATE DATABASE` waits for each other create on the server. After each take, the process fills the stock again in the background, and the test does not wait for it. When the stock is empty, `database()` creates a database ([ADR 0052](./docs/adr/0052-a-sql-server-keeps-a-stock-of-databases-made-ahead-and-database-takes-one-by-a-rename.md), [ADR 0044](./docs/adr/0044-the-create-database-statements-of-a-sql-server-wait-for-each-other-on-an-application-lock-in-master.md)). The names of the stock start with `testrig_stock_` and `testrig_making_`.

**The size of the engine sets the size of the server:**

| Resource       | Size                                                                           | On an engine of 32 CPUs and 60 GiB |
| -------------- | ------------------------------------------------------------------------------ | ---------------------------------- |
| Data directory | A tmpfs of an eighth of the memory of the engine, and at least 2 GiB           | 7728 MiB                           |
| Stock          | A quarter of the databases that the data directory holds, at 16 MiB each       | 120 databases                      |
| Server memory  | `MSSQL_MEMORY_LIMIT_MB`: 1024 MB, and 4 MB for each default worker of the CPUs | 4864 MB, for 960 workers           |

The container has no memory limit of its own. There is no fixed limit of connections: a login waits for a free worker. A full data directory gives an error of SQL Server.

## Build the image before the tests

The server runs one image on each engine: SQL Server 2025 CU11 by digest, as Express, with the package `mssql-server-fts` of the same version ([ADR 0051](./docs/adr/0051-a-sql-server-runs-one-image-sql-server-2025-cu11-by-digest-with-full-text-search-as-express.md)). The options take no `image`. The fixture builds it on the engine from a Dockerfile that the package ships ([ADR 0027](./docs/adr/0027-a-sql-server-with-full-text-search-runs-an-image-that-the-fixture-builds-on-the-engine-from-the-plain-image.md)).

- **The first call on an engine builds it.** The build takes a few minutes, within the time limit of that test. It downloads the base image from `mcr.microsoft.com` and the package from `packages.microsoft.com`, so the engine needs network access.
- **One test process builds, and the others wait for it.** The image stays on the engine for the next run.
- **The tag has the hash of the Dockerfile**: `zukhruf-testing-sqlserver-fts:<hash>`, with the first 12 hex digits of the SHA-256. A new version of the server gives a new tag, so it also gives a new shared server.

When the engine has the tag, the fixture builds nothing and calls no registry. So a CI can build the image before the tests, with its own cache:

```sh
dockerfile=node_modules/@testrig/sqlserver/dist/sqlserver-full-text-search.image/Dockerfile
tag=zukhruf-testing-sqlserver-fts:$(sha256sum "$dockerfile" | cut -c1-12)
docker build --platform linux/amd64 --tag "$tag" - < "$dockerfile"
```

## Skip a test where SQL Server is emulated

Microsoft builds SQL Server only for `linux/amd64`, and does not support it under emulation, such as QEMU or Rosetta 2 on an arm64 Mac. The server runs there, but SQL Server 2025 crashed at about 1 of 41 starts. The fixture starts up to three containers, one after another, while each stops before it is ready.

`SqlServer.emulation()` asks the engine for its architecture. It gives `false` when the engine runs amd64 itself, else the reason as a text. Give it to `skip`, for a test that holds only where amd64 is native:

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import sql from 'mssql';

import { SqlServer } from '@testrig/sqlserver';

const environment = process.env;
const sqlServer = new SqlServer({ environment });
const emulation = await SqlServer.emulation({ environment });

test('sorts by the distance of a vector', { skip: emulation }, async (t) => {
  await using database = await sqlServer.database({ signal: t.signal });
  const pool = await new sql.ConnectionPool(database.config).connect();
  await using _closing = { [Symbol.asyncDispose]: () => pool.close() };
  await pool.query(`
    CREATE TABLE point (id int, at vector(2));
    INSERT INTO point VALUES (1, '[9, 9]'), (2, '[1, 1]');
  `);

  const { recordset } = await pool.query(`
    SELECT id FROM point
    ORDER BY VECTOR_DISTANCE('euclidean', at, CAST('[0, 0]' AS vector(2)))
  `);

  assert.deepEqual(
    recordset.map(({ id }) => id),
    [2, 1],
  );
});
```

On an arm64 Mac, the report of the test then says `the engine runs aarch64 and emulates the linux/amd64 of SQL Server, which Microsoft does not support`. To run the test before a commit, select an amd64 engine with `DOCKER_CONTEXT`.

## What ready means

The server is ready when it writes `Recovery is complete` to its log, takes a login, and says that Full-Text Search is installed. It can refuse the login of `sa` for a moment after that line, so the fixture logs in again every 250 ms. The startup time limit of each container is 180 s.

## Errors

| Error                                                | When                                                                                                                                                                                                    |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `A connection to container … failed.`                | `database()`, `start()` or `login()` could not connect to a server that was ready before. The message has the state of the container and its last 100 lines of output. The `cause` is the driver error. |
| `BuildFailedError` of `@zukhruf/docker`              | The build of the image failed. `vertex` is the step that failed, and `output` is the output of that step.                                                                                               |
| `RequestError` of `mssql`                            | SQL Server refused the create of a database or a login. For a database, it is the first error of the batch, which has the cause.                                                                        |
| `signal.reason`                                      | The signal of the caller aborted. The call leaves no database, login or dedicated server.                                                                                                               |
| The errors of `reuse()` and `serve()` of the testbed | The engine does not answer, or the server was not ready in time. `@testrig/containers` has [the list](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/README.md#errors).            |

The error of a connection shows why the server is gone. Here, a test killed its container:

```text
Error: A connection to container e4cbc8eb7dc5c41e5e02ab88b6b456251eb6e3f44431248b748a1bc7f11a908b failed. The container exited with code 137. The last lines of its output:
…
2026-12-30 12:39:05.34 spid56      Setting database option AUTO_CLOSE to OFF for database 'testdb'.
```

The engine removes a shared server when it stops. Its error says `The engine removed the container.`, with no output ([ADR 0046](./docs/adr/0046-a-connection-to-a-sql-server-that-fails-after-its-readiness-rejects-with-the-state-and-the-last-lines-of-the-output-of-its-container.md)).

When the process cannot fill the stock, it emits a process warning, `TestrigWarning` with the code `TESTRIG_SQLSERVER_STOCK_REFILL`. No test fails from it. The next take fills the stock again.

## What the package does not do

- **It runs no other version of SQL Server.** The version changes with a release of the package.
- **It gives no client and no pool.** The test makes its own from `config`.
- **It applies no schema.** The database is empty. The test creates its tables, or runs the migrations of the code under test.
- **It does not close your clients.** A client that the test leaves open loses its sessions at the drop.

## The same concepts in other systems

| Concept            | Other systems                                                                                                                                                                                                        |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A dedicated server | `MSSQLServerContainer` of [Testcontainers](https://node.testcontainers.org/modules/mssqlserver/).                                                                                                                    |
| Stock              | [IntegreSQL](https://github.com/allaboutapps/integresql) keeps a pool of Postgres databases made ahead, and gives one to each test.                                                                                  |
| Login              | A [contained database user](https://learn.microsoft.com/en-us/sql/relational-databases/security/contained-database-users-making-your-database-portable) has no login on the server. A login of this package has one. |

## API

`CancelOptions` is `{ signal?: AbortSignal }`, a type of `@zukhruf/docker`. `Database`, `DatabaseOptions` and `DockerTestbedOptions` are types of `@testrig/containers`, which this package also exports.

```ts
export declare class SqlServer {
  constructor(options: SqlServerOptions);
  /** An empty database of the shared server. */
  database(options?: CancelOptions): Promise<SqlServerDatabase>;
  /** A dedicated server. The disposal removes it. */
  start(options?: CancelOptions): Promise<SqlServerDatabase>;
  /** Why the engine cannot run SQL Server natively, or `false` when it can. */
  static emulation(options: DockerTestbedOptions): Promise<string | false>;
}

export type SqlServerOptions = {
  /** The environment of this process, such as `process.env`: it selects the engine. */
  environment: Environment;
  /** The password of `sa`. */
  password?: string;
  /** The name of the database of `start()`. `testdb` by default. */
  database?: string;
  /** Labels of the container of the server. */
  labels?: Record<string, string>;
};

export interface SqlServerDatabase extends Database {
  /** The connection options of this database, as `mssql` takes them. */
  readonly config: SqlServerConfig;
  /** Creates a login, with a user in this database that has no permission. */
  login(options?: CancelOptions): Promise<SqlServerLogin>;
}

export interface Database extends AsyncDisposable {
  connectionString: string;
  image: string;
  containerId: string;
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  /** The same as the disposal. */
  cleanup: () => Promise<void>;
}

export interface SqlServerLogin extends AsyncDisposable {
  /** The name of the login and of its user in the database. */
  readonly user: string;
  readonly password: string;
  /** The connection options of the database, as this login. */
  readonly config: SqlServerConfig;
}

export interface SqlServerConfig {
  readonly server: string;
  readonly port: number;
  readonly user: string;
  readonly password: string;
  readonly database: string;
  readonly options: {
    readonly encrypt: false;
    readonly trustServerCertificate: true;
  };
}
```

## Documentation

- [ADR 0027](./docs/adr/0027-a-sql-server-with-full-text-search-runs-an-image-that-the-fixture-builds-on-the-engine-from-the-plain-image.md): a SQL Server with Full-Text Search runs an image that the fixture builds on the engine from the plain image.
- [ADR 0044](./docs/adr/0044-the-create-database-statements-of-a-sql-server-wait-for-each-other-on-an-application-lock-in-master.md): the CREATE DATABASE statements of a SQL Server wait for each other on an application lock in master.
- [ADR 0046](./docs/adr/0046-a-connection-to-a-sql-server-that-fails-after-its-readiness-rejects-with-the-state-and-the-last-lines-of-the-output-of-its-container.md): a connection to a SQL Server that fails after its readiness rejects with the state and the last lines of the output of its container.
- [ADR 0051](./docs/adr/0051-a-sql-server-runs-one-image-sql-server-2025-cu11-by-digest-with-full-text-search-as-express.md): a SQL Server runs one image: SQL Server 2025 CU11 by digest, with Full-Text Search, as Express.
- [ADR 0052](./docs/adr/0052-a-sql-server-keeps-a-stock-of-databases-made-ahead-and-database-takes-one-by-a-rename.md): a SQL Server keeps a stock of databases made ahead, and `database()` takes one by a rename.
- [ADR 0054](./docs/adr/0054-a-sql-server-database-creates-a-login-with-no-permission-and-the-logins-disposal-ends-its-sessions-before-it-drops-it.md): a SQL Server database creates a login with no permission, and the login's disposal ends its sessions before it drops it.
- [Copied code](./docs/copied-code.md): the code that this package shares with `@testrig/postgres`.
