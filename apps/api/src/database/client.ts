import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { measureRequestPart } from '../instrumentation/request-timing';

type PgConnection = Awaited<ReturnType<PrismaPg['connect']>>;

type PgTransaction = Awaited<ReturnType<PgConnection['startTransaction']>>;

/** Times PostgreSQL calls without collecting statements or parameters. */
function timedQueries(database: PgConnection | PgTransaction) {
  return {
    provider: database.provider,
    adapterName: database.adapterName,
    queryRaw: (...args: Parameters<PgConnection['queryRaw']>) =>
      measureRequestPart('postgres', () => database.queryRaw(...args)),
    executeRaw: (...args: Parameters<PgConnection['executeRaw']>) =>
      measureRequestPart('postgres', () => database.executeRaw(...args)),
  };
}

/** Includes pool acquisition, transaction boundaries, and queries in request timing. */
async function timedConnection(adapter: PrismaPg) {
  const connection = await measureRequestPart('postgres', () => adapter.connect());

  return {
    ...timedQueries(connection),
    executeScript: (script: string) =>
      measureRequestPart('postgres', () => connection.executeScript(script)),
    getConnectionInfo: () => connection.getConnectionInfo(),
    dispose: () => connection.dispose(),
    async startTransaction(
      ...args: Parameters<PgConnection['startTransaction']>
    ): Promise<PgTransaction> {
      const tx = await measureRequestPart('postgres', () => connection.startTransaction(...args));

      return {
        ...timedQueries(tx),
        options: tx.options,
        commit: () => measureRequestPart('postgres', () => tx.commit()),
        rollback: () => measureRequestPart('postgres', () => tx.rollback()),
        createSavepoint: tx.createSavepoint?.bind(tx),
        rollbackToSavepoint: tx.rollbackToSavepoint?.bind(tx),
        releaseSavepoint: tx.releaseSavepoint?.bind(tx),
      };
    },
  };
}

/** The caller owns connection lifecycle; no database connection is made on import. */
export function createDatabaseClient(connectionString: string) {
  const adapter = new PrismaPg({ connectionString, max: 5, connectionTimeoutMillis: 5_000 });

  return new PrismaClient({
    adapter: {
      provider: adapter.provider,
      adapterName: adapter.adapterName,
      connect: () => timedConnection(adapter),
    },
  });
}
