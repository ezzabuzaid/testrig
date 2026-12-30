# @testrig/msw

`Msw` for `node:test`. It answers the HTTP requests of a test with the handlers of [msw](https://mswjs.io/). A request that no handler answers fails, each request is recorded, and a connection to another machine is refused. The requests of a child process can be intercepted too.

The words in these documents have one meaning each. See the glossary in [CONTEXT.md](./CONTEXT.md).

## Use it

```sh
npm install --save-dev @testrig/msw msw @mswjs/interceptors
```

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { HttpResponse, http } from 'msw';

import { Msw } from '@testrig/msw';

const msw = new Msw();

async function userName(token: string): Promise<string> {
  const response = await fetch('https://api.example.com/user', {
    headers: { authorization: `Bearer ${token}` },
  });
  const user = await response.json();
  return user.name;
}

test('reads the user with the token', async () => {
  await using interception = msw.intercept(
    http.get('https://api.example.com/user', () =>
      HttpResponse.json({ name: 'Ada' }),
    ),
  );

  assert.equal(await userName('secret'), 'Ada');

  const [request] = interception.requests;
  assert.equal(request?.headers.get('authorization'), 'Bearer secret');
});
```

The interception sees each HTTP client of the process: `fetch`, `node:http`, `node:https`, npm undici and a raw `node:net` socket.

Write `await using`, or call `await interception.cleanup()`. The disposal is async, so `using` does not compile. The disposal removes the handlers, and waits until each connection that it closed has emitted `close`. Thus no timer of a closed connection stays for the next test. The disposal of the last open interception of the process first waits until no socket of the process is connecting. Thus a request that starts in the same turn gets its answer or its error.

## Read the requests

`requests` holds a clone of each request, in the order of arrival. A clone keeps its body, so the test can read the body after a handler read it:

```ts
const [request] = interception.requests;
assert.deepEqual(await request?.json(), { name: 'Ada' });
```

## Find a request that no handler answers

A request that no handler answers fails. No option changes this. msw prints the method and the URL of the request, and `fetch` rejects. This is the output, without the stack:

```text
[MSW] Error: intercepted a request without a matching request handler:

  • GET https://api.example.com/user

✖ a request that no handler answers (45.055229ms)
  [TypeError [Error]: fetch failed] {
    [cause]: Error [InternalError]: [MSW] Cannot bypass a request when using the "error" strategy for the "onUnhandledFrame" option.
```

Each handler must return a response. When a handler matches a request and returns nothing, and no other handler answers, msw sends the request to the network, and the request does not fail as an unanswered one. So do not use a catch-all handler, such as `http.all('*', …)`, that returns nothing for some requests.

## Change the handlers in a part of the test

`interception.server` has the handlers and the events of the interception. `use` adds handlers before the ones of the interception, and `resetHandlers` removes them again:

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { HttpResponse, http } from 'msw';

import { Msw } from '@testrig/msw';

const url = 'https://api.example.com/user';

test('the API fails, and then answers', async () => {
  await using interception = new Msw().intercept(
    http.get(url, () => HttpResponse.json({ name: 'Ada' })),
  );

  interception.server.use(
    http.get(url, () => new HttpResponse(null, { status: 503 })),
  );
  assert.equal((await fetch(url)).status, 503);

  interception.server.resetHandlers();
  assert.equal((await fetch(url)).status, 200);
});
```

## Send requests to a server of the test

An interception also gets the requests to a local server that the test started. Give it a handler that passes each request of that origin through:

```ts
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';

import { HttpResponse, http, passthrough } from 'msw';

import { Msw } from '@testrig/msw';

test('the server of the test gets its requests', async () => {
  await using server = createServer((_request, response) => {
    response.end('from the server');
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(typeof address === 'object' && address !== null);
  const origin = `http://127.0.0.1:${address.port}`;

  await using _interception = new Msw().intercept(
    http.all(`${origin}/*`, () => passthrough()),
    http.get('https://api.example.com/user', () =>
      HttpResponse.json({ name: 'Ada' }),
    ),
  );

  const response = await fetch(`${origin}/health`);
  assert.equal(await response.text(), 'from the server');
});
```

A request to the origin `http://localhost`, on port 80 only, always passes through, and no interception records it. msw gives this URL to each HTTP request over a Unix socket or a Windows named pipe, such as a request to the Docker engine.

## Open more than one interception

A test can have two open interceptions, such as the one of a helper and its own. The handlers of the newer interception come first. Each of the two records each request. When one closes, the other still answers.

Tests that run at the same time in one process do not share their interceptions. The async context that sends a request decides which interceptions get it:

| The request comes from                                                           | What gets it                                                                                                                                                                         |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A test that has an open interception                                             | The open interceptions of that test.                                                                                                                                                 |
| A test whose own interceptions are closed                                        | The network. No interception records it.                                                                                                                                             |
| A context that never opened an interception, such as a server that started first | Each open interception of the process. A request to `localhost`, `127.0.0.0/8`, `::1` or a port of a container that the process uses passes through, and no interception records it. |

Thus a test that opens no interception reaches its own local server while another test has an interception open.

## Keep the test on this machine

From the first interception on, each connection of the process to an address that is not a loopback address fails with `ERR_IP_BLOCKED` before a byte leaves. This is also true after the disposal, and for a request that a handler passes through. When an interception was open at that time, its disposal rejects and names each address:

```text
✖ a request to another machine (15.721429ms)
  Error [NetConnectNotAllowedError]: Disallowed net connect for "192.0.2.1:80"
```

- A test that needs a real host runs in another process.
- A handler for a URL whose host is a public IP address does not help: the connection is refused first. Use a host name.

## Use it beside containers

A test can use `@testrig/msw` and `@testrig/containers` together, and does nothing for it. A container of a Docker engine on this machine answers on 127.0.0.1, and a connection to a loopback address is never refused.

When the engine is on another machine, its containers answer at the address of that machine. `@testrig/containers` puts each port that it published there, and the SSH address of the engine, in a list of the process. `@testrig/msw` reads this list and lets those connections through. Another port of that machine is still refused, and so is the port of a container that the process no longer uses. Neither package installs the other.

This is about connections. A test that has an open interception and sends an HTTP request to a container still needs a handler that passes the request through, as for a server of the test. The one exception is `http://localhost` on port 80.

## Intercept the requests of a child process

An interception sees only the requests of its own process. To intercept the requests of an app that runs in a Node.js child process, give the child `interception.preload` with `--import`:

```ts
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { test } from 'node:test';
import { promisify } from 'node:util';

import { HttpResponse, http } from 'msw';

import { Msw } from '@testrig/msw';

test('the app sends its token', async (t) => {
  await using interception = new Msw().intercept(
    http.get('https://api.example.com/user', () =>
      HttpResponse.json({ name: 'Ada' }),
    ),
  );

  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['--import', interception.preload.href, 'app.ts'],
    { env: { ...process.env, API_TOKEN: 'secret' }, signal: t.signal },
  );

  assert.equal(stdout, 'Ada\n');
  const [request] = interception.requests;
  assert.equal(request?.headers.get('authorization'), 'Bearer secret');
});
```

`app.ts` is the app:

```ts
const response = await fetch('https://api.example.com/user', {
  headers: { authorization: `Bearer ${process.env.API_TOKEN}` },
});
const user = await response.json();
console.log(user.name);
```

The preload sends each request of `fetch`, `node:http`, `node:https` and npm undici to the interception.

- Only the handlers of this interception answer the child. Another open interception does not.
- `requests` and `server.events` record each request of the child.
- A request that no handler answers fails in the child with a network error: `fetch` rejects with `TypeError: fetch failed`. The test process prints the msw error.
- A handler that throws also gives the child a network error. In the test process, the same handler gives a response with status 500.
- The child gets a response body chunk by chunk, so a stream of server-sent events arrives event by event.
- When the child aborts a request, the signal of the request that the handler has aborts too.
- After the disposal, each request of the child fails with a network error, also one that still reads a body.
- A handler that passes a request through sends it to the network from the child. The child can connect to other machines: the test process refuses only its own connections.
- The preload URL holds the path of a socket and a token. Give it to one child. To reach each Node.js process that the child starts, put `--import=<preload URL>` in the `NODE_OPTIONS` of the child.

## Errors

| Error                                                       | When                                                                                                                           |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `TypeError: fetch failed`, with an msw error as its `cause` | No handler answered the request.                                                                                               |
| An error with the code `ERR_IP_BLOCKED`                     | The process tried to connect to another machine. `fetch` rejects with `TypeError: fetch failed`, and the error is its `cause`. |
| `NetConnectNotAllowedError`, code `ENETUNREACH`             | The disposal of an interception, when a connection was refused while it was open. `hosts` has each refused `address:port`.     |

## What the package does not do

- **It has no option that lets unanswered requests through.** A request that a test does not know of must fail. Pass a request through with a handler for its origin.
- **It does not allow a real host.** Run a test of a real host in another process, with no interception.
- **It gives a child process no WebSocket connection.** Each one gets an `error` event, and then closes with code 1011.
- **It does not refuse the connections of a child process.** The preload intercepts the requests of the child, and the child has its own network.

## The same concepts in other systems

| Concept                           | Other systems                                                                                                                                                                                              |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An interception                   | [`setupServer`](https://mswjs.io/docs/api/setup-server) of `msw/node`. It has one set of handlers, and the test starts, resets and closes it.                                                              |
| A request that no handler answers | The option [`onUnhandledRequest`](https://mswjs.io/docs/api/setup-server/listen) of `setupServer`. Its default is a warning.                                                                               |
| `NetConnectNotAllowedError`       | [nock](https://github.com/nock/nock) has an error with the same name and code, after `nock.disableNetConnect()`. `MockAgent` of [undici](https://github.com/nodejs/undici) also has `disableNetConnect()`. |

## API

```ts
import type { AnyHandler } from 'msw';
import type { InterceptorSource, NetworkApi } from 'msw/experimental';

export declare class Msw {
  intercept(...initialHandlers: AnyHandler[]): MswInterception;
}

export interface MswInterception extends AsyncDisposable {
  /** The handlers and the events of the interception. */
  server: MswServer;
  /** A clone of each request, in the order of arrival. */
  requests: Request[];
  /** The URL of the preload for a child process. */
  readonly preload: URL;
  /** Closes the interception, as `await using` does. */
  cleanup: () => Promise<void>;
}

export type MswNetwork = NetworkApi<[InterceptorSource]>;

export type MswServer = Pick<
  MswNetwork,
  'events' | 'use' | 'resetHandlers' | 'restoreHandlers' | 'listHandlers'
>;

export declare class NetConnectNotAllowedError extends Error {
  constructor(hosts: readonly string[]);
  readonly name = 'NetConnectNotAllowedError';
  readonly code = 'ENETUNREACH';
  /** Each refused `address:port`. */
  readonly hosts: readonly string[];
}
```

`msw/experimental` is an API of msw that can change in a minor release. The package takes msw `^3.0.7` and `@mswjs/interceptors` `^0.45.12`. msw needs Node.js 22.12 or later.

## Documentation

- [ADR 0010](./docs/adr/0010-the-msw-area-is-always-strict-and-records-each-request.md): the msw area is always strict and records each request.
- [ADR 0028](./docs/adr/0028-an-interceptions-disposal-waits-until-the-client-has-closed-each-connection-that-the-server-closed.md): an interception's disposal waits until the client has closed each connection that the server closed.
- [ADR 0029](./docs/adr/0029-the-interceptions-of-a-process-share-one-msw-network-over-the-socket-interceptor-and-each-connection-to-an-address-that-is-not-a-loopback-address-fails.md): the interceptions of a process share one msw network over the socket interceptor, and each connection to an address that is not a loopback address fails.
- [ADR 0057](./docs/adr/0057-the-last-interceptions-disposal-waits-until-each-socket-of-the-process-has-connected-or-closed.md): the last interception's disposal waits until each socket of the process has connected or closed.
- [ADR 0058](./docs/adr/0058-an-interception-gives-a-child-process-a-preload-that-sends-each-request-of-the-child-to-the-interception.md): an interception gives a child process a preload that sends each request of the child to the interception.
