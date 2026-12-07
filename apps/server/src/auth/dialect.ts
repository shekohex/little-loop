/**
 * Kysely dialect over a Durable Object's synchronous SQLite storage, so Better
 * Auth can persist on self-hosted workerd without D1 or an external database.
 */
import {
  type CompiledQuery,
  type DatabaseConnection,
  type Dialect,
  type Driver,
  type QueryResult,
  SqliteAdapter,
  SqliteIntrospector,
  SqliteQueryCompiler,
} from "kysely";

const toStorageValue = (value: unknown) => {
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value instanceof Date) return value.toISOString();
  if (value === undefined) return null;
  return value;
};

class Connection implements DatabaseConnection {
  readonly #sql: SqlStorage;

  constructor(sql: SqlStorage) {
    this.#sql = sql;
  }

  executeQuery<R>({ sql, parameters }: CompiledQuery): Promise<QueryResult<R>> {
    const cursor = this.#sql.exec(sql, ...parameters.map(toStorageValue));
    const rows = cursor.toArray() as R[];
    // `rowsWritten` also counts index writes, so ask SQLite for the row count.
    const changes = /^\s*(insert|update|delete)/i.test(sql)
      ? BigInt(this.#sql.exec<{ n: number }>("SELECT changes() AS n").one().n)
      : undefined;
    return Promise.resolve({ rows, numAffectedRows: changes });
  }

  streamQuery<R>(): AsyncIterableIterator<QueryResult<R>> {
    throw new Error("Streaming queries are not supported on Durable Object SQLite");
  }
}

const interactiveTransaction = () =>
  Promise.reject(new Error("Durable Object SQLite has no interactive SQL transactions"));

export const durableObjectDialect = (sql: SqlStorage): Dialect => {
  const connection = new Connection(sql);
  const driver: Driver = {
    init: () => Promise.resolve(),
    acquireConnection: () => Promise.resolve(connection),
    beginTransaction: interactiveTransaction,
    commitTransaction: interactiveTransaction,
    rollbackTransaction: interactiveTransaction,
    releaseConnection: () => Promise.resolve(),
    destroy: () => Promise.resolve(),
  };
  return {
    createAdapter: () => new SqliteAdapter(),
    createDriver: () => driver,
    createQueryCompiler: () => new SqliteQueryCompiler(),
    createIntrospector: (db) => new SqliteIntrospector(db),
  };
};
