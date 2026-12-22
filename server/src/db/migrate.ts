import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { env } from "../config/env.js";
import { createDbConnection } from "./index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_FOLDER = path.resolve(__dirname, "../../drizzle");

export async function runMigrations(databaseUrl: string): Promise<void> {
  const conn = createDbConnection(databaseUrl);
  try {
    await migrate(conn.db, { migrationsFolder: MIGRATIONS_FOLDER });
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
