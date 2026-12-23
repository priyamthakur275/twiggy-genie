import pg from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema.js";

const { Pool } = pg;

export type DbClient = NodePgDatabase<typeof schema>;

export interface DbConnection {
  pool: pg.Pool;
  db: DbClient;
  close: () => Promise<void>;
}

function shouldUseSsl(connectionString: string): boolean {
  return (
    connectionString.includes("neon.tech") ||
    connectionString.includes("sslmode=require") ||
    connectionString.includes("supabase.co")
  );
}

export function createDbConnection(connectionString: string): DbConnection {
  const pool = new Pool({
    connectionString,
    ssl: shouldUseSsl(connectionString)
      ? { rejectUnauthorized: true }
      : undefined,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  // Hosted Postgres closes idle connections. Without a listener, Node treats
  // that as an uncaught error and the whole server exits. The pool reconnects itself.
  pool.on("error", (err) => {
    console.error("Idle database connection lost:", err.message);
  });

  // The pool listens only to idle connections. One that is lost in the middle of a transaction
  // needs its own listener, or the whole server exits. The query itself still fails.
  pool.on("connect", (client) => {
    client.on("error", (err) => console.error("Database connection lost during a query:", err.message));
  });

  const db = drizzle(pool, { schema });

  return {
    pool,
    db,
    close: async () => {
      await pool.end();
    },
  };
}
