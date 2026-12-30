# @testrig/sqlite

A SQLite database for one test, in a file of its own. The test has a `node:sqlite` connection to it, and other processes can open the same file. The disposal closes the connection and removes the file. A second method holds a write lock on a database from another process.

The words in these documents have one meaning each. See the glossary in [CONTEXT.md](./CONTEXT.md).

## Use it

```sh
npm install --save-dev @testrig/sqlite
```

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Sqlite } from '@testrig/sqlite';

test('a deleted user takes its posts with it', async () => {
  await using database = await new Sqlite().database();
  database.connection.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY);
    CREATE TABLE posts (user_id INTEGER REFERENCES users ON DELETE CASCADE);
    INSERT INTO users VALUES (1);
    INSERT INTO posts VALUES (1);
  `);

  database.connection.exec('DELETE FROM users WHERE id = 1');

  const posts = database.connection.prepare('SELECT * FROM posts').all();
  assert.deepEqual(posts, []);
});
```

Each call of `database()` gives an independent database. Its handle has:

- `connection`: a `DatabaseSync` of `node:sqlite`. It has the journal mode `delete` and a busy timeout of 0, as a new connection of `node:sqlite` has. A test that needs WAL sets it with `PRAGMA journal_mode = WAL`.
- `path`: the path of the database file. Give it to the code under test, or to another process.
- `cleanup()`: the same as the disposal, for a test that does not use `await using`. A second call does nothing.

The file is in a temporary directory of its own. The disposal closes `connection`, and then removes the directory with the WAL files. It also runs when the test fails.

## Test a locked database

`writeLock(path, durationMs)` starts another process, which takes the write lock of the database. The call resolves when the process has the lock.

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Sqlite } from '@testrig/sqlite';

test('a write fails while another process has the write lock', async () => {
  const sqlite = new Sqlite();
  await using database = await sqlite.database();
  database.connection.exec('CREATE TABLE jobs (name TEXT)');

  await using _lock = await sqlite.writeLock(database.path, 10_000);

  assert.throws(
    () => database.connection.exec("INSERT INTO jobs VALUES ('a')"),
    /database is locked/,
  );
});
```

The lock ends at the first of these events:

- `durationMs` milliseconds pass.
- The test disposes the lock.
- The process of the test ends, also when it is killed.

## Test a write that waits for the lock

A write of `node:sqlite` is synchronous, so it blocks the process of the test. The lock is in another process, so it still ends after `durationMs`, and the write continues.

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Sqlite } from '@testrig/sqlite';

test('a write with a busy timeout waits for the lock', async () => {
  const sqlite = new Sqlite();
  await using database = await sqlite.database();
  database.connection.exec('CREATE TABLE jobs (name TEXT)');
  database.connection.exec('PRAGMA busy_timeout = 30000');
  await using _lock = await sqlite.writeLock(database.path, 500);

  database.connection.exec("INSERT INTO jobs VALUES ('a')");

  const jobs = database.connection.prepare('SELECT name FROM jobs').all();
  assert.equal(jobs.length, 1);
});
```

## Errors

| Error               | When                                                                                                                                                                                                                                                                                                                                              |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ProcessEndedError` | `writeLock` rejects with it when the other process cannot take the lock: it cannot open the file (`unable to open database file`), or the database is locked already (`database is locked`). The message and `stderr` have the reason. The disposal of a lock rejects with it when that process failed later. The class is in `@zukhruf/process`. |

## What the package does not do

- **It gives no database in memory.** Another connection or another process cannot open the `:memory:` database of a connection. For a test with one connection, `new DatabaseSync(':memory:')` of `node:sqlite` is sufficient.
- **It applies no schema.** The database is empty. The test creates its tables, or runs the migrations of the code under test.
- **It does not remove the file of a killed process.** The disposal does not run when the process of the test is killed. The file then stays in the temporary directory of the system.
- **It closes only its own connection.** Close each other connection to `path` before the scope of the test ends.

## The same concepts in other systems

| Concept                                      | Other systems                                                                                                                         |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| A database file that goes when the test ends | Go: a database in the directory of [`T.TempDir`](https://pkg.go.dev/testing#T.TempDir), which the test runner removes after the test. |

## API

```ts
export interface SqliteDatabase extends AsyncDisposable {
  path: string;
  connection: DatabaseSync;
  /** Close the connection before removing its temporary directory. */
  cleanup: () => Promise<void>;
}

/** Each acquisition owns an independent, temporary SQLite database. */
export declare class Sqlite {
  /**
   * Holds a write lock in another process, which releases even while the
   * caller blocks. The holder ends with this process.
   */
  writeLock(path: string, durationMs: number): Promise<AsyncDisposable>;
  database(): Promise<SqliteDatabase>;
}
```
