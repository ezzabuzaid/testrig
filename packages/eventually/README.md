# @testrig/eventually

`waitFor` for `node:test`. It runs your check again until the check passes. The signal of the test is its limit, and when the limit comes first, the report of the test shows why the check never passed.

The words in these documents have one meaning each. See the glossary in [CONTEXT.md](./CONTEXT.md).

## Use it

```sh
npm install --save-dev @testrig/eventually
```

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { waitFor } from '@testrig/eventually';

test('the queue sends each job', async (t) => {
  const sent: string[] = [];
  setTimeout(() => sent.push('a', 'b'), 100);

  await waitFor(() => assert.deepEqual(sent, ['a', 'b']), { signal: t.signal });
});
```

The check passes when it returns, and fails when it throws. So a check is an assertion, as in the rest of the test.

## Get the value that you waited for

`waitFor` resolves with what the check returns. The check can be async.

```ts
const job = await waitFor(
  async () => {
    const found = await jobs.find('a');
    assert.ok(found);
    return found;
  },
  { signal: t.signal },
);
```

## Read why a wait never passed

Give the test a limit, and the test needs no number of its own:

```sh
node --test --test-timeout=30000
```

When that limit cuts the wait, the report has the last failure of the check, with its diff:

```text
✖ a wait that never passes (2001.5ms)
ℹ waitFor never passed. The last failure of its check: AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
+ actual - expected

+ 'still loading'
- 'ready'
```

`t.signal` aborts only when the runner has a limit. With no `--test-timeout`, a check that never passes waits forever.

## Errors

| Error           | When                                                                                                           |
| --------------- | -------------------------------------------------------------------------------------------------------------- |
| `signal.reason` | The signal aborted before the check passed, also during a check. Its `cause` is the last failure of the check. |

## What the package does not do

- **It has no timeout option.** A number in a test is a guess about the machine. The limit of the test is one number for the whole run.
- **It does not wait for an event.** When the code gives an event or a promise, wait for that with `untilAborted(promise, t.signal)` of `@zukhruf/async`. `waitFor` is for a fact that only a read shows.
- **It does not follow a fake clock.** The waits run on real time, so a check can read the timers of a fake clock.
- **It does not wait for a service to start** in code that has no test. Use `poll` of `@zukhruf/async`.

## The same concepts in other systems

| Concept                                  | Other systems                                                                                                                                                                                                              |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A check that passes in the end           | Go: [`assert.Eventually`](https://github.com/stretchr/testify/blob/master/assert/assertions.go) of testify and [`Eventually`](https://github.com/onsi/gomega/blob/master/gomega_dsl.go) of Gomega. They take a time limit. |
| `waitFor` with an assertion as the check | `vi.waitFor` of Vitest and `waitFor` of Testing Library. They take a timeout.                                                                                                                                              |
| `t.waitFor` of `node:test`               | It has a limit of its own and takes no signal.                                                                                                                                                                             |

## API

```ts
export interface WaitForOptions {
  /** The limit of the wait, for example `t.signal`. The wait rejects with its reason. */
  signal: AbortSignal;
  /** Milliseconds between the end of a failed check and the next check. 50 by default. */
  interval?: number;
}

export declare function waitFor<T>(
  check: () => T | PromiseLike<T>,
  options: WaitForOptions,
): Promise<T>;
```

## Documentation

- [ADR 0001](./docs/adr/0001-the-package-is-eventually-and-has-one-function.md): the package is eventually, and it has one function.
