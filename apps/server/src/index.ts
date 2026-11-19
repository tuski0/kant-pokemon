import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { openDb, runMigrations } from "./db/index.js";

const config = loadConfig();
const db = openDb(config.dbPath);
const ran = runMigrations(db);
const app = buildApp(db);

app.log.info({ dbPath: config.dbPath, migrationsApplied: ran }, "database ready");

const shutdown = async () => {
  await app.close();
  db.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await app.listen({ port: config.port, host: config.host });
