import assert from 'node:assert/strict';

import { Command, ExitError } from '@zukhruf/process';

import { notInstalled } from '@testrig/not-installed';
import { test } from '@testrig/parameterized';

/** Imports the entry at `url` in a process that sees `hidden` as not installed. */
async function importEntry(url: string, hidden: string): Promise<void> {
  const run = await new Command(
    process.execPath,
    [
      '--import',
      notInstalled(hidden),
      '--input-type=module',
      '--eval',
      `await import(${JSON.stringify(url)});`,
    ],
    { env: process.env, clock: globalThis },
  ).run();
  if (run.exitCode !== 0) throw new ExitError(`the import of ${url}`, run);
}

void test.each(
  [
    ['@testrig/mysql', 'mysql2', 'mariadb'],
    ['@testrig/mysql/mariadb', 'mariadb', 'mysql2'],
  ] as const,
  ([entry, driver, other]) =>
    test(`${entry} needs only its own driver, ${driver}`, async () => {
      // Arrange
      const url = import.meta.resolve(entry);

      // Act and Assert
      await importEntry(url, other);
      await assert.rejects(
        importEntry(url, driver),
        (error: unknown) =>
          Error.isError(error) &&
          'stderr' in error &&
          String(error.stderr).includes(`Cannot find package '${driver}'`),
      );
    }),
);
