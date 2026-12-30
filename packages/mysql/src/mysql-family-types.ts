// The types that the declarations of both entries use: each entry exports them,
// so a test that imports one entry can name them.
export type { DockerTestbedOptions } from '@testrig/containers';
export type {
  Database,
  DatabaseCollector,
  DatabaseOptions,
  OwnedPool,
} from '@testrig/containers/databases';

export type {
  MysqlFamilyCollector,
  MysqlFamilyKind,
} from './mysql-family-collector.ts';
export type {
  MysqlFamilyDatabase,
  MysqlFamilyServer,
  PoolAccount,
  PoolServer,
} from './mysql-family-server.ts';
