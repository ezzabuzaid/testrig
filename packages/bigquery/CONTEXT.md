# BigQuery

A BigQuery dataset that one test owns. The project, the credentials and the tables belong to the user of the package.

## Language

**Dataset**:
A container of tables and views in a Google Cloud project, as [BigQuery names it](https://cloud.google.com/bigquery/docs/datasets-intro). One test acquires and disposes it.
_Avoid_: Database, schema (the word of SQL for a dataset)

**Project**:
The Google Cloud project that holds the datasets of the tests, and that Google bills.
_Avoid_: Account

**Location**:
The place where BigQuery keeps the data of a dataset, such as `EU` or `us-east1`.
_Avoid_: Region (one type of location; `EU` is a multi-region)

**Handle**:
What `dataset()` returns: the `Dataset` of the client and its disposal.
_Avoid_: Client, connection

**Disposal**:
The end of a handle: it deletes the dataset with its tables and views. `await using` does it at the end of the scope, also when the test fails.
_Avoid_: Teardown
