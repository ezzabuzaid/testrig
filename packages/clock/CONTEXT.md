# Clock

The fake time of one test. The package owns the timers, the moves, and the report of work that held the clock. The code under test takes the clock as an input and counts its own work.

## Language

**Test clock**:
The fake clock of one test, `TestClock`. It moves only when its test steps it, and it settles before each move.
_Avoid_: Idle clock, auto-advancing clock, fake timers (they replace globals)

**Wall time**:
The date and time that `Date.now()` of the clock gives. `setSystemTime` can set it to any value.
_Avoid_: System time, real time (the time outside the clock)

**Monotonic time**:
The milliseconds that `performance.now()` of the clock gives, from 0. Only `tick`, `next` and `until` move it, and it never goes back. Timers are due on it.
_Avoid_: Elapsed time, uptime

**Armed timer**:
A timer of the clock that has not fired and that no `clearTimeout` removed.
_Avoid_: Pending timer, scheduled job

**Step**:
A call that moves a test clock: `tick(ms)`, `next()`, `until(promise)` or `setSystemTime(now)`. Only `tick`, `next` and `until` fire timers. One step runs at a time.
_Avoid_: Advance, run (`runAll` of sinon fires every timer)

**Settle**:
What a step does before each move and after each timer that it fires: one real `setImmediate`, then `idle()` of each attached target, again and again until no target had to wait in one pass.
_Avoid_: Idle check, flush

**Target**:
The object that `attach({ idle })` adds to a test clock. Its owner counts its own work, and `idle()` resolves when no work is in flight: `true` when it had to wait, `false` when it was quiet.
_Avoid_: Subscriber, resource

**Attach**:
To add a target to a test clock. Each settle waits for each attached target, until the disposal of the handle that `attach` gives.
_Avoid_: Register, subscribe

**Deadlock**:
The state in which `until(promise)` finds its promise pending after a settle, with no timer armed. No step can settle the promise.
_Avoid_: Hang, stall (a hang waits for the time limit of the test)

**Pending work**:
Work that held a test clock when the test ended: a target that did not become idle within 100 ms of the disposal, or a step that the test did not await.
_Avoid_: Busy resource, hold
