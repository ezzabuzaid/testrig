# @testrig/not-installed

`notInstalled` makes installed packages look not installed, in one child process. Use it to test a package that works without an optional peer. Your repository has each peer installed, so a wrong import of a peer passes there, and fails only in the project of a consumer.

The words in these documents have one meaning each. See the glossary in [CONTEXT.md](./CONTEXT.md).

## Use it

```sh
npm install --save-dev @testrig/not-installed
```

This test proves that `index.ts` loads when `pg` is not installed:

```ts
import { execFile } from 'node:child_process';
import { test } from 'node:test';
import { promisify } from 'node:util';

import { notInstalled } from '@testrig/not-installed';

test('the package loads without pg', async (t) => {
  await promisify(execFile)(
    process.execPath,
    [
      '--import',
      notInstalled('pg'),
      '--input-type=module',
      '--eval',
      "await import('./index.ts');",
    ],
    { cwd: import.meta.dirname, signal: t.signal },
  );
});
```

Give the result of `notInstalled` to the `--import` flag of the child, and import your module in the child. The preload changes the resolution of the whole process, and the test process needs the packages. So the check runs in a child.

`--eval` resolves `./index.ts` from the `cwd` of the child.

When `index.ts` imports `pg` at its top, the child fails with `Cannot find package 'pg' imported from <path of index.ts>`, and so the test fails.

## Test the path that the code takes without a peer

The hidden package gives the error that Node.js gives for a package that is not installed. So code that reads `error.code` takes the same path as in the project of a consumer:

```ts
/** Opens the Postgres store, or the store in memory when `pg` is not installed. */
export async function openStore(): Promise<string> {
  try {
    await import('pg');
    return 'postgres';
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      error.code === 'ERR_MODULE_NOT_FOUND'
    )
      return 'memory';
    throw error;
  }
}
```

```ts
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { test } from 'node:test';
import { promisify } from 'node:util';

import { notInstalled } from '@testrig/not-installed';

test('the store is in memory when pg is not installed', async (t) => {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [
      '--import',
      notInstalled('pg'),
      '--input-type=module',
      '--eval',
      "const { openStore } = await import('./store.ts'); console.log(await openStore());",
    ],
    { cwd: import.meta.dirname, signal: t.signal },
  );

  assert.equal(stdout, 'memory\n');
});
```

## Hide more than one package

Give each name to one call:

```ts
notInstalled('pg', 'mysql2');
```

A name hides the package and each of its subpaths. `notInstalled('pg')` also hides `pg/lib/client`, and does not hide `pg-pool`.

A name is hidden from each importer, also from an installed package that depends on it. `debug` requires `ms`, so with `notInstalled('ms')` an import of `debug` fails too.

## Use it with other preloads

Give one `--import` flag for each preload. Node.js runs them in order. Each hook gives a specifier that it does not stop to the hook before it.

```ts
await promisify(execFile)(process.execPath, [
  '--import',
  notInstalled('pg'),
  '--import',
  yourOwnPreload,
  entry,
]);
```

In `NODE_OPTIONS`, as `` `--import=${notInstalled('pg')}` ``, the preload also runs in each Node.js process that the child starts with its environment.

## Errors

`notInstalled` itself throws nothing. In the child, a load of a hidden package throws:

| Load                       | Code                   | Message                                                         |
| -------------------------- | ---------------------- | --------------------------------------------------------------- |
| `import('pg/lib/client')`  | `ERR_MODULE_NOT_FOUND` | `Cannot find package 'pg' imported from <path of the importer>` |
| `require('pg/lib/client')` | `MODULE_NOT_FOUND`     | `Cannot find module 'pg/lib/client'`                            |

`import.meta.resolve` and `require.resolve` throw the same errors.

The error of `require` has only the first line of the message of Node.js. It has no require stack, because the hook knows only the importer.

## What the package does not do

- **It does not start the child.** Use `execFile` or `spawn` of `node:child_process`, or your own runner.
- **It does not check a name.** A misspelled name hides nothing, and the test passes. See the test fail once with a wrong import.
- **It does not hide a file.** An import by a path, such as `./node_modules/pg/esm/index.mjs`, still loads.
- **It does not hide types.** The preload acts when the code runs. To check the types of a package without a peer, use `@testrig/typescript`.

## The same concepts in other systems

| Concept                                | Other systems                                                                                                                                                         |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An installed package that looks absent | Python: a `None` value in [`sys.modules`](https://docs.python.org/3/reference/import.html#the-module-cache) makes an import of that name raise `ModuleNotFoundError`. |
| A hook on the resolution of a name     | Node.js: [`registerHooks`](https://nodejs.org/api/module.html#moduleregisterhooksoptions) of `node:module`, which the preload uses.                                   |

## API

```ts
/** The URL of a preload. Its query has the names. */
export declare function notInstalled(
  ...packages: [string, ...string[]]
): string;
```

A call with no name does not compile.

## Documentation

- [ADR 0018](./docs/adr/0018-a-preload-is-a-file-of-the-package-and-its-url-gives-its-settings.md): a preload is a file of the package, and its URL gives its settings.
