// Admin page: login, upload into Vercel Blob, edit notes, delete versions.
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtSize = (b) => (b >= 1e9 ? (b / 1e9).toFixed(2) + " GB" : (b / 1e6).toFixed(1) + " MB");
const fmtDate = (s) => (s ? new Date(s).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" }) : "");
const VERSION_RE = /^\d{1,4}\.\d{1,4}\.\d{1,4}(?:-[0-9A-Za-z.]{1,20})?$/;
const FILE_PREFIX = { app: "Redline-Performance-Center-Setup-", chatbot: "Redline-Chat-Bot-" };
const MAX_BYTES = 900 * 1024 * 1024;
const PW_KEY = "redline.downloadAdminPassword"; // kept only for this browser tab (sessionStorage)
// Must match API_VERSION in api/admin/login.js – detects a half-updated site or an old cached admin.js.
const API_VERSION = 4;

let password = sessionStorage.getItem(PW_KEY);
let uploadMode = "presigned";
let file = null, abort = null, state = { lists: {}, products: {} };

function show(el, text, kind) {
  el.textContent = text;
  el.className = "msg " + kind;
  el.hidden = !text;
}

async function api(method, body) {
  const r = await fetch("/api/admin/releases", {
    method,
    headers: { "X-Admin-Password": encodeURIComponent(password || ""), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401) {
    logout();
    show($("login-msg"), `Anmeldung abgelaufen oder Passwort geändert. Bitte neu anmelden. (Server: ${data.detail || r.status})`, "err");
    throw new Error("Nicht angemeldet.");
  }
  if (!r.ok) throw new Error(data.detail || "Fehler " + r.status);
  return data;
}

// ---------- login ----------
async function serverCheck() {
  const cfg = await (await fetch("/api/admin/login", { cache: "no-store" })).json().catch(() => ({}));
  if (cfg.api !== API_VERSION)
    throw new Error("Die Website ist nicht vollständig aktualisiert: Bitte ALLE Dateien des Ordners redline-website neu auf GitHub hochladen, warten bis Vercel fertig ist, dann diese Seite mit Strg + F5 neu laden.");
  uploadMode = cfg.uploadMode || uploadMode;
}

async function enter() {
  try {
    await serverCheck();
  } catch (e) {
    logout();
    show($("login-msg"), e.message, "err");
    return;
  }
  $("login-view").hidden = true;
  $("admin-view").hidden = false;
  await loadLists();
}

$("login-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  show($("login-msg"), "", "err");
  $("login-btn").disabled = true;
  try {
    const r = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: $("p").value }),
    });
    const data = await r.json().catch(() => ({}));
    if (r.status === 401) throw new Error("Passwort falsch.");
    if (r.status === 503) throw new Error("Es ist kein Admin-Passwort hinterlegt (Datei api/_password.js fehlt).");
    if (!r.ok) throw new Error(data.detail || "Anmeldung fehlgeschlagen.");
    password = $("p").value;
    sessionStorage.setItem(PW_KEY, password);
    $("p").value = "";
    await enter();
  } catch (e) {
    show($("login-msg"), e.message, "err");
  } finally {
    $("login-btn").disabled = false;
  }
});

function logout() {
  sessionStorage.removeItem(PW_KEY);
  password = null;
  $("admin-view").hidden = true;
  $("login-view").hidden = false;
}
$("logout").addEventListener("click", logout);

// ---------- file picker ----------
const drop = $("drop");
function resetFile() {
  file = null;
  $("file").value = "";
  $("file-name").textContent = "Datei hierher ziehen oder klicken";
  $("file-info").textContent = ".exe, .msi oder .zip · max. 900 MB";
}
function pick(f) {
  if (!f) return;
  file = f;
  $("file-name").textContent = f.name;
  $("file-info").textContent = fmtSize(f.size);
  const m = f.name.match(/(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)\.(exe|msi|zip)$/i);
  if (m && !$("ver").value) $("ver").value = m[1];
}
drop.addEventListener("click", () => $("file").click());
drop.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    $("file").click();
  }
});
$("file").addEventListener("change", (e) => pick(e.target.files[0]));
["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", (e) => pick(e.dataTransfer.files[0]));
$("kind").addEventListener("change", suggestVersion);

async function sha256Hex(f) {
  if (!crypto.subtle || f.size > 600 * 1024 * 1024) return ""; // very large files: skip (memory)
  const hash = await crypto.subtle.digest("SHA-256", await f.arrayBuffer());
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------- upload ----------
$("up-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const msg = $("up-msg");
  const kind = $("kind").value;
  const version = $("ver").value.trim().replace(/^v/i, "");
  if (!file) return show(msg, "Bitte zuerst eine Datei auswählen.", "err");
  const ext = (file.name.match(/\.(exe|msi|zip)$/i) || [""])[0].toLowerCase();
  if (!ext) return show(msg, "Nur .exe, .msi oder .zip.", "err");
  if (file.size > MAX_BYTES) return show(msg, "Die Datei ist größer als 900 MB.", "err");
  if (!VERSION_RE.test(version)) return show(msg, "Versionsnummer bitte im Format 1.2.0 (oder 1.2.0-beta).", "err");
  if ((state.lists[kind] || []).some((r) => r.version === version))
    return show(msg, `Version ${version} gibt es schon. Nimm eine höhere Nummer oder lösche die alte.`, "err");
  show(msg, "", "ok");

  $("prog").hidden = false;
  $("bar").style.width = "0";
  $("up-btn").disabled = true;
  $("cancel").hidden = false;
  abort = new AbortController();
  const done = () => { $("cancel").hidden = true; $("up-btn").disabled = false; abort = null; };
  try {
    $("prog-text").textContent = "Prüfsumme wird berechnet …";
    const sha256 = await sha256Hex(file);
    const lib = await import("/assets/blob-client.js?v=4");
    // presigned: default, works without extra Vercel settings · token: classic upload if BLOB_READ_WRITE_TOKEN exists
    const send = uploadMode === "token" ? lib.upload : lib.uploadPresigned;
    const started = Date.now();
    const blob = await send(`releases/${kind}/${version}/${FILE_PREFIX[kind]}${version}${ext}`, file, {
      access: "public",
      handleUploadUrl: "/api/admin/upload",
      clientPayload: JSON.stringify({ password }),
      contentType: "application/octet-stream",
      ...(uploadMode === "token" ? { multipart: file.size > 50 * 1024 * 1024 } : {}),
      abortSignal: abort.signal,
      onUploadProgress: ({ loaded, total }) => {
        const pct = total ? (loaded / total) * 100 : 0;
        const speed = loaded / Math.max(1, (Date.now() - started) / 1000);
        const rest = (total - loaded) / Math.max(1, speed);
        $("bar").style.width = pct.toFixed(1) + "%";
        $("prog-text").textContent = pct >= 100
          ? "Wird gespeichert …"
          : `${pct.toFixed(0)} % · ${fmtSize(loaded)} von ${fmtSize(total)} · ${(speed / 1e6).toFixed(1)} MB/s · noch ca. ${Math.ceil(rest / 60)} min`;
      },
    });
    $("prog-text").textContent = "Wird veröffentlicht …";
    await api("POST", { url: blob.url, notes: $("notes").value, sha256 });
    $("prog-text").textContent = "Fertig.";
    show(msg, `${state.products[kind] || kind} ${version} ist hochgeladen und erscheint in etwa einer Minute auf der Download-Seite.`, "ok");
    resetFile();
    $("ver").value = "";
    $("notes").value = "";
    await loadLists();
  } catch (e) {
    $("prog").hidden = true;
    const text = e?.name === "AbortError" || /abort/i.test(e?.message || "") ? "Upload abgebrochen." : "Upload fehlgeschlagen: " + (e?.message || e);
    show(msg, text, "err");
  } finally {
    done();
  }
});
$("cancel").addEventListener("click", () => abort && abort.abort());
window.addEventListener("beforeunload", (e) => {
  if (abort) {
    e.preventDefault();
    e.returnValue = "";
  }
});

// ---------- lists ----------
function suggestVersion() {
  const list = state.lists[$("kind").value] || [];
  const m = list[0]?.version.match(/^(\d+)\.(\d+)\.(\d+)/);
  $("ver").placeholder = m ? `${m[1]}.${m[2]}.${+m[3] + 1}` : "1.0.0";
}

async function loadLists() {
  const box = $("lists");
  try {
    state = await api("GET");
  } catch (e) {
    box.innerHTML = `<div class="card empty-state" style="margin-top:48px">${esc(e.message)}</div>`;
    return;
  }
  const sel = $("kind");
  if (!sel.options.length) sel.innerHTML = Object.entries(state.products).map(([k, label]) => `<option value="${esc(k)}">${esc(label)}</option>`).join("");
  suggestVersion();

  const pct = Math.min(100, (state.used_bytes / state.limit_bytes) * 100);
  $("storage-bar").style.width = pct.toFixed(1) + "%";
  $("storage-bar").style.background = pct > 85 ? "var(--bad)" : "";
  $("storage-text").textContent = `${fmtSize(state.used_bytes)} von ${fmtSize(state.limit_bytes)} belegt`;

  box.innerHTML = Object.entries(state.products)
    .map(([kind, label]) => {
      const list = state.lists[kind] || [];
      const rows = list.length
        ? list.map((r) => `
          <div class="item" data-kind="${esc(kind)}" data-v="${esc(r.version)}">
            <div class="v">v${esc(r.version)}</div>
            <div class="info">
              ${r.latest ? '<span class="badge" style="margin:0 8px 0 0">Aktuell</span>' : r.prerelease ? '<span class="badge pre" style="margin:0 8px 0 0">Vorab</span>' : ""}${fmtSize(r.size)} · ${fmtDate(r.uploaded_at)}
              <textarea hidden>${esc(r.notes)}</textarea>
            </div>
            <a class="btn btn-sm" href="${esc(r.url)}">Download</a>
            <button class="btn btn-sm" data-act="edit">Notizen</button>
            <button class="btn btn-sm btn-danger" data-act="del">Löschen</button>
          </div>`).join("")
        : '<div class="empty-state">Noch keine Version hochgeladen.</div>';
      return `<h2 style="margin-top:48px">${esc(label)}</h2><div class="card list">${rows}</div>`;
    })
    .join("");
}

$("lists").addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-act]");
  if (!btn) return;
  const item = btn.closest(".item"), kind = item.dataset.kind, v = item.dataset.v, ta = item.querySelector("textarea");
  try {
    if (btn.dataset.act === "edit") {
      if (ta.hidden) {
        ta.hidden = false;
        btn.textContent = "Speichern";
        ta.focus();
        return;
      }
      btn.disabled = true;
      await api("PATCH", { kind, version: v, notes: ta.value });
      ta.hidden = true;
      btn.textContent = "Notizen";
      btn.disabled = false;
    } else {
      const typed = prompt(`${state.products[kind]} ${v} endgültig löschen? Die Datei wird aus dem Vercel-Speicher entfernt.\n\nZum Bestätigen die Versionsnummer eingeben:`);
      if (typed === null) return;
      if (typed.trim() !== v) return alert("Versionsnummer stimmt nicht – nichts gelöscht.");
      await api("DELETE", { kind, version: v });
      await loadLists();
    }
  } catch (err) {
    btn.disabled = false;
    alert(err.message);
  }
});

if (password) enter();
