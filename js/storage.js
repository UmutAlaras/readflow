(function (global) {
  'use strict';

  const root = (global.EpubReader = global.EpubReader || {});
  const SETTINGS_KEY = 'epub_reader_settings_v1';
  const STATE_KEY = 'epub_reader_state_v1';
  const DB_NAME = 'epub_reader_db_v1';
  const STORE_NAME = 'books';

  const DEFAULT_SETTINGS = {
    theme: 'paper', // paper | sepia | dark | oled
    font: 'serif', // serif | sans | literary | readable
    fontSize: 18,
    lineHeight: 1.75,
    maxWidth: 680,
  };

  const memoryBooks = new Map();

  function getSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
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

  function getAllBookStates() {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (!raw) return {};
      return JSON.parse(raw) || {};
    } catch (_) {
      return {};
    }
  }

  function getBookState(bookId) {
    const all = getAllBookStates();
    const base = {
      lastBlockId: null,
      lastPercent: 0,
      updatedAt: 0,
      miniBookmark: null,
      extraBookmarks: [],
      notes: [],
    };
    return all[bookId] ? { ...base, ...all[bookId], notes: all[bookId].notes || [] } : base;
  }

  function saveBookState(bookId, patch) {
    try {
      const all = getAllBookStates();
      const prev = getBookState(bookId);
      all[bookId] = { ...prev, ...patch, updatedAt: Date.now() };
      localStorage.setItem(STATE_KEY, JSON.stringify(all));
      return all[bookId];
    } catch (_) {
      return null;
    }
  }

  function deleteBookState(bookId) {
    try {
      const all = getAllBookStates();
      delete all[bookId];
      localStorage.setItem(STATE_KEY, JSON.stringify(all));
    } catch (_) {}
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

  async function listLibraryBooks() {
    try {
      const db = await openDatabase();
      const rows = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
      db.close();
      // Sync into memory cache (without overwriting newer buffers)
      for (const r of rows) {
        memoryBooks.set(r.id, r);
      }
      return Array.from(memoryBooks.values()).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    } catch (_) {
      return Array.from(memoryBooks.values()).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    }
  }

  async function getLibraryBook(bookId) {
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
    getSettings,
    saveSettings,
    getBookState,
    saveBookState,
    deleteBookState,
    saveLibraryBook,
    listLibraryBooks,
    getLibraryBook,
    deleteLibraryBook,
  };
})(window);
