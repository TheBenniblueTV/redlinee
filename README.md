# Redline Performance Center – Download-Website

Öffentliche Download-Seite für die Windows-App und den Chat Bot.

- **Code der Website:** liegt auf GitHub
- **Hosting:** Vercel (holt den Code automatisch von GitHub)
- **Downloads + Versionsdaten:** liegen im kostenlosen Vercel-Speicher **Vercel Blob**
- **Hochladen:** über die Admin-Seite `/admin`, geschützt mit einem Passwort

```
Besucher ──► Vercel: index.html, /chatbot, /api/releases ──► Vercel Blob (Installer + meta/index.json)
Admin    ──► Vercel: /admin ── lädt die Datei direkt in Vercel Blob
```

## Inhalt

| Datei | Zweck |
|---|---|
| `index.html` | Hauptseite (Performance Center) |
| `chatbot.html` | Reiter **Chat Bot** (`/chatbot`) |
| `admin.html`, `assets/admin.js` | Admin-Seite: anmelden, hochladen, Notizen ändern, löschen |
| `assets/` | Design, Schriften, Logo, `app.js` (Versionsliste), `blob-client.js` (Upload-Modul) |
| `api/releases.js` | `GET /api/releases[?kind=chatbot]`: Versionsliste |
| `api/latest.js` | `/download/latest` und `/download/chatbot/latest`: Weiterleitung zur neuesten Datei |
| `api/admin/*` | Login, Upload-Freigabe, Verwaltung (nur mit Admin-Passwort) |
| `api/_store.js`, `api/_auth.js` | Speicher- und Login-Logik |
| `api/_password.js` | Admin-Passwort als Hash (PBKDF2-SHA256), nicht im Klartext |
| `Passwort-aendern.ps1` | Admin-Passwort ändern (optional, wird nicht veröffentlicht) |
| `vercel.json` | Weiterleitungen und Header |
| `dev/` | Lokaler Testserver mit Test-Speicher (wird nicht veröffentlicht) |

## Einrichtung (einmalig)

### 1. Code auf GitHub
1. github.com → **New repository** → Name `redline-website`. **Private** reicht, die Downloads liegen ja bei Vercel.
2. *uploading an existing file* → den **Inhalt** dieses Ordners hineinziehen → **Commit changes**.

### 2. Vercel-Projekt anlegen
1. vercel.com → mit GitHub anmelden → **Add New… → Project** → `redline-website` importieren.
2. Framework Preset: **Other**, sonst nichts ändern → **Deploy**.

### 3. Speicher anlegen (der einzige Schritt in Vercel)
1. Im Vercel-Projekt → Reiter **Storage** → **Create Database** → **Blob** → *Continue*.
2. Name z. B. `redline-downloads`, Zugriff **Public** → *Create* → mit dem Projekt verbinden (Standard-Einstellungen lassen).
3. **Deployments → ⋯ beim obersten Eintrag → Redeploy**, damit die Website den Speicher kennt.

Mehr ist nicht nötig: **keine Umgebungsvariablen, kein Token, kein Passwort eintragen.**
- Den Zugang zum Speicher regelt Vercel automatisch, sobald er mit dem Projekt verbunden ist.
- Das **Admin-Passwort ist schon eingebaut** (`api/_password.js`, nur als Hash gespeichert).

**Passwort ändern (optional):** `Passwort-aendern.ps1` → Rechtsklick → **Mit PowerShell ausführen** → neues Passwort zweimal eingeben → die neue `api/_password.js` auf GitHub hochladen (ersetzt die alte). Vercel veröffentlicht automatisch neu.

Die Seite ist jetzt unter `https://<projekt>.vercel.app` erreichbar. Eigene Domain: Settings → Domains.

## Neue Version hochladen
1. Installer im App-Projekt bauen (`scripts\build-installer.ps1 -ServerUrl …`), die Datei liegt in `frontend\release\`.
2. `https://<deine-seite>/admin` öffnen (Link auch unten auf der Seite: *Admin: Update hochladen*) → mit dem Admin-Passwort anmelden.
3. **Produkt** wählen: *Performance Center* oder *Chat Bot*.
4. Versionsnummer (z. B. `1.1.0`, Vorabversion `1.1.0-beta`), Notizen und Datei (`.exe`, `.msi`, `.zip`, max. 900 MB).
5. **Hochladen & veröffentlichen**. Nach etwa einer Minute steht die Version auf der Website.

Dort kannst du auch Notizen ändern und alte Versionen **löschen**.

## Gratis-Limits von Vercel Blob (wichtig)
- **1 GB Speicher**: bei ca. 128 MB pro Installer etwa 7 Versionen. Die Admin-Seite zeigt den belegten Platz an.
- **10 GB Download-Volumen pro Monat**: etwa 75 Downloads des Installers.
- Wird ein Limit überschritten, **sperrt Vercel den Speicher für 30 Tage** (es kostet nichts, aber Downloads gehen nicht mehr). Vercel schickt vorher eine E-Mail.
- Tipp: nur die letzten 2 bis 3 Versionen behalten. Mit dem Pro-Tarif fallen die Grenzen weg.

## Feste Links
- `https://<deine-seite>/download/latest`: neueste Version des Performance Centers
- `https://<deine-seite>/download/chatbot/latest`: neueste Version des Chat Bots

## Lokal testen (optional, Node.js 20+)
```powershell
node dev/server.mjs      # http://127.0.0.1:3000, Dateien landen in dev/.blob statt bei Vercel
```
