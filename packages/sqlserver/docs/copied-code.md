# Code copied into this package

Each copy is listed here with its source and what changed, so that a fix in one copy goes into the other, and the commit names both files.

| Copy                                                           | Source                                           | What changed                                                                                                                         |
| -------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `LOGS` in `packages/sqlserver/src/sqlserver-readiness.test.ts` | `LOGS` in `packages/postgres/src/signal.test.ts` | Nothing: the same pattern of the path of a follow of the logs of a container, which both tests hold with `EngineProxy.hold` (#7874). |
