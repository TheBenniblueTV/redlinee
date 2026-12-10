// GET  /api/admin/login → { api, configured, uploadMode }
// POST /api/admin/login { password } → { ok: true } or 401
import { adminConfigured, checkPassword } from "../_auth.js";
import { readJson, sendJson, uploadMode } from "../_store.js";

// Must match API_VERSION in assets/admin.js – lets the admin page detect a half-updated deployment.
const API_VERSION = 4;

export default async function handler(req, res) {
  if (req.method === "GET") return sendJson(res, 200, { api: API_VERSION, configured: adminConfigured(), uploadMode: uploadMode() });
  if (req.method !== "POST") return sendJson(res, 405, { detail: "Method not allowed" });
  if (!adminConfigured()) return sendJson(res, 503, { detail: "No admin password configured" });
  let body;
  try {
    body = await readJson(req);
  } catch {
    return sendJson(res, 400, { detail: "Invalid request" });
  }
  if (!(await checkPassword(body.password))) return sendJson(res, 401, { detail: "Wrong password" });
  sendJson(res, 200, { ok: true, uploadMode: uploadMode() });
}
