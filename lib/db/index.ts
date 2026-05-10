import { Pool, type PoolClient, type QueryResultRow } from "pg";

declare global {
  // eslint-disable-next-line no-var
  var __pushTheButtonPool: Pool | undefined;
}

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is required");
}

export const db =
  global.__pushTheButtonPool ??
  new Pool({
    connectionString
  });

if (process.env.NODE_ENV !== "production") {
  global.__pushTheButtonPool = db;
}

export async function withTransaction<T>(
  run: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await db.connect();

  try {
    await client.query("BEGIN");
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function one<T extends QueryResultRow>(
  client: PoolClient,
  sql: string,
  values: unknown[] = []
): Promise<T> {
  const result = await client.query<T>(sql, values);

  if ((result.rowCount ?? 0) !== 1) {
    throw new Error(`Expected one row but received ${result.rowCount}`);
  }

  return result.rows[0];
}
