// Creates the tables on the Postgres server at DATABASE_URL. Safe to run again.
import { readFile } from "node:fs/promises";
import pg from "pg";

if (!process.env.DATABASE_URL) {
  if (process.argv.includes("--if-set")) {
    console.log("DATABASE_URL is not set yet, so no tables were made. Connect a database, then deploy again.");
    process.exit(0);
  }
  console.error("Set DATABASE_URL first.");
  process.exit(1);
}
if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") {
  console.log("This is a preview, so the database was left as it is.");
  process.exit(0);
}
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
await client.query(await readFile(new URL("../lib/schema.sql", import.meta.url), "utf8"));
await client.end();
console.log("The tables are ready.");
