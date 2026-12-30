import type { CancelOptions, Container } from '@zukhruf/docker';
import type { UndoStep } from '@zukhruf/docker-reaper';

import { pullingMissingImages } from '../pull-missing-images.ts';
import { type DockerTestbed, processOwner } from '../testbed.ts';
import { type DatabaseCollector, databaseName } from './collector.ts';

/** A database that `database()` created in a shared server. */
export interface SharedDatabase {
  readonly name: string;
  /**
   * Drops the database, then removes its undo step. A drop that fails rejects
   * and keeps the step, so the database goes when this process ends.
   */
  drop(): Promise<void>;
  /**
   * Removes the undo step and keeps the database, as the Orphan deletion
   * policy of Kubernetes keeps a dependent: the server owns the database from
   * then on.
   */
  orphan(): Promise<void>;
}

/**
 * Creates a database with `create` in the shared server `server`, after the
 * undo step that drops it when this process ends first. The step names the
 * server's id, not its name: a server that a later process starts for the same
 * request has the same name and does not hold this database. A `create` that
 * rejects drops the database with `drop` if it exists and removes the step,
 * then rejects. `drop` drops the database `name` if it exists, and resolves when
 * the server is gone or stopped, which took its databases with it. The signal
 * ends the wait for the step, and `create` takes it itself.
 */
export async function createSharedDatabase(
  testbed: DockerTestbed,
  collector: DatabaseCollector,
  server: Container,
  drop: (name: string) => Promise<void>,
  create: (name: string) => Promise<unknown>,
  cancel: CancelOptions = {},
): Promise<SharedDatabase> {
  const name = databaseName();
  const step = await recordUndo(
    testbed,
    server,
    collector.execute(collector.drop(name)),
    cancel,
  );
  const database: SharedDatabase = {
    name,
    async drop() {
      await drop(name);
      await step.keep();
    },
    orphan: () => step.keep(),
  };
  await using failed = new AsyncDisposableStack();
  failed.defer(() => database.drop());
  await create(name);
  failed.move();
  return database;
}

/**
 * Records `command`, which runs in `server` when this process ends before the
 * step does. A caller that does the undo itself ends the step with `keep()`,
 * never with its disposal, because that runs the command: SQL Server, for
 * example, drops through mssql, since sqlcmd crashes at times (#6803, #7475).
 */
export async function recordUndo(
  testbed: DockerTestbed,
  server: Container,
  command: string[],
  cancel: CancelOptions,
): Promise<UndoStep> {
  return pullingMissingImages(
    await testbed.client(cancel),
    async () => {
      const owner = await processOwner(testbed, cancel);
      return owner.undoIn(server, command, cancel);
    },
    cancel,
  );
}
