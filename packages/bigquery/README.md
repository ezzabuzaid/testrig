# @testrig/bigquery

A BigQuery dataset for one test, in a Google Cloud project that you name. The test has a `Dataset` of `@google-cloud/bigquery`. The disposal deletes the dataset with its tables and views.

The words in these documents have one meaning each. See the glossary in [CONTEXT.md](./CONTEXT.md).

## Use it

```sh
npm install --save-dev @testrig/bigquery @google-cloud/bigquery
```

The package uses the BigQuery service, not an emulator. So a test needs a project and credentials, and Google can bill the project for its queries and storage.

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BigQuery } from '@testrig/bigquery';

const bigquery = new BigQuery({ projectId: 'my-test-project', location: 'EU' });

test('the report adds the sales of each region', async () => {
  await using database = await bigquery.dataset();
  await database.dataset.query(`
    CREATE TABLE sales AS
    SELECT 'north' AS region, 10 AS amount
    UNION ALL SELECT 'north', 5
    UNION ALL SELECT 'south', 7
  `);

  const [rows] = await database.dataset.query(`
    SELECT region, sum(amount) AS total
    FROM sales GROUP BY region ORDER BY region
  `);

  assert.deepEqual(rows, [
    { region: 'north', total: 15 },
    { region: 'south', total: 7 },
  ]);
});
```

`projectId` and `location` are both necessary. Each call of `dataset()` creates a new dataset in that location. Its name is `test_` and 32 hexadecimal digits, so tests that run at the same time do not share one. Its handle has:

- `dataset`: a `Dataset` of `@google-cloud/bigquery`. A query of `dataset.query()` finds the tables of the dataset by their short names. `dataset.id` is the name of the dataset.
- `cleanup()`: the same as the disposal, for a test that does not use `await using`.

The disposal also runs when the test fails.

## Give the credentials

The package has no option for credentials. The client of `@google-cloud/bigquery` finds them as [Application Default Credentials](https://cloud.google.com/docs/authentication/application-default-credentials), for example from the variable `GOOGLE_APPLICATION_CREDENTIALS`. They must let the test create and delete a dataset, and do the work of the test in it.

## Errors

The package has no error class of its own. The errors come from `@google-cloud/bigquery`.

| Error                                | When                                                                                                                                                                                                       |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The error of the client, on creation | `dataset()` rejects with it when BigQuery does not create the dataset.                                                                                                                                     |
| The error of the client, on deletion | The disposal rejects with it when BigQuery does not delete the dataset. The dataset then stays in the project. A second `cleanup()` does not try again: it resolves. Delete the dataset with another tool. |

## What the package does not do

- **It does not delete the dataset of a killed process.** The disposal does not run when the process of the test is killed. The dataset then stays in the project. Its name starts with `test_`.
- **It creates no tables.** The dataset is empty. The test creates its tables.

## API

```ts
export interface BigQueryDataset extends AsyncDisposable {
  dataset: Dataset;
  /** Delete the owned dataset and its contents. */
  cleanup: () => Promise<void>;
}

/** Each acquisition owns an isolated dataset in the configured cloud project. */
export declare class BigQuery {
  constructor({ projectId, location }: { projectId: string; location: string });
  dataset(): Promise<BigQueryDataset>;
}
```
