(function (global) {
  'use strict';

  const root = (global.EpubReader = global.EpubReader || {});
  const SETTINGS_KEY = 'readflow_settings_v1';
  const LEGACY_SETTINGS_KEY = 'epub_reader_settings_v1';
  const STATE_KEY = 'readflow_state_v1';
  const LEGACY_STATE_KEY = 'epub_reader_state_v1';
  const DB_NAME = 'readflow_db_v1';
  const STORE_NAME = 'books';

  const DEFAULT_SETTINGS = {
    theme: 'paper', // paper | sepia | dark | oled
    font: 'serif', // serif | sans | literary | readable
    fontSize: 18,
    lineHeight: 1.75,
    maxWidth: 680,
  };

  let storageMode = 'local'; // 'local' | 'server'
  let serverStatesCache = {};
  const memoryBooks = new Map();

  function emptyBookState() {
    return {
      lastBlockId: null,
      lastPercent: 0,
      updatedAt: 0,
      miniBookmark: null,
      extraBookmarks: [],
      notes: [],
      highlights: [],
      customMeta: null,
    };
  }

  function normalizeBookState(raw) {
    const base = emptyBookState();
    if (!raw || typeof raw !== 'object') return base;
    return {
      ...base,
      ...raw,
      extraBookmarks: Array.isArray(raw.extraBookmarks) ? raw.extraBookmarks : [],
      notes: Array.isArray(raw.notes) ? raw.notes : [],
      highlights: Array.isArray(raw.highlights) ? raw.highlights : [],
      customMeta: raw.customMeta && typeof raw.customMeta === 'object' ? raw.customMeta : null,
    };
  }

  async function initStorageMode() {
    if (!/^https?:$/i.test(window.location.protocol)) {
      storageMode = 'local';
      return storageMode;
    }

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 1600) : null;

    try {
      const res = await fetch('/api/health', {
        cache: 'no-store',
        signal: controller ? controller.signal : undefined,
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.ok && data.mode === 'server') {
          storageMode = 'server';
          await syncAllStatesFromServer();
          return storageMode;
        }
      }
    } catch (_) {
      // Static hosting without backend API -> stay in local browser mode
    } finally {
      if (timer) clearTimeout(timer);
    }

    storageMode = 'local';
    return storageMode;
  }

  function getMode() {
    return storageMode;
  }

  async function syncAllStatesFromServer() {
    if (storageMode !== 'server') return {};
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === 'object') {
          serverStatesCache = data;
          try {
            localStorage.setItem(STATE_KEY, JSON.stringify(data));
          } catch (_) {}
          return serverStatesCache;
        }
      }
    } catch (_) {}
    serverStatesCache = getAllLocalBookStates();
    return serverStatesCache;
  }

  async function checkRemoteState(bookId) {
    if (storageMode !== 'server' || !bookId) return { changed: false, remoteState: null };
    const prevLocal = getBookState(bookId);
    const prevUpdated = Number(prevLocal.updatedAt || 0);
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      if (!res.ok) return { changed: false, remoteState: null };
      const data = await res.json();
      if (!data || typeof data !== 'object') return { changed: false, remoteState: null };

      serverStatesCache = data;
      try {
        localStorage.setItem(STATE_KEY, JSON.stringify(data));
      } catch (_) {}

      const remoteRaw = data[bookId];
      if (!remoteRaw) return { changed: false, remoteState: null };
      const remoteState = normalizeBookState(remoteRaw);
      const changed = Number(remoteState.updatedAt || 0) > prevUpdated + 500;
      return { changed, remoteState, previousState: prevLocal };
    } catch (_) {
      return { changed: false, remoteState: null };
    }
  }

  function getSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY) || localStorage.getItem(LEGACY_SETTINGS_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_SETTINGS, ...parsed };
    } catch (_) {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings(settings) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (_) {}
  }

  function getAllLocalBookStates() {
    try {
      const raw = localStorage.getItem(STATE_KEY) || localStorage.getItem(LEGACY_STATE_KEY);
      if (!raw) return {};
      return JSON.parse(raw) || {};
    } catch (_) {
      return {};
    }
  }

  function getBookState(bookId) {
    const all = storageMode === 'server' ? serverStatesCache : getAllLocalBookStates();
    return normalizeBookState(all[bookId]);
  }

  function saveBookState(bookId, patch, syncRemote) {
    const prev = getBookState(bookId);
    const next = normalizeBookState({ ...prev, ...patch, updatedAt: Date.now() });

    if (storageMode === 'server') {
      serverStatesCache[bookId] = next;
      try {
        localStorage.setItem(STATE_KEY, JSON.stringify(serverStatesCache));
      } catch (_) {}
      if (syncRemote !== false) {
        fetch('/api/state/' + encodeURIComponent(bookId), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(next),
          keepalive: true,
        }).catch(() => {});
      }
      return next;
    }

    try {
      const all = getAllLocalBookStates();
      all[bookId] = next;
      localStorage.setItem(STATE_KEY, JSON.stringify(all));
      return next;
    } catch (_) {
      return next;
    }
  }

  function deleteBookState(bookId) {
    if (storageMode === 'server') {
      delete serverStatesCache[bookId];
    }
    try {
      const all = getAllLocalBookStates();
      delete all[bookId];
      localStorage.setItem(STATE_KEY, JSON.stringify(all));
    } catch (_) {}
  }

  function exportAllBackup() {
    const states = storageMode === 'server' ? { ...serverStatesCache } : getAllLocalBookStates();
    return {
      app: 'ReadFlow',
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: getSettings(),
      states,
    };
  }

  async function importAllBackup(backupObj) {
    if (!backupObj || typeof backupObj !== 'object' || !backupObj.states || typeof backupObj.states !== 'object') {
      throw new Error('Invalid ReadFlow backup file');
    }

    if (backupObj.settings && typeof backupObj.settings === 'object') {
      saveSettings({ ...getSettings(), ...backupObj.settings });
    }

    const incomingStates = backupObj.states;
    const currentAll = storageMode === 'server' ? { ...serverStatesCache } : getAllLocalBookStates();
    let count = 0;

    for (const [bookId, rawState] of Object.entries(incomingStates)) {
      if (!rawState || typeof rawState !== 'object') continue;
      const incoming = normalizeBookState(rawState);
      const existing = normalizeBookState(currentAll[bookId]);
      // Keep whichever is newer, or merge notes/highlights if incoming has data
      const merged = Number(incoming.updatedAt || 0) >= Number(existing.updatedAt || 0)
        ? incoming
        : existing;
      currentAll[bookId] = merged;
      count++;

      if (storageMode === 'server') {
        serverStatesCache[bookId] = merged;
        await fetch('/api/state/' + encodeURIComponent(bookId), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(merged),
        }).catch(() => {});
      }
    }

    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(currentAll));
    } catch (_) {}

    return count;
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('DB open failed'));
    });
  }

  async function saveLibraryBook(record) {
    memoryBooks.set(record.id, record);
    try {
      const db = await openDatabase();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return true;
    } catch (_) {
      return false;
    }
  }

  async function uploadLibraryBook(fileName, arrayBuffer) {
    if (storageMode !== 'server') {
      throw new Error('Not in server mode');
    }
    const res = await fetch('/api/books/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/epub+zip',
        'X-Filename': encodeURIComponent(fileName),
      },
      body: arrayBuffer,
    });
    if (!res.ok) {
      let msg = 'Upload failed';
      try {
        const err = await res.json();
        if (err && err.error) msg = err.error;
      } catch (_) {}
      throw new Error(msg);
    }
    return res.json();
  }

  async function listLibraryBooks() {
    if (storageMode === 'server') {
      const [booksRes] = await Promise.all([
        fetch('/api/books', { cache: 'no-store' }),
        syncAllStatesFromServer(),
      ]);
      if (!booksRes.ok) {
        throw new Error('Failed to load server library');
      }
      return booksRes.json();
    }

    try {
      const db = await openDatabase();
      const rows = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
      db.close();
      for (const r of rows) {
        memoryBooks.set(r.id, r);
      }
      return Array.from(memoryBooks.values()).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    } catch (_) {
      return Array.from(memoryBooks.values()).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    }
  }

  async function getLibraryBook(bookId) {
    if (storageMode === 'server') {
      const books = await listLibraryBooks();
      const meta = books.find((b) => b.id === bookId);
      if (!meta) return null;
      const res = await fetch('/api/books/' + encodeURIComponent(bookId) + '/file');
      if (!res.ok) return null;
      const buffer = await res.arrayBuffer();
      return { ...meta, buffer };
    }

    if (memoryBooks.has(bookId)) {
      return memoryBooks.get(bookId);
    }
    try {
      const db = await openDatabase();
      const row = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(bookId);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
      db.close();
      if (row) memoryBooks.set(row.id, row);
      return row;
    } catch (_) {
      return null;
    }
  }

  async function deleteLibraryBook(bookId) {
    if (storageMode === 'server') {
      deleteBookState(bookId);
      const res = await fetch('/api/books/' + encodeURIComponent(bookId), { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to delete book from server');
      return;
    }

    memoryBooks.delete(bookId);
    deleteBookState(bookId);
    try {
      const db = await openDatabase();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(bookId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    } catch (_) {}
  }

  root.Storage = {
    DEFAULT_SETTINGS,
    initStorageMode,
    getMode,
    syncAllStatesFromServer,
    checkRemoteState,
    getSettings,
    saveSettings,
    getBookState,
    saveBookState,
    deleteBookState,
    exportAllBackup,
    importAllBackup,
    saveLibraryBook,
    uploadLibraryBook,
    listLibraryBooks,
    getLibraryBook,
    deleteLibraryBook,
  };
})(window);
