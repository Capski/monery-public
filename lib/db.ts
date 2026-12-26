import { readFile } from "node:fs/promises";
import path from "node:path";

type Row = Record<string, unknown>;
export interface Sql {
  query<T = Row>(text: string, params?: unknown[]): Promise<T[]>;
}
interface Database extends Sql {
  transaction<T>(work: (sql: Sql) => Promise<T>): Promise<T>;
}

/** True when the app runs on its own local database rather than on a Postgres server. */
export const isLocal = !process.env.DATABASE_URL;
export const hasSampleData = isLocal && process.env.SAMPLE_DATA !== "off";

async function connect(): Promise<Database> {
  if (process.env.DATABASE_URL) {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
    return {
      query: async <T>(text: string, params?: unknown[]) => (await pool.query(text, params)).rows as T[],
      transaction: async (work) => {
        const client = await pool.connect();
        try {
          await client.query("begin");
          const result = await work({
            query: async <T>(text: string, params?: unknown[]) => (await client.query(text, params)).rows as T[],
          });
          await client.query("commit");
          return result;
        } catch (error) {
          await client.query("rollback");
          throw error;
        } finally {
          client.release();
        }
      },
    };
  }

  if (process.env.VERCEL) throw new Error("DATABASE_URL is not set.");

  const { PGlite } = await import("@electric-sql/pglite");
  const lite = process.env.LOCAL_DB === "memory" ? new PGlite() : new PGlite(path.join(process.cwd(), ".data"));
  await lite.exec(await readFile(path.join(process.cwd(), "lib/schema.sql"), "utf8"));
  const database: Database = {
    query: async <T>(text: string, params?: unknown[]) => (await lite.query(text, params)).rows as T[],
    transaction: (work) =>
      lite.transaction((tx) =>
        work({ query: async <T>(text: string, params?: unknown[]) => (await tx.query(text, params)).rows as T[] }),
      ) as never,
  };
  if (hasSampleData) {
    const { addSampleData } = await import("./sample");
    await addSampleData(database);
  }
  return database;
}

// Kept on globalThis so that the dev server's reloads do not open the database twice.
const store = globalThis as typeof globalThis & { moneryDb?: Promise<Database> };

export function db(): Promise<Database> {
  store.moneryDb ??= connect().catch((error) => {
    store.moneryDb = undefined;
    throw error;
  });
  return store.moneryDb;
}
