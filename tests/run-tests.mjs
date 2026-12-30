import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

function buildSyntheticEpub({ htmlCover = false } = {}) {
  const coverItem = htmlCover
    ? '<item id="cover" href="cover.html" media-type="text/html" properties="cover-image"/>'
    : '';
  const files = [
    { name: 'mimetype', data: Buffer.from('application/epub+zip', 'utf8'), deflate: false },
    {
      name: 'META-INF/container.xml',
      data: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
        'utf8'
      ),
      deflate: true,
    },
    {
      name: 'OEBPS/content.opf',
      data: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="2.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Test Synthetic Book</dc:title><dc:creator>Test Author</dc:creator></metadata><manifest><item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>' + coverItem + '</manifest><spine><itemref idref="ch1"/></spine></package>',
        'utf8'
      ),
      deflate: true,
    },
    {
      name: 'OEBPS/ch1.xhtml',
      data: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Chapter 1</h1><p>Hello ReadFlow world.</p></body></html>',
        'utf8'
      ),
      deflate: true,
    },
  ];

  if (htmlCover) {
    files.push({ name: 'OEBPS/cover.html', data: Buffer.from('<script>alert(1)</script>', 'utf8'), deflate: true });
  }

  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  for (const f of files) {
    const nameBuf = Buffer.from(f.name, 'utf8');
    const compBuf = f.deflate ? zlib.deflateRawSync(f.data) : f.data;
    const method = f.deflate ? 8 : 0;
    const crc = zlib.crc32(f.data);

    const lh = Buffer.alloc(30 + nameBuf.length);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(crc >>> 0, 14);
    lh.writeUInt32LE(compBuf.length, 18);
    lh.writeUInt32LE(f.data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(lh, 30);
    localChunks.push(lh, compBuf);

    const ch = Buffer.alloc(46 + nameBuf.length);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(crc >>> 0, 16);
    ch.writeUInt32LE(compBuf.length, 20);
    ch.writeUInt32LE(f.data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    nameBuf.copy(ch, 46);
    centralChunks.push(ch);

    offset += lh.length + compBuf.length;
  }

  const cdSize = centralChunks.reduce((s, b) => s + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cdSize, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localChunks, ...centralChunks, eocd]);
}

async function startTestServer({ port, booksDir, dataDir, password = '' }) {
  const child = spawn(process.execPath, [path.join(ROOT_DIR, 'server.js')], {
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port),
      BOOKS_DIR: booksDir,
      DATA_DIR: dataDir,
      READFLOW_PASSWORD: password,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.status === 200 || res.status === 401) {
        return { child, baseUrl };
      }
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 120));
  }
  child.kill('SIGTERM');
  throw new Error('Test server failed to start');
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'readflow-ci-'));
const booksDir = path.join(tmpDir, 'books');
const dataDir = path.join(tmpDir, 'data');
fs.mkdirSync(booksDir);
fs.mkdirSync(dataDir);

const epubBytes = buildSyntheticEpub();
fs.writeFileSync(path.join(booksDir, 'test-book.epub'), epubBytes);

let srv1;
let srv2;

try {
  // 1. Primary server tests
  srv1 = await startTestServer({ port: 18911, booksDir, dataDir });
  const { baseUrl } = srv1;

  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);
  assert.equal(health.mode, 'server');
  assert.equal(health.version, '1.1.1');

  // List books
  const listRes = await fetch(`${baseUrl}/api/books`);
  assert.equal(listRes.status, 200);
  const books = await listRes.json();
  assert.equal(books.length, 1);
  assert.equal(books[0].title, 'Test Synthetic Book');
  assert.equal(books[0].author, 'Test Author');
  const bookId = books[0].id;

  // Stream EPUB + verify ETag / 304
  const fileRes1 = await fetch(`${baseUrl}/api/books/${bookId}/file`);
  assert.equal(fileRes1.status, 200);
  const etag = fileRes1.headers.get('etag');
  assert.ok(etag, 'Expected ETag header');
  const fileBuf = Buffer.from(await fileRes1.arrayBuffer());
  assert.equal(fileBuf[0], 0x50);
  assert.equal(fileBuf[1], 0x4b);

  const fileRes304 = await fetch(`${baseUrl}/api/books/${bookId}/file`, {
    headers: { 'If-None-Match': etag },
  });
  assert.equal(fileRes304.status, 304);

  // Concurrent state PUT + GET
  await Promise.all([
    fetch(`${baseUrl}/api/state/${bookId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lastPercent: 42, highlights: [{ id: 'h1', text: 'ReadFlow' }] }),
    }),
    fetch(`${baseUrl}/api/state/${bookId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lastPercent: 55,
        highlights: [{ id: 'h1', text: 'ReadFlow' }],
        notes: [{ id: 'n1', blockId: 'ch0-b1', text: 'Great passage' }],
      }),
    }),
  ]);
  const stateRes = await fetch(`${baseUrl}/api/state`);
  const allState = await stateRes.json();
  assert.ok(allState[bookId], 'Book state must exist');
  assert.equal(allState[bookId].highlights[0].text, 'ReadFlow');

  // Upload second EPUB + Delete it
  const uploadRes = await fetch(`${baseUrl}/api/books/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/epub+zip', 'X-Filename': 'uploaded-book.epub' },
    body: epubBytes,
  });
  assert.equal(uploadRes.status, 201);
  const uploaded = await uploadRes.json();
  assert.equal((await (await fetch(`${baseUrl}/api/books`)).json()).length, 2);

  const delRes = await fetch(`${baseUrl}/api/books/${uploaded.id}`, { method: 'DELETE' });
  assert.equal(delRes.status, 200);
  assert.equal((await (await fetch(`${baseUrl}/api/books`)).json()).length, 1);

  // Static allowlist & security checks
  assert.equal((await fetch(`${baseUrl}/index.html`)).status, 200);
  assert.equal((await fetch(`${baseUrl}/manifest.json`)).status, 200);
  assert.equal((await fetch(`${baseUrl}/sw.js`)).status, 200);
  assert.equal((await fetch(`${baseUrl}/icons/icon.svg`)).status, 200);
  assert.equal((await fetch(`${baseUrl}/server.js`)).status, 404);
  assert.equal((await fetch(`${baseUrl}/package.json`)).status, 404);
  assert.equal((await fetch(`${baseUrl}/data/state.json`)).status, 404);

  // Security: headers, upload needs a custom header, covers are images only
  assert.equal((await fetch(`${baseUrl}/`)).headers.get('x-content-type-options'), 'nosniff');
  const crossSiteUpload = await fetch(`${baseUrl}/api/books/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: epubBytes,
  });
  assert.equal(crossSiteUpload.status, 400);

  fs.writeFileSync(path.join(booksDir, 'html-cover.epub'), buildSyntheticEpub({ htmlCover: true }));
  const htmlCoverBook = (await (await fetch(`${baseUrl}/api/books`)).json()).find((b) => b.fileName === 'html-cover.epub');
  assert.equal(htmlCoverBook.title, 'Test Synthetic Book');
  assert.equal(htmlCoverBook.coverUrl, null);
  assert.equal((await fetch(`${baseUrl}/api/books/${htmlCoverBook.id}/cover`)).status, 404);

  // 2. Basic Auth test
  srv2 = await startTestServer({ port: 18912, booksDir, dataDir, password: 'test-password' });
  assert.equal((await fetch(`${srv2.baseUrl}/api/health`)).status, 401);
  const authHeader = 'Basic ' + Buffer.from('user:test-password').toString('base64');
  assert.equal((await fetch(`${srv2.baseUrl}/api/health`, { headers: { Authorization: authHeader } })).status, 200);

  console.log('ALL READFLOW TESTS PASSED');
} finally {
  if (srv1) srv1.child.kill('SIGTERM');
  if (srv2) srv2.child.kill('SIGTERM');
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
