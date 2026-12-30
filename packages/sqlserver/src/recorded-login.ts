import type { CancelOptions, Container } from '@zukhruf/docker';

import type { DockerTestbed } from '@testrig/containers';
import { recordUndo } from '@testrig/containers/databases';

import { dropLogin, sqlserver } from './sqlserver-collector.ts';

/**
 * Creates the login `login` of the SQL Server `server`, with its user in
 * `database`, with `create`, after the undo step that drops it when this
 * process ends first. A login belongs to the server, so the drop of its
 * database leaves it (ADR 0054). The last step of a container runs first, so
 * the login goes before its database. A `create` that rejects drops the login
 * with `drop` and removes the step, then rejects. The disposal drops the
 * login, then removes its step; a drop that fails rejects and keeps the step.
 */
export async function createRecordedLogin(
  testbed: DockerTestbed,
  server: Container,
  database: string,
  login: string,
  drop: () => Promise<void>,
  create: () => Promise<unknown>,
  cancel: CancelOptions = {},
): Promise<AsyncDisposable> {
  const step = await recordUndo(
    testbed,
    server,
    sqlserver.execute(dropLogin(login, database)),
    cancel,
  );
  const disposal = async () => {
    await drop();
    await step.keep();
  };
  await using failed = new AsyncDisposableStack();
  failed.defer(disposal);
  await create();
  failed.move();
  return { [Symbol.asyncDispose]: disposal };
}
