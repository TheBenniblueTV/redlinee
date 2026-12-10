// Admin management of the versions (all requests need the header "X-Admin-Password").
//   GET    /api/admin/releases                              → { lists, used_bytes, limit_bytes }
//   POST   /api/admin/releases { url, notes, sha256 }       → publish an uploaded file
//   PATCH  /api/admin/releases { kind, version, notes }     → change release notes
//   DELETE /api/admin/releases { kind, version }            → delete version + file
import { checkPassword, passwordFrom } from "../_auth.js";
import { PRODUCTS, blobDelete, blobHead, parseReleasePath, publicList, readIndex, readJson, sendJson, writeIndex } from "../_store.js";

const FREE_PLAN_BYTES = 1e9; // "1 GB" of the free Blob plan (counted conservatively)
const cleanNotes = (s) => String(s ?? "").trim().slice(0, 10_000);

export default async function handler(req, res) {
  const pw = passwordFrom(req);
  if (!pw) return sendJson(res, 401, { detail: "Password header missing" });
  if (!(await checkPassword(pw))) return sendJson(res, 401, { detail: "Wrong password" });
  try {
    const items = await readIndex();

    if (req.method === "GET") {
      const lists = Object.fromEntries(Object.keys(PRODUCTS).map((k) => [k, publicList(items, k)]));
      return sendJson(res, 200, {
        products: Object.fromEntries(Object.entries(PRODUCTS).map(([k, p]) => [k, p.label])),
        lists,
        used_bytes: items.reduce((n, r) => n + (r.size || 0), 0),
        limit_bytes: FREE_PLAN_BYTES,
      });
    }

    const body = await readJson(req);

    if (req.method === "POST") {
      // Only files that really are in our Blob store under a valid release path can be published.
      let info;
      try {
        info = await blobHead(String(body.url || ""));
      } catch {
        return sendJson(res, 400, { detail: "Uploaded file not found in storage" });
      }
      const target = parseReleasePath(info.pathname);
      if (!target) return sendJson(res, 400, { detail: "Invalid file path" });
      if (items.some((r) => r.kind === target.kind && r.version === target.version))
        return sendJson(res, 409, { detail: `Version ${target.version} already exists` });
      const sha256 = /^[0-9a-f]{64}$/.test(body.sha256 || "") ? body.sha256 : "";
      const entry = {
        kind: target.kind,
        version: target.version,
        notes: cleanNotes(body.notes),
        file_name: info.pathname.split("/").pop(),
        pathname: info.pathname,
        url: info.url,
        download_url: info.downloadUrl || `${info.url}?download=1`,
        size: info.size,
        sha256,
        uploaded_at: new Date(info.uploadedAt || Date.now()).toISOString(),
      };
      await writeIndex([...items, entry]);
      return sendJson(res, 201, entry);
    }

    const entry = items.find((r) => r.kind === body.kind && r.version === body.version);
    if (!entry) return sendJson(res, 404, { detail: "Version not found" });

    if (req.method === "PATCH") {
      entry.notes = cleanNotes(body.notes);
      await writeIndex(items);
      return sendJson(res, 200, entry);
    }

    if (req.method === "DELETE") {
      await writeIndex(items.filter((r) => r !== entry)); // list first, so the page never links to a missing file
      try {
        await blobDelete(entry.url);
      } catch (err) {
        console.error("File could not be deleted", err);
      }
      return sendJson(res, 200, { deleted: entry.version });
    }

    sendJson(res, 405, { detail: "Method not allowed" });
  } catch (err) {
    console.error(err);
    sendJson(res, 500, { detail: "Storage error: " + (err?.message || "unknown") });
  }
}
