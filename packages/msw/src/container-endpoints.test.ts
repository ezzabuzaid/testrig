import assert from 'node:assert/strict';
import { networkInterfaces } from 'node:os';

import { NodeCommand } from '@zukhruf/process';

import { test } from '@testrig/parameterized';

/** An address of this machine that is no loopback address, as that of a remote Docker engine is none. */
const address = Object.values(networkInterfaces())
  .flat()
  .find((each) => each?.internal === false && each.family === 'IPv4')?.address;

void test.each(['published-ports', 'engine-endpoints'], (list) =>
  test(
    `while an interception is open, a connection to an address that another package put in ${list} gets through, and one to an address that it took out is refused`,
    {
      skip: address === undefined && 'this machine has only loopback addresses',
    },
    async (t) => {
      // Arrange: a process of its own, since an interception refuses the connections of its whole process.
      await using child = await new NodeCommand(
        `
        import { connect, createServer } from 'node:net';
        import { Msw } from ${JSON.stringify(import.meta.resolve('./index.ts'))};
        const server = createServer((socket) => socket.end()).listen(0, ${JSON.stringify(address)});
        await new Promise((resolve) => server.once('listening', resolve));
        const { port } = server.address();
        const outcome = () => new Promise((resolve) => {
          const socket = connect(port, ${JSON.stringify(address)});
          socket.once('connect', () => { socket.destroy(); resolve('connected'); });
          socket.once('error', ({ code }) => resolve(code));
        });
        const endpoints = globalThis[Symbol.for('@testrig/container-endpoints')].get(${JSON.stringify(list)});
        const endpoint = ${JSON.stringify(address)} + ' ' + port;
        const interception = new Msw().intercept();
        endpoints.add(endpoint);
        const listed = await outcome();
        endpoints.delete(endpoint);
        const unlisted = await outcome();
        await interception.cleanup().catch(() => {});
        server.close();
        process.send({ type: 'ended', listed, unlisted });
        `,
        { name: 'endpoints', env: process.env, clock: globalThis },
      ).start({ signal: t.signal });

      // Act
      const { listed, unlisted } = await child.next('ended', {
        signal: t.signal,
      });

      // Assert
      assert.equal(listed, 'connected');
      assert.equal(unlisted, 'ERR_IP_BLOCKED');
    },
  ),
);
