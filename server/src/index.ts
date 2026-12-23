import { env } from "./config/env.js";
import { createDbConnection } from "./db/index.js";
import { createApp } from "./app.js";

const conn = createDbConnection(env.DATABASE_URL);
const app = createApp(conn.db, env);

const port = Number(process.env.PORT || env.PORT);
const host = "0.0.0.0";

console.log(`Starting Twiggy Genie server on http://${host}:${port} (env=${env.NODE_ENV})...`);

const server = app.listen(port, host, () => {
  console.log(
    `Twiggy Genie server listening on http://${host}:${port} (env=${env.NODE_ENV})`
  );
});

async function shutdown(signal: string) {
  console.log(`Received ${signal}, shutting down gracefully...`);
  server.close(async () => {
    await conn.close();
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
