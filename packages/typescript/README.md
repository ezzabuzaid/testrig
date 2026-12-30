# @testrig/typescript

Type-checks a small project that uses your built package, as a project that installed it does. The project is in memory, and each error of TypeScript is data that a test compares.

The words in these documents have one meaning each. See the glossary in [CONTEXT.md](./CONTEXT.md).

## Use it

```sh
npm install --save-dev @testrig/typescript @typescript/native@npm:typescript@~7.1.2 @types/node
```

`@typescript/native` is the compiler: TypeScript 7.1 with another name. So it can be beside a different version of `typescript`. A consumer has the types of Node.js, so `@types/node` must be installed.

In this example, the package `@acme/reports` has a main entry, and an entry `./postgres` that needs `pg`. The test is in `packages/reports` of a workspace.

```ts
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';

import { TypeScriptConsumer } from '@testrig/typescript';

test('the main entry type-checks in a project that does not install pg', async () => {
  await using consumer = await new TypeScriptConsumer().project({
    modules: join(import.meta.dirname, '../../node_modules'),
    notInstalled: ['pg'],
    files: { 'host.ts': "export * from '@acme/reports';\n" },
  });

  assert.deepEqual(await consumer.diagnostics(), []);
});
```

- `modules` is the absolute path of a `node_modules`. The consumer has each package of it.
- `notInstalled` has the packages of `modules` that the consumer does not have. It is optional.
- `files` has the TypeScript files of the consumer: a relative path, with `/` between its folders, to its content.

The consumer reads the built declarations, as the `types` of the manifest of a package say. Build the package before the test.

The disposal ends the process of the compiler. The package writes nothing to disk.

## Read why a consumer does not type-check

The same test for the entry `./postgres` fails, because its declarations import `pg`. The report has the place of the import:

```text
+ [
+   {
+     code: 2307,
+     file: 'node_modules/@acme/reports/dist/postgres.d.ts',
+     line: 1,
+     message: "Cannot find module 'pg' or its corresponding type declarations."
+   }
+ ]
- []
```

`file` is a path from the folder that holds `modules`. The first `line` is 1. `code` is 2307 for the error that `tsc` prints as `TS2307`. `message` has all its lines.

## Test that a wrong call is an error

```ts
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';

import { TypeScriptConsumer } from '@testrig/typescript';

test('total refuses text', async () => {
  await using consumer = await new TypeScriptConsumer().project({
    modules: join(import.meta.dirname, '../../node_modules'),
    files: {
      'host.ts': `import { total } from '@acme/reports';

export const sum = total(['1']);
`,
    },
  });

  assert.deepEqual(await consumer.diagnostics(), [
    {
      file: 'host.ts',
      line: 3,
      code: 2322,
      message: "Type 'string' is not assignable to type 'number'.",
    },
  ]);
});
```

## Know which errors you get

`diagnostics()` gives the errors in these files:

- Each file of `files`, also one with a path under `node_modules/`.
- The declarations of each workspace package that the consumer loads. A workspace package is a link in `modules` to a folder of the repository that is in no `node_modules`.

It leaves out the errors in third-party declarations, because no change of your repository can fix them. Each package of `modules` that is not a workspace package is third-party. So when a repository installs a package from the registry, a test there gets no error in the declarations of that package.

The errors that TypeScript gives only when it writes declarations are included. One example is `TS2883`, for an exported value whose type its package does not export.

## Know the configuration

There is one configuration, and no option changes it.

- The defaults of TypeScript 7, which are `strict` and no `skipLibCheck`.
- `declaration: true` and `exactOptionalPropertyTypes: true`.
- `module: NodeNext`, with `"type": "module"` in the manifest of the consumer.
- `target` and `lib` are `ESNext`. The types of the DOM are not there.
- `preserveSymlinks: true`, so a workspace package keeps its path in `node_modules`, as an installed copy does.
- The types of Node.js.

`files` takes no `tsconfig.json` and no `package.json`.

## Errors

| Error                                          | When                                                                                                                                                                         |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An error with the code `ENOENT` and its `path` | `project()` rejects with it when `modules` does not have a name of `notInstalled`. A misspelled name would hide nothing, and the test would pass for a wrong reason.         |
| An `Error` with a message such as `TS2688: …`  | `diagnostics()` rejects with it for an error that has no place in a file, such as types of Node.js that are not installed. TypeScript then did not check the files as asked. |

## What the package does not do

- **It does not run the code.** It reads only types. A test that imports the built package proves that the code loads.
- **It does not build the package.** Old declarations give old results.
- **It does not hide a copy of a package that is below another package.** `notInstalled` hides packages of `modules`. When a workspace package has a copy in a `node_modules` of its own folder, its declarations still find that copy.

## The same concepts in other systems

| Concept                           | Other systems                                                                                                                                              |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The errors of a type test as data | [tsd](https://github.com/tsdjs/tsd). It brings a compiler of its own, and does not give the errors that TypeScript gives only when it writes declarations. |
| A test of a type                  | [expect-type](https://github.com/mmkal/expect-type). It compares types in a file that `tsc` checks, and compiles nothing.                                  |

## API

```ts
export interface ConsumerProjectOptions {
  /** The absolute path of the `node_modules` whose packages the consumer has installed. */
  readonly modules: string;
  /** The packages of `modules` that the consumer did not install. A name that `modules` does not have rejects with ENOENT. */
  readonly notInstalled?: readonly string[];
  /** The TypeScript files of the consumer: a relative path, with `/` between its folders, to its content. */
  readonly files: Readonly<Record<string, string>> & {
    readonly 'package.json'?: never;
    readonly 'tsconfig.json'?: never;
  };
}

/** One error of the compiler, in a file. */
export interface Diagnostic {
  /** The path beside `modules`, such as `host.ts`. */
  readonly file: string;
  /** The first line is 1. */
  readonly line: number;
  /** 2307 for the error that tsc prints as `TS2307`. */
  readonly code: number;
  /** The message, with its next lines when it has them. */
  readonly message: string;
}

export interface ConsumerProject extends AsyncDisposable {
  diagnostics(): Promise<Diagnostic[]>;
}

export declare class TypeScriptConsumer {
  /** Opens the project beside `modules`, in memory, without the packages of `notInstalled`. */
  project(options: ConsumerProjectOptions): Promise<ConsumerProject>;
}
```

## Documentation

- [ADR 0061](./docs/adr/0061-a-typescript-consumer-is-a-project-in-memory-that-the-api-of-typescript-7-checks-with-one-strict-configuration.md): a TypeScript consumer is a project in memory that the API of TypeScript 7 checks with one strict configuration.
