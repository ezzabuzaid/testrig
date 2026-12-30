# Eventually

A check that must pass in the end, inside a test. The package owns the repetition and the report of a wait that never passed. The limit belongs to the test.

## Language

**Wait**:
A call that resolves when its check passes, and that a signal limits.
_Avoid_: Poll loop, sleep, retry

**Check**:
The function that a wait calls again and again. It passes when it returns, and fails when it throws.
_Avoid_: Condition (a function that gives true or false), predicate, probe

**Limit**:
The signal that ends a wait whose check does not pass. In a test it is `t.signal`, which the runner aborts at the time limit of the test.
_Avoid_: Timeout (a number that a wait would have of its own)
