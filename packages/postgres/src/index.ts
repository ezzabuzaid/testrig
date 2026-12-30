export type { DockerTestbedOptions } from '@testrig/containers';
export type { Database, DatabaseOptions } from '@testrig/containers/databases';

export {
  Postgres,
  type PostgresDatabase,
  type PostgresOptions,
  type PostgresPoolOptions,
  type PostgresTemplate,
  type PostgresTemplateOptions,
  postgresPool,
} from './postgres.ts';
