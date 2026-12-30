# @testrig/promptfoo

`PromptfooFolder` runs the [promptfoo](https://www.promptfoo.dev/) CLI of your project in a temporary folder. Use it to test promptfoo code, such as an assertion, a provider or an extension. The config, the cache and the database of a run are in the folder, apart from those of the machine.

The words in these documents have one meaning each. See the glossary in [CONTEXT.md](./CONTEXT.md).

## Use it

```sh
npm install --save-dev @testrig/promptfoo promptfoo
```

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PromptfooFolder } from '@testrig/promptfoo';

test('the assertion refuses an answer that is not in upper case', async (t) => {
  await using folder = await PromptfooFolder.create({
    environment: process.env,
    files: {
      'package.json': '{"type":"module"}',
      'promptfooconfig.ts': `
        const assertion = { type: 'javascript', value: 'file://upper-case.ts' };
        export default {
          prompts: ['{{word}}'],
          providers: ['echo'],
          tests: [
            { vars: { word: 'YES' }, assert: [assertion] },
            { vars: { word: 'no' }, assert: [assertion] },
          ],
        };
      `,
      'upper-case.ts': `
        export default (output: string) => output === output.toUpperCase();
      `,
    },
  });

  const summary = await folder.eval([], { signal: t.signal });

  assert.deepEqual(
    summary.results.map((row) => [row.vars['word'], row.success]),
    [
      ['YES', true],
      ['no', false],
    ],
  );
});
```

The provider `echo` of promptfoo answers with the prompt, so this test calls no model.

`create` writes `files` into a new folder. The disposal removes the folder, also after a run that threw.

## Run an eval and read its rows

`eval(args)` runs this command in the folder, with your args at its end:

```sh
promptfoo eval -c promptfooconfig.ts --no-cache --no-table --no-progress-bar -o out.json
```

So the folder needs a `promptfooconfig.ts`. `eval` gives the `results` of `out.json`, in the type `EvaluateSummaryV3` of promptfoo: `results` holds the rows, and `prompts` holds the metrics of the run.

An eval whose assertions fail does not throw, because the folder sets the pass rate threshold of promptfoo to 0. Read `success` of each row.

## Run more than one command

`run(args)` runs `promptfoo <args>` in the folder, and `read(file)` gives the text of a file of the folder. Each command finds the files and the database that the command before it left. Thus `export eval latest` and `eval --retry-errors` read the eval before them:

```ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PromptfooFolder } from '@testrig/promptfoo';

test('the export has each row of the eval', async (t) => {
  await using folder = await PromptfooFolder.create({
    environment: process.env,
    files: {
      'package.json': '{"type":"module"}',
      'promptfooconfig.ts': `
        export default {
          prompts: ['{{word}}'],
          providers: ['echo'],
          tests: [{ vars: { word: 'yes' } }],
        };
      `,
    },
  });

  await folder.eval(['--repeat', '2'], { signal: t.signal });
  await folder.run(['export', 'eval', 'latest', '--output', 'exported.json'], {
    signal: t.signal,
  });

  const exported = JSON.parse(await folder.read('exported.json'));
  assert.equal(exported.results.results.length, 2);
});
```

## Give a run its environment

A run gets only these variables:

| Variable                        | Value                                                    |
| ------------------------------- | -------------------------------------------------------- |
| `NODE_OPTIONS`                  | The one of `environment`, when it has one.               |
| `HOME`                          | The folder.                                              |
| `PROMPTFOO_CONFIG_DIR`          | `.promptfoo` in the folder.                              |
| `PROMPTFOO_DISABLE_TELEMETRY`   | `1`                                                      |
| `PROMPTFOO_DISABLE_UPDATE`      | `1`                                                      |
| `PROMPTFOO_DISABLE_SHARING`     | `true`                                                   |
| `PROMPTFOO_PASS_RATE_THRESHOLD` | `0`                                                      |
| Each variable of `env`          | Your value. It replaces a value above that has its name. |

Thus no run writes to the `~/.promptfoo` of the user, and no API key of the test process gets to promptfoo.

- **Pass `process.env` as `environment`.** The folder takes only its `NODE_OPTIONS`, which carries the instrumentation of the test run, such as a loader that `--import` names.
- **Pass a variable that your code needs in `env`.** A run has no `PATH`. When a provider starts a command, give `env: { PATH: process.env.PATH ?? '' }`.
- **Pass flags of Node.js in `nodeFlags`**, for example `['--import', './preload.mjs']`. A relative path is relative to the folder.

## Load TypeScript files with Node.js

Put a `package.json` with `"type":"module"` in the folder, as the examples do. Then Node.js loads each `.ts` file, and a loader that `NODE_OPTIONS` names sees it. Without it, promptfoo loads each `.ts` file through tsx, and such a loader never sees the file.

## Errors

| Error                               | When                                                                                                                                                                 |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ExitError` of `@zukhruf/process`   | promptfoo ended with an exit code other than 0, for example because the config file is missing. `end.exitCode` has the code, and `stderr` has the end of the stderr. |
| `Error: promptfoo is not installed` | The project has no promptfoo.                                                                                                                                        |
| An error with the code `ENOENT`     | `read` of a file that the folder does not have.                                                                                                                      |

## What the package does not do

- **It does not replace the model.** A provider of the config that calls a model calls it. Use the provider `echo`, or a provider file that the test writes.
- **It does not call `evaluate()` of promptfoo in the test process.** In promptfoo 0.126.0, `evaluate()` has no retry and no export, and promptfoo reads `PROMPTFOO_CONFIG_DIR` only once, at its import.
- **It does not install promptfoo.** It runs the promptfoo of your project, with the Node.js of the test process.

## The same concepts in other systems

| Concept                                   | Other systems                                                                                                                                 |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Commands that run in one temporary folder | Go: [testscript](https://pkg.go.dev/github.com/rogpeppe/go-internal/testscript) runs the commands of a script one after the other in `$WORK`. |

## API

```ts
import type { Completed, Environment } from '@zukhruf/process';
import type { EvaluateSummaryV3 } from 'promptfoo';

export interface PromptfooFolderOptions {
  /** A relative path, with `/` between its folders, to the content of the file. */
  readonly files: Readonly<Record<string, string>>;
  /** The environment of the test process. Only its `NODE_OPTIONS` reaches a run. */
  readonly environment: Environment;
  /** Added to the environment of each run. A value here replaces one of the folder. */
  readonly env?: Readonly<Record<string, string>>;
  /** The flags of Node.js before the promptfoo command. */
  readonly nodeFlags?: readonly string[];
}

export declare class PromptfooFolder implements AsyncDisposable {
  static create(options: PromptfooFolderOptions): Promise<PromptfooFolder>;
  /** Runs `promptfoo <args>` in the folder. */
  run(
    args: readonly string[],
    options?: { readonly signal?: AbortSignal },
  ): Promise<Completed>;
  /** Runs `promptfoo eval` of `promptfooconfig.ts`, and gives its results. */
  eval(
    args?: readonly string[],
    options?: { readonly signal?: AbortSignal },
  ): Promise<EvaluateSummaryV3>;
  /** The content of a file of the folder, as UTF-8. */
  read(file: string): Promise<string>;
  /** Removes the folder. */
  [Symbol.asyncDispose](): Promise<void>;
}
```

The package takes promptfoo `^0.126.0`, which needs Node.js 22.22 or later.

## Documentation

- [ADR 0040](./docs/adr/0040-a-promptfoo-folder-takes-the-environment-and-passes-only-its-node-options-to-each-run.md): a promptfoo folder takes the environment and passes only its NODE_OPTIONS to each run.
