# ReadFlow

Minimal, zero-dependency EPUB reader for mobile and desktop — built for distraction-free continuous vertical reading, a one-tap **Mini Bookmark**, text highlights, paragraph notes with Markdown export, offline PWA support, and optional self-hosted sync across devices.

**[Try the live demo](https://umutalaras.github.io/readflow/)**: click the sample book or open your own EPUB. The demo has no server, so your books and notes stay in your browser.

<p align="center">
  <img src="docs/reader-desktop.png" alt="ReadFlow on desktop with a note, a highlight and the Mini Bookmark" width="70%">
  <img src="docs/reader-mobile-dark.png" alt="ReadFlow on a phone in the dark theme" width="20%">
</p>

## Features

- **Continuous vertical scroll:** Read straight through chapters without page-turn friction, with a thin top progress bar, current chapter label, reading percentage, and estimated time remaining.
- **Mini Bookmark + Back to bookmark pill:** Tap **Bookmark** in the header (or double-tap any paragraph) to pin a crisp red bookmark ribbon to that exact line. Scroll anywhere in the book and tap the floating **Back to bookmark** pill to jump straight back.
- **Highlights & tap-to-note + Markdown export:**
  - Select any phrase to **Highlight** it right inside the text.
  - Tap any paragraph on mobile or desktop to attach a note.
  - Review all highlights and notes in the **Notes** drawer tab and export everything cleanly as Markdown (`.md`).
- **Offline PWA:** Installable on mobile home screens (`manifest.json` + `sw.js`). Opened books and the app shell remain cached offline.
- **Cross-device sync:** Reading progress, bookmarks, highlights, notes, and custom book titles/authors sync across devices in server mode — with a live **Jump** prompt when another device reads ahead.
- **Library management:** Recently-read-first shelf sorting, `All / Reading / Finished` filters, title/author search, inline metadata editing, delete confirmation, JSON backup/restore, and a 1-click public-domain sample book.
- **4 clean themes & typography controls:** Light, Sepia, Dark, and pure OLED Black; 4 fonts (*Book, Sans, Literary, Readable*), 14–28 px sizing, line height, and desktop reading width.

## Two Ways to Run

### Option 1: Static / Browser-Only (Zero Setup)

No backend required. Books and reading state live inside your browser (`IndexedDB` + `localStorage`).

- Open `index.html` directly in your browser (or deploy `index.html`, `manifest.json`, `sw.js`, `icons/`, `css/`, `js/` to GitHub Pages, Cloudflare Pages, or Netlify).

### Option 2: Self-Hosted Library (Kindle-Like Cross-Device Sync)

Run the built-in Node.js server so your EPUB library, reading progress, Mini Bookmark, highlights, and notes stay synced between your phone and computer.

```bash
node server.js
```

Or with Docker Compose:

```bash
docker compose up -d
```

- Open `http://localhost:8080` (or access your server privately over Tailscale / HTTPS reverse proxy).
- Drop `.epub` files directly into `books/` on the server, or upload them from the web UI (**Add EPUB**).
- Reading state is stored in `data/state.json`.
- **Optional authentication:** Set `READFLOW_PASSWORD=your-secret` before starting `server.js` to enable HTTP Basic Auth.

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `HOST` | `0.0.0.0` | Interface to bind |
| `PORT` | `8080` | HTTP port |
| `BOOKS_DIR` | `./books` | Directory scanned for `.epub` files |
| `DATA_DIR` | `./data` | Directory storing `state.json` |
| `READFLOW_PASSWORD` | *(empty)* | Enables HTTP Basic Auth when set |

## Tests

```bash
npm test
```

## Keyboard Shortcuts (Desktop)

- `D` — Toggle Light / Dark mode
- `B` — Pin or remove Mini Bookmark at current top paragraph
- `G` — Jump to Mini Bookmark
- `N` — Add or edit note on selected / top paragraph
- `T` — Open Contents drawer
- `+` / `-` — Adjust font size

## License

[MIT](LICENSE)
