import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { join } from 'node:path';
import { aborted } from 'node:util';

import { untilAborted } from '@zukhruf/async';
import { Docker, NameConflictError } from '@zukhruf/docker';
import { LeaseLostError } from '@zukhruf/docker-reaper';
import { TemporaryFiles } from '@zukhruf/fs';

import { EngineProxy, engine, proxyless } from '@testrig/engine-fixtures';
import { waitFor } from '@testrig/eventually';
import { test } from '@testrig/parameterized';

import { DockerTestbed, type SharedDocker, forLogMessage } from './index.ts';
import { processOwner } from './testbed.ts';

const image = 'alpine:latest';
const label = 'dev.testrig.verification';
const OWNER_LABEL = 'dev.zukhruf.docker-reaper.owner.v1';

const labelled = (client: SharedDocker, scope: string) =>
  client.containers.list({
    all: true,
    filters: { label: [`${label}=${scope}`] },
  });

/**
 * A testbed that reaches the engine through `proxy`, so its owner is not the
 * one of the other tests of this process, which run at the same time.
 */
const testbedOn = (proxy: EngineProxy) =>
  new DockerTestbed({
    environment: {
      ...process.env,
      DOCKER_CONTEXT: undefined,
      DOCKER_HOST: proxy.host,
    },
  });

/** Ends the lease of the owner that `testbed` uses, as a cut connection does. */
async function loseOwner(
  testbed: DockerTestbed,
  signal: AbortSignal,
): Promise<void> {
  const owner = await processOwner(testbed);
  const { [OWNER_LABEL]: lease = '' } = await owner.labels();
  const client = await testbed.client();
  const lost = aborted(owner.signal, owner);
  await (await client.containers.find(lease))?.remove({ force: true });
  await untilAborted(lost, signal);
}

/** Whether `error` tells that the owner was lost. */
const tellsTheLoss = (error: unknown): boolean =>
  Error.isError(error) && error.cause instanceof LeaseLostError;

test(
  'a container whose owner was lost rejects each call with the loss as its cause, and the next container of the testbed runs',
  { skip: proxyless },
  async (t) => {
    // Arrange
    await using proxy = await EngineProxy.start(engine);
    const testbed = testbedOn(proxy);
    const client = await testbed.client();
    const body = { Image: image, Cmd: ['sleep', '600'] };
    await using container = await testbed.start(body);
    await using server = await testbed.serve(body, { internalPort: 8080 });

    // Act
    await loseOwner(testbed, t.signal);
    await waitFor(
      async () => {
        for (const { id } of [container, server.container])
          assert.equal(await client.containers.find(id), undefined);
      },
      { signal: t.signal, interval: 200 },
    );

    // Assert
    await assert.rejects(container.exec({ Cmd: ['true'] }), tellsTheLoss);
    await assert.rejects(server.container.inspect(), tellsTheLoss);
    await assert.rejects(Array.fromAsync(container.followLogs()), tellsTheLoss);
    await using next = await testbed.start(body);
    assert.equal((await next.exec({ Cmd: ['true'] })).exitCode, 0);
  },
);

void test.each(
  [
    {
      call: 'serve() with a start attempt left',
      act: (testbed: DockerTestbed, Labels: Record<string, string>) =>
        testbed.serve(
          { Image: image, Cmd: ['sleep', '600'], Labels },
          {
            internalPort: 8080,
            startupAttempts: 2,
            wait: { until: forLogMessage('never'), timeout: 120_000 },
          },
        ),
    },
    {
      call: 'run()',
      act: (testbed: DockerTestbed, Labels: Record<string, string>) =>
        testbed.run({ Image: image, Cmd: ['sleep', '600'], Labels }),
    },
  ],
  ({ call, act }) =>
    test(
      `a ${call} whose owner is lost while it waits rejects with the loss as its cause, and leaves no container`,
      { skip: proxyless },
      async (t) => {
        // Arrange
        await using proxy = await EngineProxy.start(engine);
        const testbed = testbedOn(proxy);
        const client = await testbed.client();
        const scope = randomUUID();
        const outcome = act(testbed, { [label]: scope }).then(
          () => 'resolved',
          (error: unknown) => error,
        );
        await waitFor(
          async () =>
            assert.equal((await labelled(client, scope))[0]?.State, 'running'),
          { signal: t.signal, interval: 200 },
        );

        // Act
        await loseOwner(testbed, t.signal);

        // Assert
        const failure = await untilAborted(outcome, t.signal);
        assert.ok(tellsTheLoss(failure), String(failure));
        assert.deepEqual(await labelled(client, scope), []);
      },
    ),
);

test('a start() with a name that another container has rejects with NameConflictError and leaves no container', async () => {
  // Arrange
  const testbed = new DockerTestbed({ environment: process.env });
  const client = await testbed.client();
  const scope = randomUUID();
  const name = `testrig-taken-${scope}`;
  await using _holder = await testbed.start(
    { Image: image, Cmd: ['sleep', '600'] },
    { name },
  );

  // Act
  const failure = await testbed
    .start(
      { Image: image, Cmd: ['sleep', '600'], Labels: { [label]: scope } },
      { name },
    )
    .then(
      () => assert.fail('the call resolved'),
      (error: unknown) => error,
    );

  // Assert
  assert.ok(failure instanceof NameConflictError, String(failure));
  assert.equal(failure.takenName, name);
  assert.deepEqual(await labelled(client, scope), []);
});

test(
  'an engine that has neither the image of a container nor those of its lease and its reaper gives the container',
  {
    skip:
      process.platform === 'linux'
        ? proxyless
        : 'a folder of this machine does not share a socket with a container',
  },
  async () => {
    // Arrange
    await using directory = await new TemporaryFiles().directory(
      'zukhruf-empty-engine-',
      { parent: '/tmp' },
    );
    const socket = `unix://${join(directory.path, 'docker.sock')}`;
    await using _engine = await new DockerTestbed({
      environment: process.env,
    }).start(
      {
        Image: 'docker:28.5.2-dind',
        Cmd: [
          'dockerd',
          '--host=unix:///engine/docker.sock',
          '--host=unix:///var/run/docker.sock',
          `--group=${process.getgid?.() ?? 0}`,
        ],
        HostConfig: {
          Privileged: true,
          Binds: [`${directory.path}:/engine`],
        },
      },
      {
        wait: {
          until: forLogMessage('API listen on', { times: 2 }),
          timeout: 120_000,
        },
      },
    );
    await using inner = await Docker.connect({
      clock: globalThis,
      host: socket,
    });
    assert.deepEqual(await inner.images.list(), []);
    const testbed = new DockerTestbed({
      environment: {
        ...process.env,
        DOCKER_CONTEXT: undefined,
        DOCKER_HOST: socket,
      },
    });

    // Act + Assert
    await using container = await testbed.start({
      Image: image,
      Cmd: ['sleep', '600'],
    });
    assert.equal((await container.exec({ Cmd: ['true'] })).exitCode, 0);
  },
);

const isUsage = (
  message: unknown,
): message is { id: string; cpuSeconds: number } =>
  typeof message === 'object' &&
  message !== null &&
  'id' in message &&
  typeof message.id === 'string' &&
  'cpuSeconds' in message &&
  typeof message.cpuSeconds === 'number';

/** The CPU seconds that the channel gets for each container, until the disposal. The other tests of this process publish there too. */
class Usage implements Disposable {
  readonly #seconds = new Map<string, number[]>();
  readonly #listen = (message: unknown): void => {
    assert.ok(isUsage(message), JSON.stringify(message));
    const { id, cpuSeconds } = message;
    this.#seconds.set(id, [...this.seconds(id), cpuSeconds]);
  };

  constructor() {
    subscribe('testrig:container:usage', this.#listen);
  }

  seconds(id: string): readonly number[] {
    return this.#seconds.get(id) ?? [];
  }

  [Symbol.dispose](): void {
    unsubscribe('testrig:container:usage', this.#listen);
  }
}

void test('the disposal of a container that is already gone resolves and publishes no CPU time', async (t) => {
  // Arrange
  using usage = new Usage();
  const testbed = new DockerTestbed({ environment: process.env });
  const container = await testbed.start({
    Image: image,
    Cmd: ['sleep', '300'],
  });
  await container.remove({ force: true, signal: t.signal });

  // Act
  await container[Symbol.asyncDispose]();

  // Assert
  assert.deepEqual(usage.seconds(container.id), []);
});

void test('the disposal of a container publishes the CPU seconds that its cgroup counted, once', async (t) => {
  // Arrange: a container that keeps a CPU busy, so that its count grows.
  using usage = new Usage();
  const testbed = new DockerTestbed({ environment: process.env });
  const container = await testbed.start({
    Image: image,
    Cmd: ['timeout', '60', 'sh', '-c', 'while :; do :; done'],
  });
  const { stdout } = await container.exec(
    { Cmd: ['cat', '/sys/fs/cgroup/cpu.stat'] },
    { signal: t.signal },
  );
  const [, usec] = /^usage_usec (\d+)$/m.exec(stdout) ?? [];
  const counted = Number(usec) / 1e6;
  assert.ok(counted > 0, stdout);

  // Act
  await container[Symbol.asyncDispose]();

  // Assert
  const published = usage.seconds(container.id);
  assert.equal(published.length, 1);
  const [used = 0] = published;
  assert.ok(used >= counted, `${used} >= ${counted}`);
  // One busy loop that ends after 60 s: a number in another unit is far above.
  assert.ok(used < counted + 60, String(used));
});
