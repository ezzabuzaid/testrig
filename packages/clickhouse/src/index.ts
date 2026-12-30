import { poll } from '@zukhruf/async';
import type { CancelOptions } from '@zukhruf/docker';

import {
  type DedicatedServer,
  DockerTestbed,
  type DockerTestbedOptions,
} from '@testrig/containers';
import { succeeded } from '@testrig/containers/databases';

export type {
  DedicatedServer,
  DockerTestbedOptions,
  ServiceContainer,
} from '@testrig/containers';

/** Each start owns a dedicated ClickHouse server and its disposable container. */
export class ClickHouse {
  readonly #docker: DockerTestbed;
  readonly #image: string;

  constructor({
    environment,
    image,
  }: DockerTestbedOptions & { image: string }) {
    this.#docker = new DockerTestbed({ environment });
    this.#image = image;
  }

  /** The signal ends each wait of the start. */
  start(cancel: CancelOptions = {}): Promise<DedicatedServer> {
    return this.#docker.serve(
      {
        Image: this.#image,
        Env: ['CLICKHOUSE_SKIP_USER_SETUP=1'],
      },
      {
        internalPort: 8123,
        ...cancel,
        // The server logs to /var/log/clickhouse-server, so its console
        // gets no ready line: poll a query, within the limit of the wait.
        wait: {
          until: async (service, signal) => {
            await poll(
              () =>
                succeeded(
                  service.container,
                  ['clickhouse-client', '--query', 'SELECT 1'],
                  { signal },
                ).catch((error: unknown) => {
                  // The server is not up yet, or the wait ended, which
                  // the poll sees at its signal.
                  if (error instanceof TypeError) throw error;
                  return undefined;
                }),
              { interval: 250, signal, clock: globalThis },
            );
          },
          timeout: 60_000,
        },
      },
    );
  }
}
