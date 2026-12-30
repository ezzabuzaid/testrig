# @testrig/clickhouse

A ClickHouse server for a test in `node:test`. Each `start()` runs a server of its own in a Docker container, and waits until it answers a query. The server goes with its disposal, also when the test fails.

The words in these documents have one meaning each. See the glossary in [CONTEXT.md](./CONTEXT.md).

## Use it

```sh
npm install --save-dev @testrig/clickhouse
```

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ClickHouse } from '@testrig/clickhouse';

const clickhouse = new ClickHouse({
  environment: process.env,
  image: 'clickhouse/clickhouse-server:25.8.28.1',
});

test('the report counts the events', async (t) => {
  await using server = await clickhouse.start({ signal: t.signal });
  const query = async (sql: string) => {
    const response = await fetch(`http://${server.host}:${server.port}/`, {
      method: 'POST',
      body: sql,
      signal: t.signal,
    });
    const text = await response.text();
    assert.equal(response.status, 200, text);
    return text;
  };

  await query('CREATE TABLE event (id UInt32) ENGINE = Memory');
  await query('INSERT INTO event VALUES (1), (2)');

  assert.equal(await query('SELECT count() FROM event'), '2\n');
});
```

The test needs a Docker engine that runs. The `environment` selects the engine, as the Docker CLI does. The README of [`@testrig/containers`](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/README.md) says how, what a test can do with the container, and what goes when a test process ends.

`image` is necessary: the package has no default version. The engine pulls the image when it does not have it.

`t.signal` aborts only when the runner has a limit. Give one that also covers the pull of the image:

```sh
node --test --test-timeout=300000
```

## Connect a client

`server.host` and `server.port` are the address of the HTTP interface of ClickHouse, port 8123 of the container. Give `http://<host>:<port>` to a client that uses HTTP, such as `@clickhouse/client`. Do not write `localhost`: the engine can be on another machine.

The user is `default`, with no password. The fixture sets `CLICKHOUSE_SKIP_USER_SETUP=1`, so the image lets this user connect from outside the container.

Port 9000, the native protocol, is not published. To use it, run `clickhouse-client` in the container, as the next section does.

## Create a user or a function

A user and a function belong to the whole server. The server belongs to one handle, so a test can create them and no other test sees them:

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ClickHouse } from '@testrig/clickhouse';

const clickhouse = new ClickHouse({
  environment: process.env,
  image: 'clickhouse/clickhouse-server:25.8.28.1',
});

test('a reader cannot create a table', async (t) => {
  await using server = await clickhouse.start({ signal: t.signal });
  const { exitCode, output } = await server.container.exec({
    Cmd: [
      'clickhouse-client',
      '--query',
      "CREATE USER reader IDENTIFIED BY 'secret'",
    ],
  });
  assert.equal(exitCode, 0, output);

  const response = await fetch(`http://${server.host}:${server.port}/`, {
    method: 'POST',
    headers: {
      'X-ClickHouse-User': 'reader',
      'X-ClickHouse-Key': 'secret',
    },
    body: 'CREATE TABLE event (id UInt32) ENGINE = Memory',
    signal: t.signal,
  });

  assert.match(await response.text(), /ACCESS_DENIED/);
});
```

An exit code of `exec` other than 0 is a result, not an error. So check it.

## What ready means

The server is ready when `SELECT 1` answers in its container. ClickHouse writes its log to `/var/log/clickhouse-server`, not to the output of the container, so there is no ready line to wait for. The fixture sends the query again every 250 ms. The startup time limit is 60 s.

## Errors

The errors of `start()` are the errors of `serve()` of `@testrig/containers`. Its README has [all of them](https://github.com/ezzabuzaid/testrig/blob/main/packages/containers/README.md#errors).

| Error                                                         | When                                                                         |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `Docker is required for container-backed tests`               | The engine does not answer.                                                  |
| `Container … was not ready`, then the output of the container | The server stopped first, or did not answer in 60 s. The `cause` says which. |
| `signal.reason`                                               | The signal of the caller aborted. The call removes its container.            |

## What the package does not do

- **It does not share a server between tests.** Each `start()` runs a new one. To save time, start one server for several checks of one test.
- **It gives no client.** Use `fetch`, `clickhouse-client` in the container, or the client of the code under test.
- **It gives no limit of memory or CPU to the container.**

## The same concepts in other systems

| Concept            | Other systems                                                                                   |
| ------------------ | ----------------------------------------------------------------------------------------------- |
| A dedicated server | `ClickHouseContainer` of [Testcontainers](https://node.testcontainers.org/modules/clickhouse/). |

## API

`CancelOptions` is `{ signal?: AbortSignal }`, a type of `@zukhruf/docker`. The package also exports the types `DedicatedServer`, `DockerTestbedOptions` and `ServiceContainer` of `@testrig/containers`.

```ts
export declare class ClickHouse {
  constructor(options: DockerTestbedOptions & { image: string });
  /** The signal ends each wait of the start. */
  start(options?: CancelOptions): Promise<DedicatedServer>;
}

export interface DockerTestbedOptions {
  /** The environment of this process, such as `process.env`: it selects the engine. */
  environment: Environment;
}

export declare class DedicatedServer
  implements ServiceContainer, AsyncDisposable
{
  readonly container: Container;
  /** The address of the engine's host where the engine published the port. */
  readonly host: string;
  readonly port: number;
  /** Removes the container, as the disposal does. */
  cleanup(): Promise<void>;
  [Symbol.asyncDispose](): Promise<void>;
}
```
