// LOCAL TESTS ONLY – stand-in for @vercel/blob and @vercel/blob/client (server side).
// Stores files in FAKE_BLOB_DIR and serves them through dev/server.mjs under /dev/blob/.
import { mkdir, stat, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const DIR = process.env.FAKE_BLOB_DIR;
const BASE = process.env.FAKE_BLOB_BASE || "http://127.0.0.1:3000/dev/blob/";
const toPath = (urlOrPath) => String(urlOrPath).replace(BASE, "").split("?")[0];
const toFile = (p) => {
  if (p.includes("..")) throw new Error("bad path");
  return join(DIR, ...p.split("/"));
};

class BlobNotFoundError extends Error {
  constructor() {
    super("The requested blob does not exist");
    this.name = "BlobNotFoundError";
  }
}

export async function put(pathname, body) {
  const file = toFile(pathname);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, body);
  return { url: BASE + pathname, downloadUrl: BASE + pathname + "?download=1", pathname };
}

export async function head(urlOrPath) {
  const pathname = toPath(urlOrPath);
  try {
    const s = await stat(toFile(pathname));
    return { url: BASE + pathname, downloadUrl: BASE + pathname + "?download=1", pathname, size: s.size, uploadedAt: s.mtime };
  } catch {
    throw new BlobNotFoundError();
  }
}

export async function del(url) {
  await unlink(toFile(toPath(url)));
}

export async function handleUpload({ body, onBeforeGenerateToken }) {
  if (body?.type !== "blob.generate-client-token") throw new Error("unsupported event");
  const { pathname, clientPayload, multipart } = body.payload;
  const opts = await onBeforeGenerateToken(pathname, clientPayload, multipart);
  const clientToken = "fake:" + Buffer.from(JSON.stringify({ pathname, max: opts.maximumSizeInBytes })).toString("base64url");
  return { type: "blob.generate-client-token", clientToken };
}

// presigned flow (default on Vercel without BLOB_READ_WRITE_TOKEN)
export async function issueSignedToken({ pathname, operations, maximumSizeInBytes }) {
  if (!operations?.includes("put")) throw new Error("fake: put operation expected");
  return "fake:" + Buffer.from(JSON.stringify({ pathname, max: maximumSizeInBytes })).toString("base64url");
}

export async function handleUploadPresigned({ body, getSignedToken, webhookPublicKey }) {
  if (!(webhookPublicKey ?? process.env.BLOB_WEBHOOK_PUBLIC_KEY)) throw new Error("Missing webhook public key"); // same as the real SDK
  const { pathname, clientPayload, multipart } = body?.payload || {};
  const { token } = await getSignedToken(pathname, clientPayload, multipart);
  return { type: "blob.generate-presigned-url", token };
}

// used by dev/server.mjs for the browser PUT
export function checkClientToken(token) {
  if (!String(token).startsWith("fake:")) return null;
  return JSON.parse(Buffer.from(token.slice(5), "base64url").toString());
}
