# testrig

Tools for tests on Node.js. Each package does one thing, and is on npm under `@testrig`.

## In the test

| Package                                                        | What it does                                                              |
| -------------------------------------------------------------- | ------------------------------------------------------------------------- |
| [`@testrig/eventually`](./packages/eventually/README.md)       | `waitFor`: runs a check again until it passes, and shows why it never did |
| [`@testrig/clock`](./packages/clock/README.md)                 | A clock that the test moves by hand                                       |
| [`@testrig/parameterized`](./packages/parameterized/README.md) | `test.each` and `suite.each` for `node:test`                              |
| [`@testrig/streams`](./packages/streams/README.md)             | A producer and a reader of web streams that the test controls             |
| [`@testrig/not-installed`](./packages/not-installed/README.md) | Makes an installed package look not installed                             |
| [`@testrig/typescript`](./packages/typescript/README.md)       | Type-checks code as a consumer of a built package                         |
| [`@testrig/promptfoo`](./packages/promptfoo/README.md)         | A temporary folder that runs promptfoo                                    |

## The network

| Package                                        | What it does                                                                      |
| ---------------------------------------------- | --------------------------------------------------------------------------------- |
| [`@testrig/msw`](./packages/msw/README.md)     | Answers the HTTP requests of a test, and refuses every other one                  |
| [`@testrig/chaos`](./packages/chaos/README.md) | Faults between a client and a real server: latency, a partition, a reset, a stall |
| [`@testrig/oidc`](./packages/oidc/README.md)   | A sign-in server that signs a user in with the claims of the test                 |

## Databases and containers

| Package                                                  | What it does                                     |
| -------------------------------------------------------- | ------------------------------------------------ |
| [`@testrig/postgres`](./packages/postgres/README.md)     | An empty Postgres database for each test         |
| [`@testrig/sqlserver`](./packages/sqlserver/README.md)   | An empty SQL Server database for each test       |
| [`@testrig/mysql`](./packages/mysql/README.md)           | An empty MySQL or MariaDB database for each test |
| [`@testrig/clickhouse`](./packages/clickhouse/README.md) | A ClickHouse server for a test                   |
| [`@testrig/sqlite`](./packages/sqlite/README.md)         | A throwaway SQLite database                      |
| [`@testrig/duckdb`](./packages/duckdb/README.md)         | A throwaway DuckDB database                      |
| [`@testrig/bigquery`](./packages/bigquery/README.md)     | A throwaway BigQuery dataset                     |
| [`@testrig/containers`](./packages/containers/README.md) | Any other server, in a Docker container          |

The commands of this repo are in [AGENTS.md](./AGENTS.md).
