// Storage in Vercel Blob (free "database" for files on Vercel).
//   releases/<kind>/<version>/<file>   the uploaded installers
//   meta/index.json                    list of all versions (version, notes, size, checksum, …)
// Authentication is automatic once a Blob store is connected to the project (Vercel provides OIDC credentials).
// BLOB_READ_WRITE_TOKEN is optional; if present, the classic token-based browser upload is used.

export const PRODUCTS = {
  app: { label: "Performance Center", filePrefix: "Redline-Performance-Center-Setup-" },
  chatbot: { label: "Chat Bot", filePrefix: "Redline-Chat-Bot-" },
};
export const ALLOWED_EXT = [".exe", ".msi", ".zip"];
export const VERSION_RE = /^\d{1,4}\.\d{1,4}\.\d{1,4}(?:-[0-9A-Za-z.]{1,20})?$/;
export const MAX_FILE_BYTES = 900 * 1024 * 1024; // the free Blob plan has 1 GB in total
const INDEX_PATH = "meta/index.json";

// Local test server only: FAKE_BLOB_MODULE points to a stand-in that stores files on disk.
export const blobSdk = () => (process.env.FAKE_BLOB_MODULE ? import(process.env.FAKE_BLOB_MODULE) : import("@vercel/blob"));
export const blobClientSdk = () => (process.env.FAKE_BLOB_MODULE ? import(process.env.FAKE_BLOB_MODULE) : import("@vercel/blob/client"));

/** "token": classic client upload (needs BLOB_READ_WRITE_TOKEN) · "presigned": works with the default store connection */
export const uploadMode = () => (process.env.BLOB_READ_WRITE_TOKEN ? "token" : "presigned");

export function kindFrom(req) {
  const kind = new URL(req.url, "http://localhost").searchParams.get("kind") || "app";
  return PRODUCTS[kind] ? kind : null;
}

/** Expected storage path of an upload, e.g. releases/app/1.2.0/Redline-Performance-Center-Setup-1.2.0.exe */
export function releasePath(kind, version, ext) {
  return `releases/${kind}/${version}/${PRODUCTS[kind].filePrefix}${version}${ext}`;
}

export function parseReleasePath(pathname) {
  const m = /^releases\/([a-z]+)\/([^/]+)\/([^/]+)$/.exec(pathname || "");
  if (!m || !PRODUCTS[m[1]] || !VERSION_RE.test(m[2])) return null;
  const ext = m[3].slice(m[3].lastIndexOf(".")).toLowerCase();
  if (!ALLOWED_EXT.includes(ext)) return null;
  // exact name, or the same name with a random suffix that Blob may append (…-1.2.0-AbC123.exe)
  const base = `${PRODUCTS[m[1]].filePrefix}${m[2]}`;
  const name = m[3].slice(0, -ext.length);
  if (name !== base && !(name.startsWith(base + "-") && /^[A-Za-z0-9]{1,40}$/.test(name.slice(base.length + 1)))) return null;
  return { kind: m[1], version: m[2], ext };
}

// ---------- index ----------
export async function readIndex() {
  const { head } = await blobSdk();
  let info;
  try {
    info = await head(INDEX_PATH);
  } catch (err) {
    if (/not.?found/i.test(err?.name || "") || /not.?found|does not exist/i.test(err?.message || "")) return [];
    throw err;
  }
  // The query parameter skips stale CDN copies right after a change.
  const r = await fetch(`${info.url}?v=${encodeURIComponent(new Date(info.uploadedAt).getTime())}`, { cache: "no-store" });
  if (!r.ok) throw new Error(`Index could not be read (${r.status})`);
  const data = await r.json();
  return Array.isArray(data) ? data : [];
}

export async function writeIndex(items) {
  const { put } = await blobSdk();
  await put(INDEX_PATH, JSON.stringify(items, null, 2), {
    access: "public",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
  });
}

export async function blobHead(url) {
  const { head } = await blobSdk();
  return head(url);
}

export async function blobDelete(url) {
  const { del } = await blobSdk();
  await del(url);
}

// ---------- shaping ----------
function versionKey(v) {
  const [core, pre = ""] = v.split(/-(.*)/s);
  return { nums: core.split(".").map(Number), pre };
}

export function compareVersions(a, b) {
  const x = versionKey(a), y = versionKey(b);
  for (let i = 0; i < 3; i++) if (x.nums[i] !== y.nums[i]) return x.nums[i] - y.nums[i];
  if (!x.pre && y.pre) return 1; // 1.2.0 is newer than 1.2.0-beta
  if (x.pre && !y.pre) return -1;
  return x.pre.localeCompare(y.pre, "en", { numeric: true });
}

/** Public list of one product, newest first; "latest" = newest final version (pre-releases only if nothing else). */
export function publicList(items, kind) {
  const list = items
    .filter((r) => r.kind === kind)
    .sort((a, b) => compareVersions(b.version, a.version))
    .map((r) => ({
      version: r.version,
      notes: r.notes || "",
      file_name: r.file_name,
      size: r.size || 0,
      sha256: r.sha256 || "",
      uploaded_at: r.uploaded_at || null,
      url: r.download_url || r.url,
      prerelease: r.version.includes("-"),
      latest: false,
    }));
  const latest = list.find((r) => !r.prerelease) || list[0];
  if (latest) latest.latest = true;
  return list;
}

// ---------- http helpers ----------
export function sendJson(res, status, body, cacheSeconds = 0) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  // Browsers always ask again (no stale lists after an upload); only Vercel's CDN keeps a short copy,
  // so visitors don't trigger a storage read on every page view.
  res.setHeader("Cache-Control", cacheSeconds ? "public, max-age=0, must-revalidate" : "no-store");
  if (cacheSeconds) res.setHeader("Vercel-CDN-Cache-Control", `max-age=${cacheSeconds}, stale-while-revalidate=600`);
  res.end(JSON.stringify(body));
}

export async function readJson(req) {
  // On Vercel req.body is already parsed; the local test server passes the raw stream.
  if (req.body !== undefined) return typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const text = Buffer.concat(chunks).toString("utf-8");
  return text ? JSON.parse(text) : {};
}
