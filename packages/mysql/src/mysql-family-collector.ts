import {
  type DatabaseCollector,
  inServer,
} from '@testrig/containers/databases';

/** The servers of the MySQL family. */
export type MysqlFamilyKind = 'mysql' | 'mariadb';

/** The image creates only root, from the root password in its environment. */
export const user = 'root';

export interface MysqlFamilyCollector extends DatabaseCollector {
  /** The client in the image. */
  readonly client: string;
  /** The kind of the server, which the label `KIND_LABEL` of its container holds. */
  readonly kind: MysqlFamilyKind;
}

/** Runs the image's client in the server's container. */
function mysqlFamily(
  kind: MysqlFamilyKind,
  client: string,
  passwordVariable: string,
): MysqlFamilyCollector {
  return {
    kind,
    client,
    execute: inServer(
      `exec ${client} -u${user} -p"$${passwordVariable}" --batch --skip-column-names --execute "$1"`,
    ),
    drop: (name) => `DROP DATABASE IF EXISTS \`${name}\``,
  };
}

export const mysql = mysqlFamily('mysql', 'mysql', 'MYSQL_ROOT_PASSWORD');
/** MariaDB 11 and later ship only the mariadb client, not mysql. */
export const mariadb = mysqlFamily(
  'mariadb',
  'mariadb',
  'MARIADB_ROOT_PASSWORD',
);
