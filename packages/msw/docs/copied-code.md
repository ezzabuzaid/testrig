# Code copied in this package

The Rule of Three counts places, not packages. Code that a second place needs is copied, and it is extracted only when a third place needs it. A fix in one copy is made in the other copy too, and the commit names both files.

## The list of the containers' endpoints

**`packages/msw/src/container-endpoints.ts` ↔ `packages/containers/src/container-endpoints.ts`: `HostPorts`, `lists`, `isLists` and `key`.**
`@testrig/containers` writes the addresses of its containers and of its Docker engine, and `@testrig/msw` reads them, so a test with an open interception reaches a container on another machine. Neither package installs the other: a test that uses only one of them gets no code of the other. Both copies name one slot of the process, `Symbol.for('@testrig/container-endpoints')`, so the names of the slot and of its two lists are a contract between released versions: a change of one needs the same change in the other, and a version of one with an older version of the other does not see it.
