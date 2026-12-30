# @testrig/containers

Docker containers for a test in `node:test`. A testbed starts a container, waits until it is ready, and gives the address where the test reaches it. The engine can be on this machine or on another one. A container goes with its disposal, also when the test fails. When the test process is killed, a reaper on the engine removes what is left.

The words in these documents have one meaning each. See the glossary in [CONTEXT.md](./CONTEXT.md).

## Use it

```sh
npm install --save-dev @testrig/containers
```

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DockerTestbed, forLogMessage } from '@testrig/containers';

const testbed = new DockerTestbed({ environment: process.env });

test('the server answers', async (t) => {
  await using server = await testbed.serve(
    {
      Image: 'busybox:1.37.0',
      Cmd: [
        'sh',
        '-c',
        'echo hello > /tmp/index.html; httpd -p 8080 -h /tmp && echo ready && exec sleep infinity',
      ],
    },
    {
      internalPort: 8080,
      wait: { until: forLogMessage('ready'), timeout: 60_000 },
      signal: t.signal,
    },
  );

  const response = await fetch(`http://${server.host}:${server.port}`);

  assert.equal(await response.text(), 'hello\n');
});
```

The test needs a Docker engine that runs, and no setup file. It does not need the Docker CLI. When the engine does not have an image, the testbed pulls it, as `docker run` does.

`t.signal` aborts only when the runner has a limit. Give one that also covers the pull of an image and the start of a container:

```sh
node --test --test-timeout=300000
```

## Use a package for a database or a sign-in server

These packages start their server with this one. Use them before you write a container of your own.

| Package               | Gives                                                                                    |
| --------------------- | ---------------------------------------------------------------------------------------- |
| `@testrig/postgres`   | An empty Postgres database for each test, and templates that a test clones.              |
| `@testrig/sqlserver`  | An empty SQL Server database for each test, and logins that have no permission.          |
| `@testrig/mysql`      | An empty MySQL or MariaDB database for each test.                                        |
| `@testrig/clickhouse` | A ClickHouse server.                                                                     |
| `@testrig/oidc`       | An OAuth 2.1 and OpenID Connect issuer that signs a user in with the claims of the test. |

## Select the engine

The `environment` that you give to `DockerTestbed` selects the engine as the Docker CLI does: `DOCKER_HOST`, `DOCKER_CONTEXT`, or the current context in the Docker config directory. The engine is on a local Unix socket (`unix://`), on the named pipe of Docker Desktop on Windows (`npipe://`), or on another machine over SSH (`ssh://`).

The testbed connects at its first acquisition, and each handle keeps that engine. All testbeds of a process share one client of an engine ([ADR 0050](./docs/adr/0050-a-test-process-holds-one-client-of-each-engine-and-on-an-ssh-engine-its-own-ssh-connection-which-joins-no-control-master.md)). So a testbed has no disposal, and each test file can make its own.

## Select the acquisition

| Call                                                                     | Gives                                                                                                     | Type              |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | ----------------- |
| `serve(body, { internalPort, name?, wait?, startupAttempts?, signal? })` | A server of this test, which this machine reaches at `host` and `port`.                                   | `DedicatedServer` |
| `reuse(body, { internalPort, wait?, startupAttempts?, signal? })`        | A server that test processes share. It has no disposal.                                                   | `SharedServer`    |
| `start(body, { name?, wait? })`                                          | A container with no published port. It stays after it stops, with its logs, until its disposal.           | `OwnedContainer`  |
| `run(body, { name? })`                                                   | The output and the exit code of a container that runs to its end. The testbed then removes the container. | `ExecResult`      |
| `volume()`                                                               | A named volume.                                                                                           | `OwnedVolume`     |
| `directory()`                                                            | A directory on the host of the engine, for a bind mount.                                                  | `DockerDirectory` |
| `image(tag, build, { signal? })`                                         | The image `tag` on the engine. The testbed calls `build` when the engine has none.                        | `void`            |
| `client({ signal? })`                                                    | The client of the engine, for each other call of the Engine API.                                          | `SharedDocker`    |
| `defaults({ signal? })`                                                  | The labels that give an object to this process.                                                           | `OwnerLabels`     |

The `body` is the body of a container create in the Engine API, with its field names: `Image`, `Cmd`, `Entrypoint`, `Env` (strings `KEY=value`), `Hostname`, `Labels`, and in `HostConfig`: `Binds`, `Tmpfs`, `Memory` and more. The testbed changes only this:

- It adds the label of the owner of this process to `Labels`, except for `reuse()`.
- For `serve()` and `reuse()`, it publishes `internalPort`, and no other port, on a free port of the engine's host. The engine publishes it only on the address where this machine reaches that host, which is `127.0.0.1` for an engine on this machine.
- For `reuse()`, it sets `AutoRemove` and `PidMode` of `HostConfig`, because the server runs beside its keeper.

It adds no limit of memory or CPU ([ADR 0047](./docs/adr/0047-a-test-container-gets-no-memory-limit-cpu-weight-or-cpu-quota-from-the-testbed.md)). Without `name`, the engine names the container.

`OwnedContainer`, `OwnedVolume`, `ExecResult` and `ContainerCreateRequest` are types of [`@zukhruf/docker`](https://www.npmjs.com/package/@zukhruf/docker).

## Start a container and look at what it left

`start()` gives a container for a test about the container itself, for example one that is killed. `run()` gives the output of a command.

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DockerTestbed, forLogMessage } from '@testrig/containers';

const testbed = new DockerTestbed({ environment: process.env });

test('a file outlives the container that wrote it', async () => {
  await using volume = await testbed.volume();
  await using writer = await testbed.start(
    {
      Image: 'busybox:1.37.0',
      Cmd: [
        'sh',
        '-c',
        'echo first > /data/log; echo written; exec sleep 1000',
      ],
      HostConfig: { Binds: [`${volume.name}:/data`] },
    },
    { wait: { until: forLogMessage('written'), timeout: 60_000 } },
  );
  await writer.kill();

  const { exitCode, stdout } = await testbed.run({
    Image: 'busybox:1.37.0',
    Cmd: ['cat', '/data/log'],
    HostConfig: { Binds: [`${volume.name}:/data:ro`] },
  });

  assert.equal(exitCode, 0);
  assert.equal(stdout, 'first\n');
});
```

A container has `id`, `exec({ Cmd })`, `logs()`, `kill(signal)` and `inspect()`. The container of a server is `server.container`. `exec()` and `run()` give `exitCode`, `stdout`, `stderr` and `output`. An exit code other than 0 is a result, not an error, and the text keeps its last newline. Call `exec` on the container: do not destructure it.

The disposal removes the container and its anonymous volumes.

## Give files to a container

A bind mount names a path on the host of the engine, which can be another machine. `directory()` makes a directory there, so the same test runs on each engine.

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DockerTestbed } from '@testrig/containers';

const testbed = new DockerTestbed({ environment: process.env });

test('the program reads its configuration', async () => {
  await using directory = await testbed.directory();
  await directory.writeFile('app.conf', 'region=eu\n');

  const { stdout } = await testbed.run({
    Image: 'busybox:1.37.0',
    Cmd: ['cat', '/etc/app/app.conf'],
    HostConfig: { Binds: [`${directory.path}:/etc/app:ro`] },
  });

  assert.equal(stdout, 'region=eu\n');
});
```

It also has `mkdir`, `readFile`, `chmod` and `symlink`. Each name is relative to the directory, and a name that leaves it is refused. The directory is in `/tmp` on an SSH engine, else in the temporary folder of this machine. Its mode is `700`: a container whose user is not root cannot read it before `chmod('.', 0o755)`.

## Wait until a server is ready

`wait: { until, timeout }` says when a container is ready. `until` is a wait strategy, and `timeout` is the startup time limit in milliseconds. `serve()`, `reuse()` and `start()` take it. Without `wait`, the acquisition resolves when the container runs, which can be before its server listens ([ADR 0036](./docs/adr/0036-a-service-waits-until-it-is-ready-with-a-wait-strategy-that-the-testbed-runs-under-a-startup-time-limit-and-a-container-that-stops-fails-with-its-exit.md)).

`forLogMessage(message, { times })` waits for a line of the logs that contains the text `message`, or that matches it when it is a `RegExp`. `times` is the number of such lines, 1 by default. A line that came before the call counts. The two output streams are split into lines each on its own.

For another fact, write a function. It resolves when the server is ready:

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  DockerTestbed,
  type ServiceContainer,
  type WaitStrategy,
  urlHost,
} from '@testrig/containers';
import { waitFor } from '@testrig/eventually';

const testbed = new DockerTestbed({ environment: process.env });

const forHealth: WaitStrategy<ServiceContainer> = async (service, signal) => {
  const url = `http://${urlHost(service.host)}:${service.port}/health`;
  await waitFor(
    async () => assert.equal((await fetch(url, { signal })).status, 200),
    { signal },
  );
};

test('the server is healthy', async (t) => {
  await using server = await testbed.serve(
    {
      Image: 'busybox:1.37.0',
      Cmd: [
        'sh',
        '-c',
        'sleep 1; echo ok > /tmp/health; exec httpd -f -p 8080 -h /tmp',
      ],
    },
    {
      internalPort: 8080,
      wait: { until: forHealth, timeout: 60_000 },
      signal: t.signal,
    },
  );

  const { stdout } = await server.container.exec({
    Cmd: ['cat', '/tmp/health'],
  });

  assert.equal(stdout, 'ok\n');
});
```

The `signal` of a strategy aborts at the startup time limit, when the container stops, and when the signal of the caller aborts. `urlHost` puts an IPv6 address in brackets, as a URL needs it.

## Start again when a server crashes at its start

Some servers crash at their start now and then. `startupAttempts` is the number of containers that `serve()` and `reuse()` start, one after another, while each exits before it is ready. It is 1 by default. The testbed removes each container that exited, with its volumes, before it starts the next.

A container that still runs at the startup time limit gets no other attempt: it is slow or broken, and a new one would only repeat the wait ([ADR 0053](./docs/adr/0053-a-shared-server-can-take-more-than-one-start-attempt.md)).

## Share a server between test processes

`node --test` runs each test file in a process of its own. A server that is slow to start can serve all of them. The processes that ask for the same request at the same time get the same server:

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DockerTestbed, forLogMessage } from '@testrig/containers';

const testbed = new DockerTestbed({ environment: process.env });

const webServer = (signal: AbortSignal) =>
  testbed.reuse(
    {
      Image: 'busybox:1.37.0',
      Cmd: [
        'sh',
        '-c',
        'httpd -p 8080 -h /tmp && echo ready && exec sleep infinity',
      ],
    },
    {
      internalPort: 8080,
      wait: { until: forLogMessage('ready'), timeout: 60_000 },
      signal,
    },
  );

test('two calls give one server', async (t) => {
  const first = await webServer(t.signal);
  const second = await webServer(t.signal);

  assert.equal(second.container.id, first.container.id);
});
```

Write `const`, not `await using`: a `SharedServer` has no disposal.

- **The request selects the server.** It is the body with the published port. Another image, password, environment or label gives another server. The order of the keys and of the `Env` entries does not.
- **The server ends with its last user.** A process uses it from its first `reuse()` until the process exits, so the server runs on between two tests. A run that overlaps with no other run starts it cold. [ADR 0060](./docs/adr/0060-what-a-test-process-creates-on-an-engine-belongs-to-its-docker-owner.md) has the measured cost.
- **The tests share what is in the server.** Each test makes its own data, for example a database with a random name.
- **A server that is not ready in time runs on** until its last user exits. A server that exits before it is ready is removed.
- **A lost server is replaced.** When somebody removes it, the next `reuse()` starts a new one. A client that was connected to the lost server sees only a refused connection.

## Build an image once

`image(tag, build)` makes sure that the engine has the image `tag`. One caller at a time builds an image, across processes. The others wait and then find it. `build` must give the image the name `tag`, and must pull the base image first.

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DockerTestbed } from '@testrig/containers';

const testbed = new DockerTestbed({ environment: process.env });

test('the built image has the file', async (t) => {
  await testbed.image(
    'greeter-test:1',
    async (docker, cancel) => {
      await docker.images.pull('busybox:1.37.0', cancel);
      await docker.images.build(
        {
          files: [
            {
              path: 'Dockerfile',
              data: 'FROM busybox:1.37.0\nRUN echo hello > /greeting\n',
            },
          ],
        },
        { t: 'greeter-test:1', ...cancel },
      );
    },
    { signal: t.signal },
  );

  const { stdout } = await testbed.run({
    Image: 'greeter-test:1',
    Cmd: ['cat', '/greeting'],
  });

  assert.equal(stdout, 'hello\n');
});
```

The image stays on the engine for the next run. The testbed does not compare the content, so change the tag when the Dockerfile changes, for example with a hash of the file in the tag.

## Create another object that goes with the process

`client()` gives the client of the engine for what the testbed has no call for, such as a network. Add the labels of `defaults()` to each object that you create, and the object goes when the test process ends:

```ts
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

import { DockerTestbed } from '@testrig/containers';

const testbed = new DockerTestbed({ environment: process.env });

test('a container reaches another one by its name', async () => {
  const docker = await testbed.client();
  await using network = await docker.networks.create({
    Name: `orders-${randomUUID()}`,
    ...(await testbed.defaults()),
  });
  const HostConfig = { NetworkMode: network.id };
  await using _server = await testbed.start({
    Image: 'busybox:1.37.0',
    Hostname: 'orders',
    Cmd: ['sleep', '1000'],
    HostConfig,
  });

  const { exitCode } = await testbed.run({
    Image: 'busybox:1.37.0',
    Cmd: ['ping', '-c', '1', 'orders'],
    HostConfig,
  });

  assert.equal(exitCode, 0);
});
```

Another Docker client, for example a sandbox launcher, can use the same labels for containers, volumes, networks and images. A list by these labels also returns the leases of the process.

## What goes when a test process ends

A process that is killed disposes nothing: a time limit, Ctrl-C, an out-of-memory kill. So everything that a process creates on an engine has an owner, except a shared server and an image of `image()`. When the process ends for any reason, also after a SIGKILL, the reaper of the owner removes what is left. The process does not wait for the reaper ([ADR 0060](./docs/adr/0060-what-a-test-process-creates-on-an-engine-belongs-to-its-docker-owner.md)).

| What the process created                                         | How it goes                                              |
| ---------------------------------------------------------------- | -------------------------------------------------------- |
| A container of `start()`, `serve()` or `run()`, and a `volume()` | The reaper removes it by the label of the owner.         |
| An object with the labels of `defaults()`                        | The reaper removes it by the label of the owner.         |
| A `directory()`                                                  | The reaper removes it after the containers of the owner. |
| A shared server                                                  | Its keeper ends it when no process uses it.              |
| An image of `image()`                                            | It stays.                                                |

The first acquisition of a process also starts a lease and the reaper, from the images `busybox:1.37.0` and `docker:28.5.2-cli`. Only the signal of the test limits this step.

When a process loses its connection to the engine while it lives, its containers go too. The next acquisition gets a new owner, and the next `reuse()` begins another use.

[`@zukhruf/docker-reaper`](https://www.npmjs.com/package/@zukhruf/docker-reaper) is the owner and the reaper. Its README says what a reaper does when it cannot finish.

## Learn how much CPU time the containers of a test used

A container is a child of the Docker engine, so the kernel does not count its CPU time for the test process. Just before a container of `start()` or `serve()` goes with its disposal, the package publishes its CPU time on the diagnostics channel `testrig:container:usage`:

```ts
import { subscribe } from 'node:diagnostics_channel';

subscribe('testrig:container:usage', (message) => {
  console.log(message); // { id: '4f0c…', cpuSeconds: 1.84 }
});
```

The test runner of [`@zukhruf/nx`](https://www.npmjs.com/package/@zukhruf/nx) adds these seconds to the CPU time of the test file. With no subscriber, the package does not ask the engine.

Some CPU time is not in it:

- A shared server publishes nothing, because it belongs to no single process.
- A container on [an engine on another machine](#use-an-engine-on-another-machine) publishes nothing, because it takes no CPU time of this one.
- A container that ended before its disposal, as each one of `run()` does, gives 0 or nothing: the engine counts only while a container runs.

## Use an engine on another machine

With an `ssh://` engine, `host` is the address of that machine, and a client connects to the published port directly, not through SSH ([ADR 0049](./docs/adr/0049-on-an-ssh-engine-a-test-reaches-a-published-port-directly-at-the-address-of-the-engine-host-not-through-an-ssh-channel.md)). So the address must be an address of the machine itself, and a firewall between the two must let its ports through. Thus use `server.host`, and never write `localhost`.

- **The connections are of the process.** A test process opens one SSH connection for its client of the engine, and one more for the directories. They read your OpenSSH config, join no control master, and start no `ssh` process. A host that does not answer fails the connect after 10 s. A connection whose host stops answering ends after about 20 s.
- **A test machine that goes away leaves its objects for about 16 minutes.** This happens when the network breaks and no connection closes. The kernel of the engine's host then ends the connection after its retransmission limit, with the Linux default of `tcp_retries2`. On a host that you own, set `ClientAliveInterval 10` and `ClientAliveCountMax 3` in `sshd_config`, and `sshd` ends the connection after about 30 s.

`@testrig/msw` refuses the connections of a test to other machines, but lets the ports of these servers through.

## Give each test its own environment

Do not set a variable of `process.env` in a test. The tests of one file share that object, so a value of one test is also the value of the others. Give the values to the container as `Env`, to a child process as `env`, and to a testbed as `environment`:

```ts
const testbed = new DockerTestbed({
  environment: { ...process.env, DOCKER_CONTEXT: 'build-machine' },
});
```

`DOCKER_HOST` wins over `DOCKER_CONTEXT`, as in the Docker CLI.

## Errors

When `serve()` fails, its error has the output of the container, so the report of the test shows why. `start()` and `reuse()` give the output only when the container exited.

| Error                                                                 | When                                                                                                                                 |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `Docker is required for container-backed tests`                       | The engine does not answer. The `cause` is the `ConnectionFailedError` of `@zukhruf/docker`.                                         |
| `UnsupportedHostError` of `@zukhruf/docker`                           | The engine is not a `unix://`, `npipe://` or `ssh://` one.                                                                           |
| `ContextNotFoundError` of `@zukhruf/docker`                           | `DOCKER_CONTEXT` names a context that does not exist.                                                                                |
| `Container … exited with code … before it was ready`                  | The container of `start()` or `reuse()` stopped first. The message has its output. The `cause` is the exit of the attempt before it. |
| `Container … was not ready within … ms`                               | The startup time limit of `start()` or `reuse()` came first. The `cause` is the error of the wait strategy.                          |
| `Container … was not ready`, then the output of the container         | `serve()` failed. The `cause` is one of the two errors above, or the error of the wait strategy.                                     |
| The error of the wait strategy                                        | The strategy of `start()` or `reuse()` rejected while the container runs.                                                            |
| `signal.reason`                                                       | The signal of the caller aborted. `serve()` removes its container.                                                                   |
| An error whose `cause` is `LeaseLostError` of `@zukhruf/docker-lease` | A call on a container after the process lost its connection to the engine.                                                           |
| `Fixture paths must stay inside their directory`                      | A name that you gave to a `DockerDirectory` is absolute or has `..`.                                                                 |

## What the package does not do

- **It does not skip a test.** A test that needs Docker fails when the engine does not answer, so a green run means that each test ran ([ADR 0015](./docs/adr/0015-a-test-that-needs-docker-requires-it.md)).
- **It does not connect to `tcp://`.** Use an `ssh://` engine for another machine.
- **It does not start a set of services from a compose file.** Use [`@zukhruf/compose-stack`](https://www.npmjs.com/package/@zukhruf/compose-stack).
- **It does not keep a shared server warm.** The server ends with its last user, so no server stays on the engine after a run.
- **It does not remove a pulled or a built image.** The next run uses it.

## The same concepts in other systems

| Concept                              | Other systems                                                                                                                                                      |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Wait strategy and startup time limit | [Testcontainers](https://node.testcontainers.org/features/wait-strategies/): `Wait.forLogMessage(message, times)` and `withStartupTimeout`.                        |
| `startupAttempts`                    | `withStartupAttempts` of Testcontainers for Java. It also starts again after a time limit.                                                                         |
| Reaper                               | [Ryuk](https://github.com/testcontainers/moby-ryuk) of Testcontainers. It removes by label too.                                                                    |
| Shared server                        | `withReuse` of Testcontainers. Its container stays after the last user.                                                                                            |
| Owner                                | [`ownerReferences`](https://kubernetes.io/docs/concepts/overview/working-with-objects/owners-dependents/) of Kubernetes. An object whose owner is gone is garbage. |

## Write a package for a database server

This section is for the author of a package such as `@testrig/postgres`. A test never imports `@testrig/containers/databases`.

Such a package gets its server from `reuse()`, makes a database for each test, and records an undo step before it does. So the database goes also when the test process is killed.

| Export                                         | What it is for                                                                                                                                                                                    |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Database`                                     | The type of a database handle: the connection string and its parts, `cleanup()` and the disposal.                                                                                                 |
| `DatabaseOptions`                              | The options that each database package takes: `environment`, `labels`, `image`, `password` and `database`.                                                                                        |
| `DatabaseCollector`                            | What you write for your server: the command that runs SQL in its container, and the SQL that drops a database if it exists. The command reads the password from the environment of the container. |
| `inServer(script)`                             | Makes `execute` of a collector from a `sh` script whose `$1` is the SQL.                                                                                                                          |
| `createSharedDatabase(…)`                      | Creates a database `test_<32 hex characters>` in a shared server, after its undo step. A create that fails drops the database.                                                                    |
| `SharedDatabase`                               | What it gives: `name`, `drop()`, and `orphan()`, which leaves the database to the server.                                                                                                         |
| `dropDatabase(collector, container, name)`     | Drops a database with the client in the container. It resolves when the server is gone or stopped, because its databases went with it.                                                            |
| `ENDED`                                        | The states of a container that took its databases with it.                                                                                                                                        |
| `recordUndo(testbed, server, command, cancel)` | Records a command that the reaper runs in the server when the process ends first, such as the drop of a login. After your own undo, call `keep()` of the step, not its disposal.                  |
| `succeeded(container, command, cancel?)`       | Runs a command in the container and gives its standard output. It rejects with the output when the exit code is not 0.                                                                            |
| `KIND_LABEL`                                   | The label for the kind of server that a container runs. Your package owns the value.                                                                                                              |
| `engineShare(testbed)`                         | An eighth of the memory of the engine, in bytes, to size a shared server.                                                                                                                         |
| `dataMebibytes(share, minimum)`                | The size of the data directory in MiB: that share, and never less than the minimum of the server.                                                                                                 |
| `OwnedPools`                                   | The client pools of one database handle. Its disposal ends them, then releases the database, then rejects when a member was still checked out.                                                    |
| `OwnedPool`, `PoolMember`                      | A pool with the end that counts its members still checked out, and the word of the driver for a member: `client` or `connection`.                                                                 |
| `disposablePool(owned, member)`                | A pool for a test that has no database handle, with the same check at its disposal.                                                                                                               |

## API

```ts
// CancelOptions ({ signal?: AbortSignal }), Container, ContainerCreateRequest,
// Docker, Environment, ExecResult, OwnedContainer and OwnedVolume are types of
// @zukhruf/docker.

export interface DockerTestbedOptions {
  /** The environment of this process, such as `process.env`: it selects the engine. */
  environment: Environment;
}

export interface ServiceOptions extends CancelOptions {
  /** The container's port, which the engine publishes on the address of its host. */
  internalPort: number;
  /** How the acquisition waits until the server is ready. */
  wait?: Wait<ServiceContainer>;
  /** How many containers the acquisition starts while each exits before it is ready. 1 by default. */
  startupAttempts?: number;
}

export declare class DockerTestbed {
  constructor(options: DockerTestbedOptions);
  serve(
    body: ContainerCreateRequest,
    options: ServiceOptions & { name?: string },
  ): Promise<DedicatedServer>;
  reuse(
    body: ContainerCreateRequest,
    options: ServiceOptions,
  ): Promise<SharedServer>;
  start(
    body: ContainerCreateRequest,
    options?: { name?: string; wait?: Wait<{ container: Container }> },
  ): Promise<OwnedContainer>;
  run(
    body: ContainerCreateRequest,
    options?: { name?: string },
  ): Promise<ExecResult>;
  volume(): Promise<OwnedVolume>;
  directory(): Promise<DockerDirectory>;
  image(
    tag: string,
    build: (docker: SharedDocker, cancel: CancelOptions) => Promise<unknown>,
    cancel?: CancelOptions,
  ): Promise<void>;
  client(cancel?: CancelOptions): Promise<SharedDocker>;
  defaults(cancel?: CancelOptions): Promise<OwnerLabels>;
}

/** The client of the engine, which the testbeds of a process share. */
export type SharedDocker = Omit<Docker, typeof Symbol.asyncDispose>;

export interface OwnerLabels {
  Labels: Record<string, string>;
}

export interface ServiceContainer {
  readonly container: Container;
  /** The address of the engine's host where the engine published the port. */
  readonly host: string;
  /** The port that the engine published on `host`. */
  readonly port: number;
}

/** `serve()` gives it. */
export declare class DedicatedServer
  implements ServiceContainer, AsyncDisposable
{
  readonly container: Container;
  readonly host: string;
  readonly port: number;
  /** Removes the container, as the disposal does. */
  cleanup(): Promise<void>;
  [Symbol.asyncDispose](): Promise<void>;
}

/** `reuse()` gives it. */
export declare class SharedServer implements ServiceContainer {
  readonly container: Container;
  readonly host: string;
  readonly port: number;
}

/** `directory()` gives it. */
export declare class DockerDirectory implements AsyncDisposable {
  /** The path on the host of the engine. */
  readonly path: string;
  readonly host: DockerHost;
  mkdir(name: string): Promise<void>;
  /** The mode is 0o644 by default. */
  writeFile(name: string, content: string, mode?: number): Promise<void>;
  readFile(name: string): Promise<string>;
  chmod(name: string, mode: number): Promise<void>;
  symlink(target: string, name: string): Promise<void>;
  [Symbol.asyncDispose](): Promise<void>;
}

/** The host of the engine, as a type: `directory.host` gives it. */
export declare class DockerHost {
  readonly endpoint: string;
  /** True for an ssh:// engine. */
  get remote(): boolean;
  /** Runs a script on the host of an ssh:// engine. It rejects for an engine on this machine. */
  shell(script: string, input?: string): Promise<ShellResult>;
}

export interface ShellResult {
  stdout: string;
  stderr: string;
}

export interface Wait<Target> {
  until: WaitStrategy<Target>;
  /** The startup time limit, in milliseconds. */
  timeout: number;
}

export type WaitStrategy<Target> = (
  target: Target,
  signal: AbortSignal,
) => Promise<void>;

export declare function forLogMessage(
  message: string | RegExp,
  options?: { times?: number },
): WaitStrategy<{ container: Container }>;

/** `host` as the host of a URL: an IPv6 address goes in brackets. */
export declare const urlHost: (host: string) => string;
```

## Documentation

- [ADR 0007](./docs/adr/0007-a-database-fixture-takes-the-environment.md): a database fixture takes the environment.
- [ADR 0013](./docs/adr/0013-the-docker-area-is-a-testbed-that-takes-engine-api-bodies-and-the-run-is-not-part-of-its-api.md): the Docker area is a testbed that takes Engine API bodies, and the run is not part of its API.
- [ADR 0015](./docs/adr/0015-a-test-that-needs-docker-requires-it.md): a test that needs Docker requires it.
- [ADR 0026](./docs/adr/0026-a-database-handle-owns-its-pools-and-its-disposal-ends-them-before-it-drops-the-database.md): a database handle owns its pools, and its disposal ends them before it drops the database.
- [ADR 0035](./docs/adr/0035-a-database-fixture-waits-for-the-ready-line-of-its-server-in-the-logs-of-its-container-and-then-sends-one-query.md): a database fixture waits for the ready line of its server in the logs of its container, and then sends one query.
- [ADR 0036](./docs/adr/0036-a-service-waits-until-it-is-ready-with-a-wait-strategy-that-the-testbed-runs-under-a-startup-time-limit-and-a-container-that-stops-fails-with-its-exit.md): a service waits until it is ready with a wait strategy that the testbed runs under a startup time limit, and a container that stops fails with its exit.
- [ADR 0042](./docs/adr/0042-a-database-server-takes-the-connections-that-an-eighth-of-the-engines-memory-holds-and-sql-server-gets-the-memory-of-its-default-workers.md): a database server takes the connections that an eighth of the engine's memory holds, and SQL Server gets the memory of its default workers.
- [ADR 0045](./docs/adr/0045-each-call-of-a-docker-backed-server-and-the-image-build-takes-the-callers-signal-and-each-wait-on-its-path-ends-at-its-abort.md): each call of a Docker-backed server, and the image build, takes the caller's signal, and each wait on its path ends at its abort.
- [ADR 0047](./docs/adr/0047-a-test-container-gets-no-memory-limit-cpu-weight-or-cpu-quota-from-the-testbed.md): a test container gets no memory limit, CPU weight or CPU quota from the testbed.
- [ADR 0049](./docs/adr/0049-on-an-ssh-engine-a-test-reaches-a-published-port-directly-at-the-address-of-the-engine-host-not-through-an-ssh-channel.md): on an SSH engine, a test reaches a published port directly at the address of the engine host, not through an SSH channel.
- [ADR 0050](./docs/adr/0050-a-test-process-holds-one-client-of-each-engine-and-on-an-ssh-engine-its-own-ssh-connection-which-joins-no-control-master.md): a test process holds one client of each engine, and on an SSH engine its own SSH connection, which joins no control master.
- [ADR 0053](./docs/adr/0053-a-shared-server-can-take-more-than-one-start-attempt.md): a shared server can take more than one start attempt.
- [ADR 0060](./docs/adr/0060-what-a-test-process-creates-on-an-engine-belongs-to-its-docker-owner.md): what a test process creates on an engine belongs to its DockerOwner.
- [Copied code](./docs/copied-code.md): the code that this package shares with `@testrig/msw`.
