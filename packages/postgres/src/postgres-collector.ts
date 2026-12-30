import {
  type DatabaseCollector,
  inServer,
} from '@testrig/containers/databases';

/** The kind of this package's servers, which the label `KIND_LABEL` of a container holds. */
export const KIND = 'postgres';

/** Runs `psql` in the server's container. */
export const postgres: DatabaseCollector = {
  execute: inServer(
    'exec psql -U "${POSTGRES_USER:-postgres}" -d postgres -v ON_ERROR_STOP=1 -At -c "$1"',
  ),
  drop: (name) => `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`,
};
