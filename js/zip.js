(function (global) {
  'use strict';

  const root = (global.EpubReader = global.EpubReader || {});
  const textDecoder = new TextDecoder('utf-8');

  function normalizePath(path) {
    if (!path) return '';
    let clean = String(path).replace(/\\/g, '/').split('#')[0].split('?')[0];
    try {
      clean = decodeURIComponent(clean);
    } catch (_) {
      // Keep original if percent-encoding is malformed
    }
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

  function resolveRelativePath(baseFile, relativeHref) {
    if (!relativeHref) return normalizePath(baseFile);
    const cleaned = String(relativeHref).split('#')[0].split('?')[0];
    if (cleaned.startsWith('/')) {
      return normalizePath(cleaned.slice(1));
    }
    const normBase = normalizePath(baseFile);
    const slashIdx = normBase.lastIndexOf('/');
    const baseDir = slashIdx >= 0 ? normBase.slice(0, slashIdx + 1) : '';
    return normalizePath(baseDir + cleaned);
  }

  async function inflateRaw(compressedBytes) {
    if (!compressedBytes || compressedBytes.byteLength === 0) {
      return new Uint8Array(0);
    }
    if (typeof DecompressionStream !== 'function') {
      throw new Error('Your browser does not support ZIP deflate decompression (DecompressionStream).');
    }
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([compressedBytes]).stream().pipeThrough(ds);
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  }

  class ZipArchive {
    constructor(arrayBuffer) {
      this.buffer = ArrayBuffer.isView(arrayBuffer)
        ? arrayBuffer.buffer.slice(arrayBuffer.byteOffset, arrayBuffer.byteOffset + arrayBuffer.byteLength)
        : arrayBuffer;
      this.bytes = new Uint8Array(this.buffer);
      this.view = new DataView(this.buffer);
      this.entries = new Map();
      this.entriesLower = new Map();
      this._parseCentralDirectory();
    }

    _findEocdOffset() {
      const len = this.bytes.length;
      const minOffset = Math.max(0, len - 65557);
      for (let i = len - 22; i >= minOffset; i--) {
        if (
          this.bytes[i] === 0x50 &&
          this.bytes[i + 1] === 0x4b &&
          this.bytes[i + 2] === 0x05 &&
          this.bytes[i + 3] === 0x06
        ) {
          const commentLen = this.view.getUint16(i + 20, true);
          if (i + 22 + commentLen <= len) {
            return i;
          }
        }
      }
      throw new Error('Valid EPUB/ZIP archive not found (missing EOCD).');
    }

    _parseCentralDirectory() {
      const eocdOffset = this._findEocdOffset();
      const totalEntries = this.view.getUint16(eocdOffset + 10, true);
      const cdOffset = this.view.getUint32(eocdOffset + 16, true);
      let cursor = cdOffset;

      for (let i = 0; i < totalEntries; i++) {
        if (cursor + 46 > this.bytes.length) break;
        const sig = this.view.getUint32(cursor, true);
        if (sig !== 0x02014b50) {
          throw new Error('Corrupted ZIP central directory record.');
        }

        const compressionMethod = this.view.getUint16(cursor + 10, true);
        const compressedSize = this.view.getUint32(cursor + 20, true);
        const uncompressedSize = this.view.getUint32(cursor + 24, true);
        const nameLen = this.view.getUint16(cursor + 28, true);
        const extraLen = this.view.getUint16(cursor + 30, true);
        const commentLen = this.view.getUint16(cursor + 32, true);
        const localHeaderOffset = this.view.getUint32(cursor + 42, true);

        const nameBytes = this.bytes.subarray(cursor + 46, cursor + 46 + nameLen);
        const rawName = textDecoder.decode(nameBytes);
        const normName = normalizePath(rawName);

        const entry = {
          rawName,
          name: normName,
          compressionMethod,
          compressedSize,
          uncompressedSize,
          localHeaderOffset,
        };

        if (normName && !rawName.endsWith('/')) {
          this.entries.set(normName, entry);
          this.entriesLower.set(normName.toLowerCase(), entry);
        }

        cursor += 46 + nameLen + extraLen + commentLen;
      }
    }

    findEntry(path) {
      const norm = normalizePath(path);
      if (this.entries.has(norm)) return this.entries.get(norm);
      const lower = norm.toLowerCase();
      if (this.entriesLower.has(lower)) return this.entriesLower.get(lower);
      return null;
    }

    listPaths() {
      return Array.from(this.entries.keys());
    }

    async getEntryBytes(path) {
      const entry = this.findEntry(path);
      if (!entry) return null;

      const offset = entry.localHeaderOffset;
      if (offset + 30 > this.bytes.length) {
        throw new Error('ZIP file header out of bounds: ' + entry.name);
      }
      const sig = this.view.getUint32(offset, true);
      if (sig !== 0x04034b50) {
        throw new Error('Invalid ZIP local file header: ' + entry.name);
      }

      const lfNameLen = this.view.getUint16(offset + 26, true);
      const lfExtraLen = this.view.getUint16(offset + 28, true);
      const dataStart = offset + 30 + lfNameLen + lfExtraLen;
      const dataEnd = dataStart + entry.compressedSize;

      if (dataEnd > this.bytes.length) {
        throw new Error('ZIP compressed data truncated: ' + entry.name);
      }

      const slice = this.bytes.subarray(dataStart, dataEnd);
      if (entry.compressionMethod === 0) {
        return new Uint8Array(slice);
      }
      if (entry.compressionMethod === 8) {
        return inflateRaw(slice);
      }
      throw new Error('Unsupported compression method (' + entry.compressionMethod + '): ' + entry.name);
    }

    async getEntryText(path) {
      const bytes = await this.getEntryBytes(path);
      if (!bytes) return null;
      return textDecoder.decode(bytes);
    }
  }

  root.Zip = {
    ZipArchive,
    normalizePath,
    resolveRelativePath,
  };
})(window);
