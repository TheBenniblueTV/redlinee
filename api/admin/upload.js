// POST /api/admin/upload — hands out a short-lived upload permission so the browser can send the (large) file
// straight to Vercel Blob. Vercel functions only accept 4.5 MB per request, installers are much bigger.
// The admin password travels in clientPayload and is checked before any upload is allowed.
//   default:  presigned upload (handleUploadPresigned) – works with the automatic store connection (OIDC)
//   optional: classic client upload (handleUpload) when BLOB_READ_WRITE_TOKEN exists
import { checkPassword } from "../_auth.js";
import { MAX_FILE_BYTES, blobClientSdk, blobSdk, parseReleasePath, readIndex, readJson, sendJson, uploadMode } from "../_store.js";

async function authorize(pathname, clientPayload) {
  let payload = {};
  try {
    payload = JSON.parse(clientPayload || "{}");
  } catch {}
  if (!(await checkPassword(payload.password))) throw new Error("Not logged in or wrong password");
  const target = parseReleasePath(pathname);
  if (!target) throw new Error("Invalid file name or version");
  const items = await readIndex();
  if (items.some((r) => r.kind === target.kind && r.version === target.version)) throw new Error(`Version ${target.version} already exists`);
}

export default async function handler(req, res) {
  if (req.method !== "POST") return sendJson(res, 405, { detail: "Method not allowed" });
  try {
    const body = await readJson(req);
    const client = await blobClientSdk();
    let jsonResponse;
    if (uploadMode() === "token") {
      jsonResponse = await client.handleUpload({
        body,
        request: req,
        onBeforeGenerateToken: async (pathname, clientPayload) => {
          await authorize(pathname, clientPayload);
          return { maximumSizeInBytes: MAX_FILE_BYTES, addRandomSuffix: false, allowOverwrite: true };
        },
      });
    } else {
      const { issueSignedToken } = await blobSdk();
      jsonResponse = await client.handleUploadPresigned({
        body,
        request: req,
        // Only used to verify "upload completed" callbacks, which this site does not use (no onUploadCompleted).
        // The SDK refuses to start without a value, so a placeholder is passed if Vercel did not provide one;
        // a forged callback still fails its signature check.
        webhookPublicKey: process.env.BLOB_WEBHOOK_PUBLIC_KEY || "unused: no upload callbacks",
        getSignedToken: async (pathname, clientPayload) => {
          await authorize(pathname, clientPayload);
          const token = await issueSignedToken({
            pathname,
            operations: ["put"],
            maximumSizeInBytes: MAX_FILE_BYTES,
            validUntil: Date.now() + 60 * 60_000, // one hour for slow connections
          });
          // Options the browser may not set itself for presigned uploads (SDK rule).
          return { token, urlOptions: { addRandomSuffix: false, allowOverwrite: true } };
        },
      });
    }
    sendJson(res, 200, jsonResponse);
  } catch (err) {
    sendJson(res, 400, { error: err?.message || "Upload not allowed", detail: err?.message || "Upload not allowed" });
  }
}
