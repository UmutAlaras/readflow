# ReadFlow

Minimal, zero-dependency EPUB reader for mobile and desktop — designed for distraction-free continuous vertical reading, a single-tap **Mini Bookmark**, paragraph notes with Markdown export, and optional self-hosted sync across devices.

## Features

- **Continuous vertical scroll:** Read straight through chapters without page-turn friction, with a thin top progress bar, current chapter label, reading percentage, and estimated time remaining.
- **Mini Bookmark + Back to bookmark pill:** Tap **Bookmark** in the header (or double-tap any paragraph) to pin a crisp red bookmark ribbon to that exact line. Scroll anywhere in the book and tap the floating **Back to bookmark** pill to jump straight back. Reading position is also saved automatically.
- **Tap-to-note + Markdown export:** Tap any paragraph on mobile or desktop to attach a note. Notes appear neatly inline below the paragraph, can be reviewed in the **Notes** drawer tab, and export cleanly to `.md`.
- **4 clean themes:** Light, Sepia, Dark, and pure OLED Black with a quick Light/Dark toggle.
- **Typography controls (`Aa`):** 4 fonts (*Book, Sans, Literary, Readable*), 14–28 px sizing, line height, and desktop reading width — without losing your reading spot when resizing.
- **Contents & in-book search:** Full EPUB 2/3 table of contents, extra bookmarks, and instant full-text search.
- **Zero external runtime dependencies:** Pure HTML/CSS/JS frontend (native `DecompressionStream`) and a single-file Node.js server using built-in modules only.

## Two Ways to Run

### Option 1: Static / Browser-Only (Zero Setup)

No backend required. Books and reading state live inside your browser (`IndexedDB` + `localStorage`).

- Open `index.html` directly in your browser and drop an `.epub` file, **or**
- Host the static files (`index.html`, `manifest.json`, `css/`, `js/`) on GitHub Pages, Cloudflare Pages, or Netlify.

### Option 2: Self-Hosted Library (Kindle-Like Cross-Device Sync)

Run the built-in Node.js server so your EPUB library, reading progress, Mini Bookmark, and notes stay synced between your phone and computer.

```bash
node server.js
```

Or with Docker Compose:

```bash
docker compose up -d
```

- Open `http://localhost:8080` (or access your server privately over Tailscale / HTTPS reverse proxy).
- Drop `.epub` files directly into the `books/` folder on the server, or upload them from the web UI (**Add EPUB**).
- Reading progress, bookmarks, and notes are saved in `data/state.json`.
- **Optional authentication:** Set `READFLOW_PASSWORD=your-secret` before starting `server.js` to enable HTTP Basic Auth.

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `HOST` | `0.0.0.0` | Interface to bind |
| `PORT` | `8080` | HTTP port |
| `BOOKS_DIR` | `./books` | Directory scanned for `.epub` files |
| `DATA_DIR` | `./data` | Directory storing `state.json` |
| `READFLOW_PASSWORD` | *(empty)* | Enables HTTP Basic Auth when set |

## Keyboard Shortcuts (Desktop)

- `D` — Toggle Light / Dark mode
- `B` — Pin or remove Mini Bookmark at current top paragraph
- `G` — Jump to Mini Bookmark
- `N` — Add or edit note on selected / top paragraph
- `T` — Open Contents drawer
- `+` / `-` — Adjust font size

## License

[MIT](LICENSE)
