// Admin login for the upload page – works without any Vercel setting:
//   api/_password.js holds a PBKDF2 hash of the admin password (change it with Passwort-aendern.ps1).
//   Optional: the Vercel env var ADMIN_PASSWORD (at least 12 characters) overrides the file.
// No session secret is needed: the admin page sends the password with every admin request
// (header X-Admin-Password, HTTPS only) and the server checks it against the hash.
import { createHash, pbkdf2, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { ADMIN_PASSWORD_HASH } from "./_password.js";

const pbkdf2Async = promisify(pbkdf2);
const okCache = new Map(); // sha256(password) → expiry; avoids recomputing PBKDF2 on every request
const CACHE_MS = 10 * 60_000;

function envPassword() {
  const pw = process.env.ADMIN_PASSWORD || "";
  return pw.length >= 12 ? pw : "";
}

function parsedHash() {
  const m = /^pbkdf2-sha256\$(\d+)\$([A-Za-z0-9+/=]+)\$([A-Za-z0-9+/=]+)$/.exec(ADMIN_PASSWORD_HASH || "");
  return m ? { iterations: Number(m[1]), salt: Buffer.from(m[2], "base64"), hash: Buffer.from(m[3], "base64") } : null;
}

function safeEqual(a, b) {
  const x = Buffer.isBuffer(a) ? a : Buffer.from(String(a));
  const y = Buffer.isBuffer(b) ? b : Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

export function adminConfigured() {
  return Boolean(envPassword() || parsedHash());
}

/** true if the password is correct. Wrong attempts are slowed down. */
export async function checkPassword(password) {
  password = String(password || "");
  let ok = false;
  if (password.length >= 12 && password.length <= 200) {
    const env = envPassword();
    const cacheKey = createHash("sha256").update(`${env ? "env" : ADMIN_PASSWORD_HASH}:${password}`).digest("hex");
    if ((okCache.get(cacheKey) || 0) > Date.now()) return true;
    if (env) ok = safeEqual(password, env);
    else {
      const h = parsedHash();
      if (h) ok = safeEqual(await pbkdf2Async(Buffer.from(password, "utf8"), h.salt, h.iterations, h.hash.length, "sha256"), h.hash);
    }
    if (ok) okCache.set(cacheKey, Date.now() + CACHE_MS);
  }
  if (!ok) await new Promise((r) => setTimeout(r, 800)); // slows down password guessing
  return ok;
}

/** Password sent by the admin page. */
export function passwordFrom(req) {
  const h = req.headers["x-admin-password"];
  return typeof h === "string" ? decodeURIComponent(h) : "";
}
