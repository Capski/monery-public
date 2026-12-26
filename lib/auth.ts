import { createHash, createHmac, scrypt, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";

const COOKIE = "monery_session";
const SESSION_DAYS = 90;
const MAX_FAILURES = 8;

function setting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Run "npm run setup" first.`);
  return value;
}

const digest = (text: string) => createHash("sha256").update(text).digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

/** The host may hold either the password itself or only its hash. */
const storedPassword = () => process.env.APP_PASSWORD_HASH || setting("APP_PASSWORD");

// The stored password is part of the signature, so a new password signs every device out.
const sign = (expires: string) =>
  createHmac("sha256", setting("SESSION_SECRET")).update(`${expires}.${storedPassword()}`).digest("base64url");

async function isPassword(password: string): Promise<boolean> {
  if (!process.env.APP_PASSWORD_HASH) return same(password, setting("APP_PASSWORD"));
  const [, salt, expected] = process.env.APP_PASSWORD_HASH.split(":");
  const actual = await new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 32, (error, key) => (error ? reject(error) : resolve(key))));
  return same(actual.toString("hex"), expected);
}

export async function isSignedIn(): Promise<boolean> {
  const [expires, signature] = ((await cookies()).get(COOKIE)?.value ?? "").split(".");
  return Boolean(expires && signature) && same(signature, sign(expires)) && Number(expires) > Date.now();
}

/** Every page and every action that touches the data calls this first. */
export async function requireUser(): Promise<void> {
  if (!(await isSignedIn())) redirect("/login");
}

export async function signIn(password: string): Promise<"ok" | "wrong" | "wait"> {
  const store = await db();
  const head = await headers();
  const ip = createHmac("sha256", setting("SESSION_SECRET"))
    .update(head.get("x-forwarded-for")?.split(",")[0].trim() ?? "local").digest("base64url");
  await store.query("delete from login_failures where at < now() - interval '15 minutes'");
  // The attempt is counted before the password is checked, so parallel tries cannot slip past the limit.
  await store.query("insert into login_failures (ip_hash) values ($1)", [ip]);
  const [{ count }] = await store.query<{ count: number }>(
    "select count(*)::int as count from login_failures where ip_hash = $1", [ip]);
  if (count > MAX_FAILURES) return "wait";

  if (!(await isPassword(password))) return "wrong";

  await store.query("delete from login_failures where ip_hash = $1", [ip]);
  const expires = String(Date.now() + SESSION_DAYS * 86_400_000);
  (await cookies()).set(COOKIE, `${expires}.${sign(expires)}`, {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: SESSION_DAYS * 86_400,
    secure: Boolean(process.env.VERCEL) || head.get("x-forwarded-proto") === "https",
  });
  return "ok";
}

export async function signOut(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

/** Checks the key that the bank email script and the iPhone send. */
export function hasIngestKey(request: Request): boolean {
  const sent = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1].trim();
  return Boolean(sent) && same(sent!, setting("INGEST_KEY"));
}
