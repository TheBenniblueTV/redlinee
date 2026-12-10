// GET /api/releases[?kind=chatbot] → { releases: [...] }  (newest first)
import { kindFrom, publicList, readIndex, sendJson } from "./_store.js";

export default async function handler(req, res) {
  const kind = kindFrom(req);
  if (!kind) return sendJson(res, 404, { detail: "Unknown product" });
  try {
    sendJson(res, 200, { releases: publicList(await readIndex(), kind) }, 60);
  } catch (err) {
    console.error(err);
    sendJson(res, 502, { detail: "Versions could not be loaded" });
  }
}
