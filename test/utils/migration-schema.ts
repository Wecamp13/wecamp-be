import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import type { DataSourceOptions } from 'typeorm';

const testDatabase = {
  host: process.env.TEST_DB_HOST,
  port: Number(process.env.TEST_DB_PORT ?? 5432),
  username: process.env.TEST_DB_USERNAME,
  password: process.env.TEST_DB_PASSWORD,
  database: process.env.TEST_DB_DATABASE,
};

// Migration specs are skipped unless TEST_DB_* points at a disposable database.
export const hasTestDatabase = Boolean(
  testDatabase.host && testDatabase.username && testDatabase.database,
);

export type MigrationSchema = {
  dataSource: DataSource;
  // Statements synchronize would still run for the tables under test.
  pendingQueries: () => Promise<string[]>;
  // Index definitions of one table, ordered by name. The schema builder ignores
  // index conditions and column order, so specs compare these as well.
  indexDefinitions: (table: string) => Promise<string[]>;
  drop: () => Promise<void>;
};

async function runOnce(query: string): Promise<void> {
  const connection = new DataSource({ type: 'postgres', ...testDatabase });
  await connection.initialize();
  try {
    await connection.query(query);
  } finally {
    await connection.destroy();
  }
}

// Creates a throwaway schema and builds the given entities the way synchronize
// would, except the tables under test: those are left to the migration.
export async function createMigrationSchema(
  entities: DataSourceOptions['entities'],
  tablesUnderTest: string[],
): Promise<MigrationSchema> {
  const schemaName = `migration_test_${randomUUID().replaceAll('-', '')}`;
  const touchesTablesUnderTest = (query: string) =>
    tablesUnderTest.some((table) => query.includes(`"${table}"`));

  const dataSource = new DataSource({
    type: 'postgres',
    ...testDatabase,
    // uuid_generate_v4() is not on this search_path; gen_random_uuid() is built in.
    uuidExtension: 'pgcrypto',
    entities,
    synchronize: false,
    extra: { options: `-c search_path=${schemaName}` },
  });
  const drop = async () => {
    if (dataSource.isInitialized) await dataSource.destroy();
    await runOnce(`DROP SCHEMA "${schemaName}" CASCADE`);
  };
  const schemaDiff = async () =>
    (await dataSource.driver.createSchemaBuilder().log()).upQueries;

  await runOnce(`CREATE SCHEMA "${schemaName}"`);
  try {
    await dataSource.initialize();
    for (const { query, parameters } of await schemaDiff()) {
      if (!touchesTablesUnderTest(query)) {
        await dataSource.query(query, parameters);
      }
    }
  } catch (error) {
    // The caller never gets a drop() to call. A failing cleanup must not hide
    // the original error.
    await drop().catch(() => undefined);
    throw error;
  }

  return {
    dataSource,
    pendingQueries: async () => (await schemaDiff()).map(({ query }) => query),
    indexDefinitions: async (table) => {
      const indexes: Array<{ indexdef: string }> = await dataSource.query(
        `SELECT "indexdef" FROM "pg_indexes"
         WHERE "schemaname" = $1 AND "tablename" = $2 ORDER BY "indexname"`,
        [schemaName, table],
      );
      return indexes.map(({ indexdef }) =>
        indexdef.replace(`${schemaName}.`, ''),
      );
    },
    drop,
  };
}

// The user, pet and clinic seeders read the accounts from the environment.
export function setSeedAccounts(): void {
  for (const role of ['ADMIN', 'PARTNER', 'CUSTOMER']) {
    process.env[`SEED_${role}_EMAIL`] = `${role.toLowerCase()}@seed.test`;
    process.env[`SEED_${role}_PASSWORD`] = randomUUID();
  }
}
