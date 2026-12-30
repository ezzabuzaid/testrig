import { type TestContext, test } from 'node:test';

import { Command, ExitError } from '@zukhruf/process';

import { engineAddress } from '@testrig/engine-fixtures';

/**
 * Runs `body` in a Node process of its own, since an interception guards each
 * connection of its process. The process ends with the signal of the test.
 */
async function inChild(t: TestContext, body: string): Promise<void> {
  const run = await new Command(
    process.execPath,
    [
      '--input-type=module',
      '--eval',
      `
    import assert from 'node:assert/strict';
    import { once } from 'node:events';
    import { connect } from 'node:net';
    import { DockerTestbed } from ${JSON.stringify(import.meta.resolve('@testrig/containers'))};
    import { waitFor } from ${JSON.stringify(import.meta.resolve('@testrig/eventually'))};
    import { Msw } from ${JSON.stringify(import.meta.resolve('@testrig/msw'))};

    const opened = (port, host) =>
      new Promise((resolve, reject) => {
        const socket = connect(port, host);
        socket.once('connect', () => resolve(socket.destroy()));
        socket.once('error', reject);
      });
    const serve = () =>
      new DockerTestbed({ environment: process.env }).serve(
        { Image: 'alpine:latest', Cmd: ['sh', '-c', 'while true; do nc -l -p 8080 < /dev/null; done'] },
        {
          internalPort: 8080,
          wait: { until: (service, signal) => waitFor(() => opened(service.port, service.host), { signal }), timeout: 240_000 },
        },
      );

    ${body}
    `,
    ],
    { env: process.env, clock: globalThis },
  ).run({ signal: t.signal });
  if (run.exitCode !== 0) throw new ExitError('the child', run);
}

const loopbackEngine =
  (await engineAddress()) === '127.0.0.1'
    ? 'the engine publishes on 127.0.0.1, a loopback address, which the guard passes on every port'
    : false;

test('while an interception is open, a server of a testbed is reachable, and its address is in the list of the process that msw reads until its disposal', async (t) => {
  await inChild(
    t,
    `
    const published = () =>
      [...(globalThis[Symbol.for('@testrig/container-endpoints')]?.get('published-ports') ?? [])];
    const interception = new Msw().intercept();

    const server = await serve();
    const { host, port } = server;
    await opened(port, host);
    const whileItRuns = published();
    await server.cleanup();
    const afterDisposal = published();
    await interception.cleanup();

    assert.deepEqual(whileItRuns, [\`\${host} \${port}\`]);
    assert.deepEqual(afterDisposal, []);
  `,
  );
});

test(
  'while an interception is open, a connection to the host and port of a dedicated server of the testbed of the process gets through, also from its wait, and a connection to another port of that host, or to its port after its disposal, fails with ERR_IP_BLOCKED, and the disposal names both',
  { skip: loopbackEngine },
  async (t) => {
    await inChild(
      t,
      `
    const failure = async (port, host) => {
      const [error] = await once(connect(port, host), 'error');
      return error.code;
    };
    const interception = new Msw().intercept();

    const server = await serve();
    const { host, port } = server;
    const other = port === 65535 ? port - 1 : port + 1;
    await opened(port, host);
    const toOther = await failure(other, host);
    await server.cleanup();
    const afterDisposal = await failure(port, host);

    assert.equal(toOther, 'ERR_IP_BLOCKED');
    assert.equal(afterDisposal, 'ERR_IP_BLOCKED');
    await assert.rejects(interception.cleanup(), {
      message: \`Disallowed net connect for "\${host}:\${other}", "\${host}:\${port}"\`,
    });
  `,
    );
  },
);
