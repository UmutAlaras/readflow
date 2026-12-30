'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number(process.env.PORT || 8080);
const BOOKS_DIR = path.resolve(process.env.BOOKS_DIR || path.join(__dirname, 'books'));
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const READFLOW_PASSWORD = process.env.READFLOW_PASSWORD || '';
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
const MAX_STATE_BYTES = 2 * 1024 * 1024;
const MAX_INFLATED_BYTES = 64 * 1024 * 1024;
const COVER_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml']);

fs.mkdirSync(BOOKS_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

const bookMetaCache = new Map(); // fileName -> { key, meta, coverBytes, coverMime }

// ---------------------------------------------------------------------------
// Helpers: ZIP / EPUB metadata extraction (Node built-ins only)
// ---------------------------------------------------------------------------

function normalizeZipPath(p) {
  if (!p) return '';
  let clean = String(p).replace(/\\/g, '/').split('#')[0].split('?')[0];
  try {
    clean = decodeURIComponent(clean);
  } catch (_) {}
  const parts = [];
  for (const seg of clean.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (parts.length > 0) parts.pop();
    } else {
      parts.push(seg);
    }
  }
  return parts.join('/');
}

function resolveZipRelative(baseFile, relHref) {
  if (!relHref) return normalizeZipPath(baseFile);
  const cleaned = String(relHref).split('#')[0].split('?')[0];
  if (cleaned.startsWith('/')) return normalizeZipPath(cleaned.slice(1));
  const normBase = normalizeZipPath(baseFile);
  const idx = normBase.lastIndexOf('/');
  const dir = idx >= 0 ? normBase.slice(0, idx + 1) : '';
  return normalizeZipPath(dir + cleaned);
}

function readZipCentralDirectory(buf) {
  const len = buf.length;
  const minOffset = Math.max(0, len - 65557);
  let eocdOffset = -1;
  for (let i = len - 22; i >= minOffset; i--) {
    if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 0x05 && buf[i + 3] === 0x06) {
      const commentLen = buf.readUInt16LE(i + 20);
      if (i + 22 + commentLen <= len) {
        eocdOffset = i;
        break;
      }
    }
  }
  if (eocdOffset < 0) throw new Error('Missing ZIP EOCD');

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  let cursor = buf.readUInt32LE(eocdOffset + 16);
  const entries = new Map();
  const entriesLower = new Map();

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > len) break;
    if (buf.readUInt32LE(cursor) !== 0x02014b50) break;

    const method = buf.readUInt16LE(cursor + 10);
    const compSize = buf.readUInt32LE(cursor + 20);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localOffset = buf.readUInt32LE(cursor + 42);

    const rawName = buf.toString('utf8', cursor + 46, cursor + 46 + nameLen);
    const name = normalizeZipPath(rawName);
    if (name && !rawName.endsWith('/')) {
      const entry = { name, method, compSize, localOffset };
      entries.set(name, entry);
      entriesLower.set(name.toLowerCase(), entry);
    }
    cursor += 46 + nameLen + extraLen + commentLen;
  }

  return { entries, entriesLower };
}

function readZipEntryBytes(buf, index, targetPath) {
  const norm = normalizeZipPath(targetPath);
  const entry = index.entries.get(norm) || index.entriesLower.get(norm.toLowerCase());
  if (!entry) return null;

  const off = entry.localOffset;
  if (off + 30 > buf.length || buf.readUInt32LE(off) !== 0x04034b50) return null;
  const lfNameLen = buf.readUInt16LE(off + 26);
  const lfExtraLen = buf.readUInt16LE(off + 28);
  const start = off + 30 + lfNameLen + lfExtraLen;
  const end = start + entry.compSize;
  if (end > buf.length) return null;

  const slice = buf.subarray(start, end);
  if (entry.method === 0) return Buffer.from(slice);
  if (entry.method === 8) return zlib.inflateRawSync(slice, { maxOutputLength: MAX_INFLATED_BYTES });
  return null;
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim();
}

function cleanTitleFromFilename(fileName) {
  return (fileName || 'Untitled Book')
    .replace(/\.epub$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+-\s+/g, ' — ')
    .trim();
}

function isMessyScrapedTitle(title) {
  if (!title) return true;
  return /z-library|ilide\.info|libgen|pdfcoffee|annas-archive|[a-f0-9]{16,}/i.test(title);
}

function guessImageMime(p) {
  const low = (p || '').toLowerCase();
  if (low.endsWith('.png')) return 'image/png';
  if (low.endsWith('.webp')) return 'image/webp';
  if (low.endsWith('.gif')) return 'image/gif';
  if (low.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

function makeBookId(fileName) {
  return 'rf-' + crypto.createHash('sha256').update(fileName).digest('hex').slice(0, 12);
}

function extractBookMetadata(fileName, fullPath, stat) {
  const cacheKey = `${stat.size}:${Math.trunc(stat.mtimeMs)}`;
  const cached = bookMetaCache.get(fileName);
  if (cached && cached.key === cacheKey) return cached;

  const id = makeBookId(fileName);
  let title = cleanTitleFromFilename(fileName);
  let author = 'Unknown Author';
  let coverBytes = null;
  let coverMime = null;

  try {
    const buf = fs.readFileSync(fullPath);
    const index = readZipCentralDirectory(buf);

    let opfPath = '';
    const containerBytes = readZipEntryBytes(buf, index, 'META-INF/container.xml');
    if (containerBytes) {
      const m = containerBytes.toString('utf8').match(/full-path\s*=\s*["']([^"']+)["']/i);
      if (m) opfPath = normalizeZipPath(m[1]);
    }
    if (!opfPath) {
      for (const p of index.entries.keys()) {
        if (p.toLowerCase().endsWith('.opf')) {
          opfPath = p;
          break;
        }
      }
    }

    if (opfPath) {
      const opfBytes = readZipEntryBytes(buf, index, opfPath);
      if (opfBytes) {
        const opf = opfBytes.toString('utf8');
        const titleMatch = opf.match(/<(?:\w+:)?title\b[^>]*>([\s\S]*?)<\/(?:\w+:)?title>/i);
        const creatorMatch = opf.match(/<(?:\w+:)?creator\b[^>]*>([\s\S]*?)<\/(?:\w+:)?creator>/i);

        const rawTitle = titleMatch ? decodeXmlEntities(titleMatch[1].replace(/<[^>]+>/g, '')) : '';
        if (rawTitle && !isMessyScrapedTitle(rawTitle)) {
          title = rawTitle;
        }
        if (creatorMatch) {
          const parsedAuthor = decodeXmlEntities(creatorMatch[1].replace(/<[^>]+>/g, ''));
          if (parsedAuthor) author = parsedAuthor;
        }

        const manifestItems = [];
        for (const m of opf.matchAll(/<item\b([^>]*)>/gi)) {
          const attrs = m[1];
          const itemId = attrs.match(/\bid\s*=\s*["']([^"']+)["']/i)?.[1] || '';
          const href = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1] || '';
          const mediaType = (attrs.match(/\bmedia-type\s*=\s*["']([^"']+)["']/i)?.[1] || '').toLowerCase();
          const properties = (attrs.match(/\bproperties\s*=\s*["']([^"']+)["']/i)?.[1] || '').toLowerCase();
          if (itemId && href) manifestItems.push({ id: itemId, href, mediaType, properties });
        }

        let coverItem = manifestItems.find((i) => i.properties.split(/\s+/).includes('cover-image'));
        if (!coverItem) {
          const coverMeta = opf.match(/<meta\b[^>]*name\s*=\s*["']cover["'][^>]*content\s*=\s*["']([^"']+)["'][^>]*>/i)
            || opf.match(/<meta\b[^>]*content\s*=\s*["']([^"']+)["'][^>]*name\s*=\s*["']cover["'][^>]*>/i);
          if (coverMeta) {
            coverItem = manifestItems.find((i) => i.id === coverMeta[1] && i.mediaType.startsWith('image/'));
          }
        }
        if (!coverItem) {
          coverItem = manifestItems.find((i) => i.mediaType.startsWith('image/') && /cover|kapak/i.test(i.id + ' ' + i.href));
        }
        if (coverItem) {
          const resolvedCover = resolveZipRelative(opfPath, coverItem.href);
          const bytes = readZipEntryBytes(buf, index, resolvedCover);
          if (bytes && bytes.length > 0 && bytes.length < 4 * 1024 * 1024) {
            // The type comes from the book, so never serve anything but an image.
            const mime = coverItem.mediaType || guessImageMime(resolvedCover);
            if (COVER_MIME_TYPES.has(mime)) {
              coverBytes = bytes;
              coverMime = mime;
            }
          }
        }
      }
    }
  } catch (err) {
    console.warn(`Metadata parse warning for ${fileName}:`, err.message);
  }

  const record = {
    key: cacheKey,
    fullPath,
    meta: {
      id,
      fileName,
      title,
      author,
      size: stat.size,
      addedAt: Math.trunc(stat.mtimeMs),
      coverUrl: coverBytes ? `/api/books/${encodeURIComponent(id)}/cover` : null,
    },
    coverBytes,
    coverMime,
  };
  bookMetaCache.set(fileName, record);
  return record;
}

function scanBooks() {
  let dirEntries = [];
  try {
    dirEntries = fs.readdirSync(BOOKS_DIR, { withFileTypes: true });
  } catch (_) {
    return [];
  }

  const currentNames = new Set();
  const list = [];

  for (const d of dirEntries) {
    if (!d.isFile() || !/\.epub$/i.test(d.name)) continue;
    currentNames.add(d.name);
    const fullPath = path.join(BOOKS_DIR, d.name);
    const stat = fs.statSync(fullPath);
    list.push(extractBookMetadata(d.name, fullPath, stat));
  }

  for (const key of bookMetaCache.keys()) {
    if (!currentNames.has(key)) bookMetaCache.delete(key);
  }

  list.sort((a, b) => b.meta.addedAt - a.meta.addedAt);
  return list;
}

function findBookById(bookId) {
  return scanBooks().find((b) => b.meta.id === bookId) || null;
}

// ---------------------------------------------------------------------------
// Helpers: State persistence & HTTP
// ---------------------------------------------------------------------------

function readAllState() {
  try {
    if (!fs.existsSync(STATE_FILE)) return {};
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) || {};
  } catch (_) {
    return {};
  }
}

let stateWriteChain = Promise.resolve();

function writeAllStateSync(stateObj) {
  const tmpFile = `${STATE_FILE}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(stateObj, null, 2), 'utf8');
  fs.renameSync(tmpFile, STATE_FILE);
}

function mutateState(mutatorFn) {
  const next = stateWriteChain.then(() => {
    const allState = readAllState();
    const result = mutatorFn(allState);
    writeAllStateSync(allState);
    return result;
  });
  stateWriteChain = next.catch(() => {});
  return next;
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBodyBuffer(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sanitizeUploadFilename(rawName) {
  let decoded = String(rawName || 'book.epub');
  try {
    decoded = decodeURIComponent(decoded);
  } catch (_) {}
  const base = path.basename(decoded).replace(/[\x00-\x1f<>:"/\\|?*]+/g, '_').trim();
  const clean = base || 'book.epub';
  return /\.epub$/i.test(clean) ? clean : clean + '.epub';
}

function checkAuth(req) {
  if (!READFLOW_PASSWORD) return true;
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Basic ')) return false;
  let decoded = '';
  try {
    decoded = Buffer.from(authHeader.slice(6), 'base64').toString('utf8');
  } catch (_) {
    return false;
  }
  const idx = decoded.indexOf(':');
  const provided = idx >= 0 ? decoded.slice(idx + 1) : '';
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(READFLOW_PASSWORD, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isAllowedStaticPath(relPath) {
  if (relPath === 'index.html' || relPath === 'manifest.json' || relPath === 'sw.js') return true;
  if (relPath.startsWith('css/') || relPath.startsWith('js/') || relPath.startsWith('icons/')) {
    return !relPath.includes('..') && !path.basename(relPath).startsWith('.');
  }
  return false;
}

// ---------------------------------------------------------------------------
// Request Router
// ---------------------------------------------------------------------------

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer');
  try {
    if (!checkAuth(req)) {
      res.writeHead(401, {
        'WWW-Authenticate': 'Basic realm="ReadFlow"',
        'Content-Type': 'text/plain; charset=utf-8',
      });
      res.end('Authentication required');
      return;
    }

    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    const pathname = parsedUrl.pathname;
    const method = (req.method || 'GET').toUpperCase();

    // API: Health
    if (method === 'GET' && pathname === '/api/health') {
      sendJson(res, 200, { ok: true, mode: 'server', version: '1.1.1' });
      return;
    }

    // API: List books
    if (method === 'GET' && pathname === '/api/books') {
      const books = scanBooks().map((b) => b.meta);
      sendJson(res, 200, books);
      return;
    }

    // API: Upload book
    if (method === 'POST' && pathname === '/api/books/upload') {
      // A custom header forces a CORS preflight, so other sites cannot post books here.
      if (!req.headers['x-filename']) {
        sendJson(res, 400, { error: 'Missing X-Filename header' });
        return;
      }
      const fileName = sanitizeUploadFilename(req.headers['x-filename']);
      const body = await readBodyBuffer(req, MAX_UPLOAD_BYTES);
      if (body.length < 4 || body[0] !== 0x50 || body[1] !== 0x4b) {
        sendJson(res, 400, { error: 'Invalid EPUB/ZIP file' });
        return;
      }

      const destPath = path.join(BOOKS_DIR, fileName);
      if (!destPath.startsWith(BOOKS_DIR + path.sep)) {
        sendJson(res, 400, { error: 'Invalid filename' });
        return;
      }

      fs.writeFileSync(destPath, body);
      const stat = fs.statSync(destPath);
      bookMetaCache.delete(fileName);
      const indexed = extractBookMetadata(fileName, destPath, stat);
      sendJson(res, 201, indexed.meta);
      return;
    }

    // API: Book file / cover / delete
    const bookMatch = /^\/api\/books\/([^/]+)(?:\/(file|cover))?$/.exec(pathname);
    if (bookMatch) {
      const bookId = decodeURIComponent(bookMatch[1]);
      const subAction = bookMatch[2] || '';
      const found = findBookById(bookId);
      if (!found) {
        sendJson(res, 404, { error: 'Book not found' });
        return;
      }

      if (method === 'GET' && subAction === 'file') {
        const etag = `W/"${found.meta.size}-${found.meta.addedAt}"`;
        if (req.headers['if-none-match'] === etag) {
          res.writeHead(304, { ETag: etag, 'Cache-Control': 'private, max-age=3600' });
          res.end();
          return;
        }
        res.writeHead(200, {
          'Content-Type': 'application/epub+zip',
          'Content-Length': found.meta.size,
          ETag: etag,
          'Cache-Control': 'private, max-age=3600',
        });
        fs.createReadStream(found.fullPath).pipe(res);
        return;
      }

      if (method === 'GET' && subAction === 'cover') {
        if (!found.coverBytes) {
          res.writeHead(404);
          res.end();
          return;
        }
        const etag = `W/"cov-${found.coverBytes.length}-${found.meta.addedAt}"`;
        if (req.headers['if-none-match'] === etag) {
          res.writeHead(304, { ETag: etag, 'Cache-Control': 'public, max-age=86400' });
          res.end();
          return;
        }
        res.writeHead(200, {
          'Content-Type': found.coverMime,
          'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
          'Content-Length': found.coverBytes.length,
          ETag: etag,
          'Cache-Control': 'public, max-age=86400',
        });
        res.end(found.coverBytes);
        return;
      }

      if (method === 'DELETE' && !subAction) {
        if (fs.existsSync(found.fullPath)) {
          fs.unlinkSync(found.fullPath);
        }
        bookMetaCache.delete(found.meta.fileName);
        await mutateState((allState) => {
          if (allState[bookId]) delete allState[bookId];
          return true;
        });
        sendJson(res, 200, { ok: true });
        return;
      }
    }

    // API: Reading state sync
    if (method === 'GET' && pathname === '/api/state') {
      sendJson(res, 200, readAllState());
      return;
    }

    const stateMatch = /^\/api\/state\/([^/]+)$/.exec(pathname);
    if (method === 'PUT' && stateMatch) {
      const bookId = decodeURIComponent(stateMatch[1]);
      const raw = await readBodyBuffer(req, MAX_STATE_BYTES);
      let nextBookState;
      try {
        nextBookState = JSON.parse(raw.toString('utf8'));
      } catch (_) {
        sendJson(res, 400, { error: 'Invalid JSON payload' });
        return;
      }
      if (!nextBookState || typeof nextBookState !== 'object' || Array.isArray(nextBookState)) {
        sendJson(res, 400, { error: 'State must be an object' });
        return;
      }
      const savedState = await mutateState((allState) => {
        allState[bookId] = { ...nextBookState, updatedAt: Date.now() };
        return allState[bookId];
      });
      sendJson(res, 200, savedState);
      return;
    }

    // Static assets (jailed to allowlist)
    if (method === 'GET' || method === 'HEAD') {
      const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      if (!isAllowedStaticPath(rel)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      const absPath = path.resolve(__dirname, rel);
      if (!absPath.startsWith(__dirname + path.sep) || !fs.existsSync(absPath)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      const ext = path.extname(absPath).toLowerCase();
      const stat = fs.statSync(absPath);
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Content-Length': stat.size,
      });
      if (method === 'HEAD') {
        res.end();
      } else {
        fs.createReadStream(absPath).pipe(res);
      }
      return;
    }

    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method not allowed');
  } catch (err) {
    const status = err && err.status ? err.status : 500;
    console.error(err);
    sendJson(res, status, { error: err.message || 'Internal server error' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`ReadFlow server listening on http://${HOST}:${PORT}`);
  console.log(`Books directory: ${BOOKS_DIR}`);
  console.log(`State directory: ${DATA_DIR}`);
});
