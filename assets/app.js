// Download page: loads the version list from /api/releases (Vercel function, data in Vercel Blob).
(function () {
  const fmtSize = (b) => (!b ? "" : b >= 1e9 ? (b / 1e9).toFixed(2) + " GB" : (b / 1e6).toFixed(0) + " MB");
  const fmtDate = (s) => (s ? new Date(s).toLocaleDateString("de-DE", { day: "2-digit", month: "long", year: "numeric" }) : "");
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // Minimal Markdown for release notes: **bold**, `code`, [text](https://link)
  const inline = (s) =>
    esc(s)
      .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" rel="noopener" target="_blank">$1</a>');

  // Lines starting with "-", "*" or "•" become a list, "#" lines a bold heading, everything else a paragraph.
  function renderNotes(text) {
    if (!text || !text.trim()) return '<span class="empty">Keine Änderungsnotizen.</span>';
    let html = "", list = false;
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      const li = line.match(/^[-*•]\s+(.*)$/);
      if (li) {
        if (!list) { html += "<ul>"; list = true; }
        html += "<li>" + inline(li[1]) + "</li>";
        continue;
      }
      if (list) { html += "</ul>"; list = false; }
      const h = line.match(/^#{1,6}\s+(.*)$/);
      if (h) html += "<p><b>" + inline(h[1]) + "</b></p>";
      else if (line) html += "<p>" + inline(line) + "</p>";
    }
    return html + (list ? "</ul>" : "");
  }

  async function load() {
    const box = document.getElementById("releases");
    const meta = document.getElementById("dl-meta");
    const btn = document.getElementById("dl");
    // <body data-kind="chatbot"> on the Chat Bot page; the main page has no attribute (= app).
    const kind = document.body.dataset.kind || "";
    let data;
    try {
      const r = await fetch("/api/releases" + (kind ? "?kind=" + encodeURIComponent(kind) : ""), { cache: "no-cache" });
      if (!r.ok) throw new Error();
      data = await r.json();
    } catch {
      meta.innerHTML = "<span>Versionen gerade nicht erreichbar. Versuch es gleich nochmal.</span>";
      box.innerHTML = '<div class="empty-state">Versionen konnten nicht geladen werden.</div>';
      return;
    }
    const items = data.releases || [];
    if (!items.length) {
      meta.innerHTML = "<span>Noch keine Version veröffentlicht.</span>";
      box.innerHTML = '<div class="card empty-state">Sobald ein Admin die erste Version veröffentlicht, erscheint sie hier.</div>';
      return;
    }
    const latest = items.find((r) => r.latest) || items[0];
    btn.classList.remove("disabled");
    btn.removeAttribute("aria-disabled");
    btn.href = latest.url;
    meta.innerHTML = `<b>Version ${esc(latest.version)}</b><span>${[fmtSize(latest.size), fmtDate(latest.uploaded_at), "Windows 10/11"].filter(Boolean).join(" · ")}</span>`;
    box.innerHTML = items
      .map(
        (r) => `
        <div class="rel">
          <div>
            <div class="v">v${esc(r.version)}</div>
            <div class="d">${fmtDate(r.uploaded_at)}</div>
            ${r.latest ? '<span class="badge">Aktuell</span>' : r.prerelease ? '<span class="badge pre">Vorabversion</span>' : ""}
          </div>
          <div class="notes">${renderNotes(r.notes)}${r.sha256 ? `<div class="sha" title="SHA-256-Prüfsumme der Datei">SHA-256 ${esc(r.sha256)}</div>` : ""}</div>
          <a class="btn btn-sm" href="${esc(r.url)}">Download${r.size ? " · " + fmtSize(r.size) : ""}</a>
        </div>`
      )
      .join("");
  }
  load();
})();
