import path from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { env } from "../config/env.js";
import { createDbConnection } from "./index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_FOLDER = path.resolve(__dirname, "../../drizzle");
const MIGRATION_LOCK_KEY = 420261222;

export async function runMigrations(databaseUrl: string): Promise<void> {
  const conn = createDbConnection(databaseUrl);
  try {
    // Serialize concurrent migrators (e.g. parallel test workers or multi-replica startup).
    await conn.db.execute(sql`SELECT pg_advisory_lock(${MIGRATION_LOCK_KEY})`);
    try {
      await migrate(conn.db, { migrationsFolder: MIGRATIONS_FOLDER });
    } finally {
      await conn.db.execute(
        sql`SELECT pg_advisory_unlock(${MIGRATION_LOCK_KEY})`
      );
    }
  } finally {
    await conn.close();
  }
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  runMigrations(env.DATABASE_URL)
    .then(() => {
      console.log("Migrations applied successfully.");
    })
    .catch((err) => {
      console.error("Migration failed:", err);
      process.exit(1);
    });
}
