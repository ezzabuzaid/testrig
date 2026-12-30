# testrig

Tools for tests on Node.js. Each package is on npm under `@testrig`.

| Package                                                        | What it does                                                                                               |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| [`@testrig/chaos`](./packages/chaos/README.md)                 | Faults between a client of a test and a real server: latency, a partition, a reset, a stall                |
| [`@testrig/eventually`](./packages/eventually/README.md)       | `waitFor`: runs a check again until it passes, and shows why it never did                                  |
| [`@testrig/parameterized`](./packages/parameterized/README.md) | `test.each` and `suite.each` for `node:test`: each row of a table is one test with its own name and result |

The commands of this repo are in [AGENTS.md](./AGENTS.md).
