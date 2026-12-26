// Writes .env.local with a new password, cookie secret and ingest key.
import { randomBytes, randomInt, scryptSync } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";

if (existsSync(".env.local") && !process.argv.includes("--force")) {
  console.log(".env.local already exists, so nothing changed. Run `npm run setup -- --force` to replace it.");
  process.exit(0);
}

const letters = "abcdefghjkmnpqrstuvwxyz23456789";
const group = () => Array.from({ length: 5 }, () => letters[randomInt(letters.length)]).join("");
const password = process.env.PASSWORD || [group(), group(), group()].join("-");
const salt = randomBytes(16).toString("hex");
const ingestKey = randomBytes(32).toString("base64url");

writeFileSync(
  ".env.local",
  [
    `APP_PASSWORD_HASH=scrypt:${salt}:${scryptSync(password, salt, 32).toString("hex")}`,
    `SESSION_SECRET=${randomBytes(32).toString("base64url")}`,
    `INGEST_KEY=${ingestKey}`,
    "",
  ].join("\n"),
  { mode: 0o600 },
);

console.log(`Your sign-in password: ${password}`);
console.log("Save it in your password manager. It is not stored anywhere, only a hash of it is.");
console.log("The key for the Shortcut and the email script is INGEST_KEY in .env.local.");
