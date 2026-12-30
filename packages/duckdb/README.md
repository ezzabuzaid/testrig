# @testrig/duckdb

A DuckDB database for one test, in memory. The test has a connection of `@duckdb/node-api` to it. The disposal closes the connection and the database.

The words in these documents have one meaning each. See the glossary in [CONTEXT.md](./CONTEXT.md).

## Use it

```sh
npm install --save-dev @testrig/duckdb @duckdb/node-api
```

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DuckDB } from '@testrig/duckdb';

test('the report adds the sales of each region', async () => {
  await using database = await new DuckDB().database();
  await database.connection.run(`
    CREATE TABLE sales (region VARCHAR, amount INTEGER);
    INSERT INTO sales VALUES ('north', 10), ('north', 5), ('south', 7);
  `);

  const reader = await database.connection.runAndReadAll(`
    SELECT region, sum(amount)::INTEGER AS total
    FROM sales GROUP BY region ORDER BY region
  `);

  assert.deepEqual(reader.getRowObjects(), [
    { region: 'north', total: 15 },
    { region: 'south', total: 7 },
  ]);
});
```

Each call of `database()` gives an independent database: a table of one is not in another. Its handle has:

- `connection`: a `DuckDBConnection` of `@duckdb/node-api`.
- `cleanup()`: the same as the disposal, for a test that does not use `await using`. A second call does nothing.

The disposal closes the connection, and then the instance. It also runs when the test fails. After it, a query on the connection rejects with `connection disconnected`.

## What the package does not do

- **It gives no database file.** The database is in the memory of the process, so another process cannot open it.
- **It applies no schema.** The database is empty. The test creates its tables, or runs the migrations of the code under test.
- **It gives no second connection.** The handle has one connection, and does not give the instance.

## API

```ts
export interface DuckDBDatabase extends AsyncDisposable {
  connection: DuckDBConnection;
  /** Close the connection before releasing its in-memory database instance. */
  cleanup: () => Promise<void>;
}

/** Each acquisition owns an independent, in-memory DuckDB database. */
export declare class DuckDB {
  database(): Promise<DuckDBDatabase>;
}
```
