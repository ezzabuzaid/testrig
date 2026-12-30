# @testrig/clock

`TestClock` gives a test a fake clock that moves only when the test steps it. Before each move, and after each timer that a move fires, the clock settles: it waits until each attached target is idle. So a step does not run ahead of the attached work.

The words in these documents have one meaning each. See the glossary in [CONTEXT.md](./CONTEXT.md).

## Use it

```sh
npm install --save-dev @testrig/clock
```

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { TestClock } from '@testrig/clock';

/** The code under test. Production gives it `globalThis` as the clock. */
class Session {
  expired = false;

  constructor(clock: {
    setTimeout(callback: () => void, ms: number): unknown;
  }) {
    clock.setTimeout(() => {
      this.expired = true;
    }, 30 * 60_000);
  }
}

test('a session expires after 30 minutes', async (t) => {
  await using clock = new TestClock(t, Date.UTC(2026, 0, 1));
  const session = new Session(clock);

  await clock.tick(30 * 60_000 - 1);
  assert.equal(session.expired, false);

  await clock.tick(1);
  assert.equal(session.expired, true);
});
```

The clock replaces no global. The code under test takes the clock as an input, and production gives it `globalThis`. Code that reads `Date.now()` or `setTimeout` from `globalThis` stays on real time.

Create the clock first in the test. Then `await using` disposes it last, after each host that attached a target.

## Move the time

| Step                 | Settles first | Moves                                                   | Fires                                      |
| -------------------- | ------------- | ------------------------------------------------------- | ------------------------------------------ |
| `tick(ms)`           | yes           | the wall time and the monotonic time by `ms`            | each timer due on the way, at its own time |
| `next()`             | yes           | to the earliest armed timer; resolves `false` with none | that one timer                             |
| `until(promise)`     | yes           | from timer to timer until the promise settles           | one timer at a time                        |
| `setSystemTime(now)` | yes           | the wall time only                                      | nothing                                    |

`clock.Date.now()` gives the wall time. `clock.performance.now()` gives the monotonic time, which starts at 0. `clock.countTimers()` gives the number of armed timers.

- **A step settles again after each timer that it fires.** So a timer that a callback arms before the end of a `tick` fires in the same step.
- **Two timers due at the same instant** fire in the order that they were armed, with a settle between them.
- **A wait shorter than 1 ms lasts 1 ms**, and a fraction rounds up.
- **The callback of a timer runs in the async context that armed it.** So an `AsyncLocalStorage` has the same store in the callback.
- **A callback that throws rejects the step.** The clock stays at the time of that timer, and the other timers stay armed.
- **One step runs at a time.** Await each step before the next one.

## Step until a promise settles

`until(promise)` fires one timer after another until the promise settles. It resolves with the value of the promise, or rejects with its reason. Use it when the test does not know the time of each timer.

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { TestClock } from '@testrig/clock';

/** The code under test: it tries again after 1 s, 2 s, 4 s and so on. */
async function retry<T>(
  clock: Pick<TestClock, 'setTimeout'>,
  task: () => Promise<T>,
): Promise<T> {
  for (let wait = 1_000; ; wait *= 2) {
    try {
      return await task();
    } catch {
      await new Promise<void>((resolve) => clock.setTimeout(resolve, wait));
    }
  }
}

test('a task that fails twice passes after 3 seconds', async (t) => {
  await using clock = new TestClock(t, Date.UTC(2026, 0, 1));
  let calls = 0;

  const value = await clock.until(
    retry(clock, async () => {
      if (++calls < 3) throw new Error('not yet');
      return 'done';
    }),
  );

  assert.equal(value, 'done');
  assert.equal(clock.performance.now(), 3_000);
});
```

## Make the clock wait for real work

A request, a file write or a child process takes real time. The clock does not see such work. A step can fire the next timer while the work is in flight.

Attach the work to the clock. The code that does the work counts it, and gives the clock an `idle()`. `idle()` resolves when no work is in flight: with `true` when it had to wait, and with `false` when it was quiet.

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { TestClock } from '@testrig/clock';

/** The code under test: it reads a feed each minute, and counts its reads in flight. */
class Watch {
  readonly items: string[] = [];
  readonly #reads = new Set<Promise<void>>();
  readonly #clock: Pick<TestClock, 'setTimeout'>;
  readonly #read: () => Promise<string>;

  constructor(
    clock: Pick<TestClock, 'setTimeout'>,
    read: () => Promise<string>,
  ) {
    this.#clock = clock;
    this.#read = read;
    this.#arm();
  }

  async idle(): Promise<boolean> {
    if (this.#reads.size === 0) return false;
    await Promise.allSettled(this.#reads);
    return true;
  }

  #arm(): void {
    this.#clock.setTimeout(() => {
      const read = this.#store().finally(() => this.#reads.delete(read));
      this.#reads.add(read);
    }, 60_000);
  }

  async #store(): Promise<void> {
    this.items.push(await this.#read());
    this.#arm();
  }
}

test('a watch reads the feed each minute', async (t) => {
  await using clock = new TestClock(t, Date.UTC(2026, 0, 1));
  const watch = new Watch(clock, async () => {
    const at = new Date(clock.Date.now()).toISOString();
    await sleep(20); // real work, such as a request
    return at;
  });
  await using _attached = await clock.attach(watch);

  await clock.tick(120_000);

  assert.deepEqual(watch.items, [
    '2026-01-01T00:01:00.000Z',
    '2026-01-01T00:02:00.000Z',
  ]);
});
```

The handle that `attach` gives removes the target at its disposal. A target with no `idle()` never holds the clock.

`TestClock` is an `AttachableClock` of [`@zukhruf/async`](https://www.npmjs.com/package/@zukhruf/async). So a library can check `isAttachable(clock)` and attach its own work. A test attaches a target for the work of its own fakes, such as a child process that it started. Await any other work before the step.

## Read what held the clock

When the signal of the test aborts, as at a time limit, the clock stops and the step in progress rejects with the reason of the signal. A test that timed out never runs its disposers, so the clock writes a diagnostic to the report of the test:

```text
✖ an upload that never ends (2002.412722ms)
ℹ TestClock stopped at 0 ms during tick(60000): attached target 0 had not settled for 2001 ms; 1 timer armed, the next at 1000 ms
```

The number of a target is its place in the order of the `attach` calls, from 0.

When a test ends with no abort, the disposal drops the armed timers and settles once more, for at most 100 ms of real time. Work that is still pending then fails the test:

```text
Error [PendingWorkError]: The test ended with 1 piece of work that held its TestClock:
  attached target 0, pending 101 ms
```

`t.signal` aborts at a time limit only when the test or the runner has one, such as `--test-timeout=30000`. With no limit, a target that never becomes idle holds a step forever.

## Errors

| Error              | When                                                                                                                                                                                   |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DeadlockError`    | `until(promise)` found the promise pending after a settle, with no timer armed. No step can settle it. Attach the work that settles it, or await that work. `fired` counts the timers. |
| `PendingWorkError` | The disposal of the clock found a target that did not become idle in 100 ms, or a step that the test did not await. `pending` lists the work.                                          |
| `signal.reason`    | The signal of the test aborted during a step, or before it.                                                                                                                            |
| `Error`            | A step started while another step was in progress, or after the disposal of the clock.                                                                                                 |

A step also rejects with the error of a timer callback that throws.

## What the package does not do

- **It does not move on its own.** Node.js cannot tell whether the work of one test is idle, so the test steps the clock ([ADR 0056](./docs/adr/0056-a-test-clock-moves-only-when-its-test-steps-it-and-settles-its-attached-targets-before-each-move.md)).
- **It does not replace the global timers.** Give the clock to the code under test.
- **It does not wait for work that no target counts.** Attach the work, or await it before the step.
- **It has no `setInterval` and no `setImmediate`.** Its timers are `setTimeout` and `clearTimeout`.

## The same concepts in other systems

| Concept                                 | Other systems                                                                                                       |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| The test steps time, and targets settle | [`TestClock`](https://github.com/timgit/pg-boss/blob/master/src/clock.ts) of pg-boss: `tick` and `attach({ idle })` |
| A move to the next timer                | `nextAsync` and `runAllAsync` of [`@sinonjs/fake-timers`](https://github.com/sinonjs/fake-timers)                   |
| A pending promise with no timer armed   | Go: [`testing/synctest`](https://pkg.go.dev/testing/synctest) fails the test as a deadlock                          |

## API

`Clock`, `WallClock` and `AttachableClock` are types of `@zukhruf/async`.

```ts
export declare class TestClock
  implements WallClock, AttachableClock, AsyncDisposable
{
  /** Starts at wall time `now` and monotonic time 0. */
  constructor(test: Pick<TestContext, 'signal' | 'diagnostic'>, now: number);

  /** The wall time. */
  readonly Date: { now: () => number };
  /** The monotonic time. `setSystemTime` does not move it. */
  readonly performance: { now: () => number };

  setTimeout(callback: () => void, ms: number): object;
  /** Disarms a timer of this clock. Ignores any other value. */
  clearTimeout(timer: unknown): void;
  countTimers(): number;

  attach(target: { idle?: () => Promise<boolean> }): Promise<AsyncDisposable>;

  tick(ms: number): Promise<void>;
  /** `false` when no timer is armed. */
  next(): Promise<boolean>;
  until<T>(promise: Promise<T>): Promise<T>;
  setSystemTime(now: number): Promise<void>;

  [Symbol.asyncDispose](): Promise<void>;
}

export declare class DeadlockError extends Error {
  constructor(fired: number);
  readonly name = 'DeadlockError';
  /** The timers that `until()` fired before it stopped. */
  readonly fired: number;
}

export declare class PendingWorkError extends Error {
  constructor(pending: readonly PendingWork[]);
  readonly name = 'PendingWorkError';
  /** The targets in the order of the attach calls, then the step. */
  readonly pending: readonly PendingWork[];
}

export type PendingWork =
  | {
      readonly kind: 'target';
      /** The place of the target in the order of the attach calls, from 0. */
      readonly index: number;
      readonly pendingMs: number;
    }
  | {
      readonly kind: 'step';
      readonly step: 'tick' | 'next' | 'until' | 'setSystemTime';
      readonly pendingMs: number;
    };
```

## Documentation

- [ADR 0055](./docs/adr/0055-a-test-clock-moves-on-its-own-only-while-its-test-is-idle-and-only-to-its-next-timer.md): a test clock moves on its own only while its test is idle, and only to its next timer (superseded by ADR 0056).
- [ADR 0056](./docs/adr/0056-a-test-clock-moves-only-when-its-test-steps-it-and-settles-its-attached-targets-before-each-move.md): a test clock moves only when its test steps it, and settles its attached targets before each move.
