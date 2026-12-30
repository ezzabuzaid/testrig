# @testrig/streams

`StreamHarness` gives a test the two ends of a web stream. With `source()`, the test decides when a chunk, the end or an error comes. With `reader(stream)`, the test reads a stream chunk by chunk, and the disposal of the reader releases the stream.

The words in these documents have one meaning each. See the glossary in [CONTEXT.md](./CONTEXT.md).

## Use it

```sh
npm install --save-dev @testrig/streams @testrig/eventually
```

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { waitFor } from '@testrig/eventually';
import { StreamHarness } from '@testrig/streams';

/** The code under test: it shows each part of an answer when the part comes. */
async function show(answer: ReadableStream<string>, screen: string[]) {
  for await (const part of answer) screen.push(part);
  screen.push('(end)');
}

test('the screen shows each part before the answer ends', async (t) => {
  using source = new StreamHarness().source<string>();
  const screen: string[] = [];
  const shown = show(source.stream, screen);

  source.enqueue('Hello');
  await waitFor(() => assert.deepEqual(screen, ['Hello']), {
    signal: t.signal,
  });

  source.close();
  await shown;
  assert.deepEqual(screen, ['Hello', '(end)']);
});
```

The example uses `waitFor` of `@testrig/eventually` to wait for the screen. `@testrig/streams` itself needs no other package.

## Control what the code under test reads

`source<T>()` gives a `stream`, and the calls that control it:

| Call             | What the reader of the stream gets                                        |
| ---------------- | ------------------------------------------------------------------------- |
| `enqueue(chunk)` | the chunk                                                                 |
| `close()`        | the chunks that it has not read, and then the end                         |
| `error(reason)`  | the error; the chunks that it has not read are lost, also after `close()` |

`state` says what happened last: `open`, `closed`, `errored`, or `cancelled` when the reader cancelled the stream. After `close()`, the state is `closed` while the last chunks can still wait for the reader. After a cancel, `error()` changes nothing.

Declare the source with `using`. The disposal closes a source that is still open, so the code under test does not wait for a chunk that never comes. The chunks that the source already has stay readable.

## Read what the code under test writes

`reader(stream)` locks a stream. `read()` gives the next chunk, as the reader of the platform does. `collectUntilError()` gives the remaining chunks and how the stream ended. It does not reject when the stream fails: the result has the chunks that came before the failure, and the error.

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { StreamHarness } from '@testrig/streams';

/** The code under test. */
function upperCase(text: ReadableStream<string>): ReadableStream<string> {
  return text.pipeThrough(
    new TransformStream<string, string>({
      transform(chunk, controller) {
        controller.enqueue(chunk.toUpperCase());
      },
    }),
  );
}

test('the reader gets the failure of the source', async () => {
  const streams = new StreamHarness();
  using source = streams.source<string>();
  await using reader = streams.reader(upperCase(source.stream));
  const failure = new Error('the connection closed');

  const result = reader.collectUntilError();
  source.enqueue('a');
  source.error(failure);

  assert.deepEqual(await result, {
    status: 'errored',
    chunks: ['A'],
    error: failure,
  });
});
```

Declare the reader with `await using`. The disposal cancels the stream, waits for the end of the cancel, and releases the lock. A `read()` that still waits then resolves with `done: true`.

## Errors

The errors are those of the platform.

| Error                   | When                                                                                               |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| `TypeError`             | `enqueue` or `close` of a source that is not open, or `reader(stream)` of a stream that is locked. |
| The error of the stream | `read()` of a stream that failed. `collectUntilError()` gives it as `error`.                       |
| The error of the cancel | The disposal of a reader, when the `cancel` of the stream failed. The lock is released.            |

The disposal of a reader does not reject because the stream failed. So it does not hide the error of the test.

## What the package does not do

- **It does not read ahead.** A reader reads a chunk only when the test asks for one, so a test can check how many chunks the code under test makes.
- **It has no backpressure.** `enqueue` of a source accepts each chunk, also when nothing reads.
- **It has no Node.js streams.** Convert one with `Readable.toWeb` of `node:stream`.
- **It does not wait for an effect of a chunk.** Use `waitFor` of `@testrig/eventually`.

## API

```ts
export declare class StreamHarness {
  source<T>(): StreamSource<T>;
  reader<T>(stream: ReadableStream<T>): StreamReader<T>;
}

export interface StreamSource<T> extends Disposable {
  readonly stream: ReadableStream<T>;
  readonly state: 'open' | 'closed' | 'errored' | 'cancelled';
  enqueue(chunk: T): void;
  close(): void;
  error(reason: unknown): void;
}

export interface StreamReader<T> extends AsyncDisposable {
  read(): Promise<ReadableStreamReadResult<T>>;
  collectUntilError(): Promise<StreamResult<T>>;
}

export type StreamResult<T> =
  | { status: 'completed'; chunks: T[] }
  | { status: 'errored'; chunks: T[]; error: unknown };
```
