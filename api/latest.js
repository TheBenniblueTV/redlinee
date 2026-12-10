// GET /download/latest          (rewritten to /api/latest)              → newest app installer
// GET /download/chatbot/latest  (rewritten to /api/latest?kind=chatbot) → newest Chat Bot download
// Stable links for chat messages, e.g. https://<your-site>.vercel.app/download/latest
import { kindFrom, publicList, readIndex, sendJson } from "./_store.js";

export default async function handler(req, res) {
  const kind = kindFrom(req);
  if (!kind) return sendJson(res, 404, { detail: "Unknown product" });
  try {
    const latest = publicList(await readIndex(), kind).find((r) => r.latest);
    if (!latest) return sendJson(res, 404, { detail: "No version has been published yet" });
    res.statusCode = 302;
    res.setHeader("Location", latest.url);
    res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
    res.setHeader("Vercel-CDN-Cache-Control", "max-age=60, stale-while-revalidate=600");
    res.end();
  } catch (err) {
    console.error(err);
    sendJson(res, 502, { detail: "Versions could not be loaded" });
  }
}
