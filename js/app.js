(function (global) {
  'use strict';

  const { Epub, Storage } = global.EpubReader;

  const FONT_STACKS = {
    serif: "'Literata', 'Lora', Georgia, 'Times New Roman', serif",
    sans: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    literary: "'Lora', 'Palatino Linotype', 'Book Antiqua', Palatino, serif",
    readable: "'Atkinson Hyperlegible', Verdana, Tahoma, sans-serif",
  };

  const THEME_META_COLORS = {
    paper: '#FFFFFF',
    sepia: '#F7F3EA',
    dark: '#141415',
    oled: '#000000',
  };

  const state = {
    settings: Storage.getSettings(),
    currentBook: null,
    bookState: null,
    chapterElements: [],
    blockList: [],
    toastTimer: null,
    saveScrollTimer: null,
    scrollRaf: null,
    lastScrollY: 0,
    isRestoringScroll: false,
    selectedBlockId: null,
    pendingSelection: null, // { blockId, startOffset, endOffset, text }
    activeHighlightId: null,
    editingNoteBlockId: null,
    editingMetaBook: null,
    pendingDeleteBook: null,
    remoteJumpTarget: null,
    lastSyncCheckAt: 0,
    selectionScrollY: 0,
    libraryFilter: 'all',
    libraryQuery: '',
    totalLibraryCount: 0,
  };

  const els = {
    fileInput: document.getElementById('file-input'),
    backupFileInput: document.getElementById('backup-file-input'),
    dropOverlay: document.getElementById('drop-overlay'),
    libraryView: document.getElementById('library-view'),
    readerView: document.getElementById('reader-view'),
    storageModeBadge: document.getElementById('storage-mode-badge'),
    uploadZoneDesc: document.getElementById('upload-zone-desc'),
    libThemeToggle: document.getElementById('lib-theme-toggle'),
    libAddBtn: document.getElementById('lib-add-btn'),
    uploadZone: document.getElementById('upload-zone'),
    bookCount: document.getElementById('book-count'),
    libraryControls: document.getElementById('library-controls'),
    librarySearch: document.getElementById('library-search'),
    bookGrid: document.getElementById('book-grid'),
    emptyLibrary: document.getElementById('empty-library'),
    emptyLibraryTitle: document.getElementById('empty-library-title'),
    emptyLibrarySub: document.getElementById('empty-library-sub'),
    btnSampleBook: document.getElementById('btn-sample-book'),
    btnBackupExport: document.getElementById('btn-backup-export'),
    btnBackupImport: document.getElementById('btn-backup-import'),

    topProgressFill: document.getElementById('top-progress-fill'),
    readerHeader: document.getElementById('reader-header'),
    btnBack: document.getElementById('btn-back'),
    readerTitle: document.getElementById('reader-title'),
    readerSubtitle: document.getElementById('reader-subtitle'),
    btnMiniBookmark: document.getElementById('btn-mini-bookmark'),
    btnThemeQuick: document.getElementById('btn-theme-quick'),
    btnSettings: document.getElementById('btn-settings'),
    btnDrawer: document.getElementById('btn-drawer'),
    readerScrollArea: document.getElementById('reader-scroll-area'),
    readerContent: document.getElementById('reader-content'),
    readerEndBanner: document.getElementById('reader-end-banner'),
    btnEndBack: document.getElementById('btn-end-back'),
    jumpBookmarkPill: document.getElementById('jump-bookmark-pill'),
    jumpBookmarkPct: document.getElementById('jump-bookmark-pct'),
    syncBanner: document.getElementById('sync-banner'),
    syncBannerText: document.getElementById('sync-banner-text'),
    btnSyncJump: document.getElementById('btn-sync-jump'),
    btnSyncDismiss: document.getElementById('btn-sync-dismiss'),
    blockActionBar: document.getElementById('block-action-bar'),
    btnBlockHighlight: document.getElementById('btn-block-highlight'),
    btnBlockHighlightLabel: document.getElementById('btn-block-highlight-label'),
    sepBlockHighlight: document.getElementById('sep-block-highlight'),
    btnBlockNote: document.getElementById('btn-block-note'),
    btnBlockNoteLabel: document.getElementById('btn-block-note-label'),
    btnBlockBookmark: document.getElementById('btn-block-bookmark'),
    btnBlockBookmarkLabel: document.getElementById('btn-block-bookmark-label'),
    btnBlockFocus: document.getElementById('btn-block-focus'),
    btnBlockClose: document.getElementById('btn-block-close'),
    readerFooter: document.getElementById('reader-footer'),
    footerChapter: document.getElementById('footer-chapter'),
    footerStats: document.getElementById('footer-stats'),

    panelBackdrop: document.getElementById('panel-backdrop'),
    settingsSheet: document.getElementById('settings-sheet'),
    btnCloseSettings: document.getElementById('btn-close-settings'),
    fontSizeRange: document.getElementById('font-size-range'),
    fontSizeVal: document.getElementById('font-size-val'),
    btnFontDec: document.getElementById('btn-font-dec'),
    btnFontInc: document.getElementById('btn-font-inc'),

    noteSheet: document.getElementById('note-sheet'),
    noteSheetTitle: document.getElementById('note-sheet-title'),
    btnCloseNote: document.getElementById('btn-close-note'),
    noteMetaLabel: document.getElementById('note-meta-label'),
    noteQuotePreview: document.getElementById('note-quote-preview'),
    noteTextarea: document.getElementById('note-textarea'),
    btnNoteDelete: document.getElementById('btn-note-delete'),
    btnNoteCancel: document.getElementById('btn-note-cancel'),
    btnNoteSave: document.getElementById('btn-note-save'),

    editBookSheet: document.getElementById('edit-book-sheet'),
    btnCloseEditBook: document.getElementById('btn-close-edit-book'),
    editBookTitle: document.getElementById('edit-book-title'),
    editBookAuthor: document.getElementById('edit-book-author'),
    btnEditBookReset: document.getElementById('btn-edit-book-reset'),
    btnEditBookCancel: document.getElementById('btn-edit-book-cancel'),
    btnEditBookSave: document.getElementById('btn-edit-book-save'),

    confirmModal: document.getElementById('confirm-modal'),
    confirmBookName: document.getElementById('confirm-book-name'),
    btnConfirmCancel: document.getElementById('btn-confirm-cancel'),
    btnConfirmRemove: document.getElementById('btn-confirm-remove'),

    navDrawer: document.getElementById('nav-drawer'),
    btnCloseDrawer: document.getElementById('btn-close-drawer'),
    tocList: document.getElementById('toc-list'),
    miniBookmarkCard: document.getElementById('mini-bookmark-card'),
    btnDrawerSetMini: document.getElementById('btn-drawer-set-mini'),
    btnAddExtraBookmark: document.getElementById('btn-add-extra-bookmark'),
    extraBookmarksList: document.getElementById('extra-bookmarks-list'),
    notesTabCount: document.getElementById('notes-tab-count'),
    btnExportNotes: document.getElementById('btn-export-notes'),
    notesList: document.getElementById('notes-list'),
    bookSearchInput: document.getElementById('book-search-input'),
    searchStatus: document.getElementById('search-status'),
    searchResults: document.getElementById('search-results'),

    loadingOverlay: document.getElementById('loading-overlay'),
    loadingText: document.getElementById('loading-text'),
    toast: document.getElementById('toast'),
  };

  function showToast(msg) {
    if (state.toastTimer) clearTimeout(state.toastTimer);
    els.toast.textContent = msg;
    els.toast.hidden = false;
    state.toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2400);
  }

  function showLoading(show, text) {
    els.loadingText.textContent = text || 'Opening book...';
    els.loadingOverlay.hidden = !show;
  }

  function updateModeBadge() {
    const isServer = Storage.getMode() === 'server';
    els.storageModeBadge.hidden = false;
    els.storageModeBadge.classList.toggle('is-server', isServer);
    els.storageModeBadge.textContent = isServer ? 'Server synced' : 'Local browser';
    els.uploadZoneDesc.textContent = isServer
      ? 'Books live on your server — reading progress, bookmarks, highlights, and notes sync across devices.'
      : 'Books stay in your browser — reading progress, bookmarks, highlights, and notes are saved locally.';
  }

  function applySettings(preserveReadingPosition) {
    let anchorBlock = null;
    let anchorOffset = 0;
    if (preserveReadingPosition && state.currentBook) {
      anchorBlock = getCurrentTopBlock();
      if (anchorBlock) {
        anchorOffset = anchorBlock.getBoundingClientRect().top;
      }
    }

    const s = state.settings;
    document.documentElement.setAttribute('data-theme', s.theme);
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute('content', THEME_META_COLORS[s.theme] || '#FFFFFF');

    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--reader-font', FONT_STACKS[s.font] || FONT_STACKS.serif);
    rootStyle.setProperty('--reader-size', s.fontSize + 'px');
    rootStyle.setProperty('--reader-lh', String(s.lineHeight));
    rootStyle.setProperty('--reader-width', s.maxWidth + 'px');

    els.fontSizeRange.value = String(s.fontSize);
    els.fontSizeVal.textContent = s.fontSize + ' px';

    document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.themeChoice === s.theme);
    });
    document.querySelectorAll('[data-font-choice]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.fontChoice === s.font);
    });
    document.querySelectorAll('[data-lh-choice]').forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.lhChoice) === Number(s.lineHeight));
    });
    document.querySelectorAll('[data-width-choice]').forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.widthChoice) === Number(s.maxWidth));
    });

    Storage.saveSettings(s);

    if (preserveReadingPosition && anchorBlock) {
      requestAnimationFrame(() => {
        const newTop = anchorBlock.getBoundingClientRect().top;
        window.scrollBy(0, newTop - anchorOffset);
      });
    }
  }

  function toggleQuickDarkMode() {
    const isDark = state.settings.theme === 'dark' || state.settings.theme === 'oled';
    state.settings.theme = isDark ? 'paper' : 'dark';
    applySettings(false);
    showToast(isDark ? 'Light mode' : 'Dark mode');
  }

  // =========================================================================
  // LIBRARY (SORTED BY RECENTLY READ + FILTER + METADATA EDIT + SAFE DELETE)
  // =========================================================================

  function getDisplayBookMeta(book, bState) {
    const custom = bState && bState.customMeta;
    return {
      title: (custom && custom.title) ? custom.title : book.title,
      author: (custom && custom.author) ? custom.author : (book.author || 'Unknown Author'),
    };
  }

  async function renderLibrary() {
    let books = [];
    try {
      books = await Storage.listLibraryBooks();
    } catch (err) {
      console.error(err);
      showToast('Failed to load library');
    }

    const enriched = books.map((book) => {
      const bState = Storage.getBookState(book.id);
      const display = getDisplayBookMeta(book, bState);
      const pct = Math.round(bState.lastPercent || 0);
      const sortScore = Math.max(Number(bState.updatedAt || 0), Number(book.addedAt || 0));
      return { book, bState, display, pct, sortScore };
    });

    enriched.sort((a, b) => b.sortScore - a.sortScore);
    state.totalLibraryCount = enriched.length;
    els.libraryControls.hidden = enriched.length === 0;

    const q = (state.libraryQuery || '').trim().toLocaleLowerCase();
    const filtered = enriched.filter((entry) => {
      if (state.libraryFilter === 'reading' && !(entry.pct > 0 && entry.pct < 98)) return false;
      if (state.libraryFilter === 'finished' && entry.pct < 98) return false;
      if (q) {
        const hay = (entry.display.title + ' ' + entry.display.author).toLocaleLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    els.bookCount.textContent = filtered.length === enriched.length
      ? enriched.length + (enriched.length === 1 ? ' book' : ' books')
      : filtered.length + ' / ' + enriched.length + ' books';

    els.bookGrid.innerHTML = '';

    if (!filtered.length) {
      els.emptyLibrary.hidden = false;
      if (enriched.length > 0) {
        els.emptyLibraryTitle.textContent = 'No matching books.';
        els.emptyLibrarySub.textContent = 'Try clearing the filter or search query.';
        els.btnSampleBook.hidden = true;
      } else {
        els.emptyLibraryTitle.textContent = 'No books yet.';
        els.emptyLibrarySub.textContent = 'Add an .epub file above to start reading, or test ReadFlow with a short public-domain classic.';
        els.btnSampleBook.hidden = false;
      }
      return;
    }
    els.emptyLibrary.hidden = true;

    for (const { book, bState, display, pct } of filtered) {
      const hasMini = !!bState.miniBookmark;

      const card = document.createElement('div');
      card.className = 'book-card';
      card.tabIndex = 0;

      const coverWrap = document.createElement('div');
      coverWrap.className = 'book-cover';
      const coverSrc = book.coverUrl || book.coverDataUrl;
      if (coverSrc) {
        const img = document.createElement('img');
        img.src = coverSrc;
        img.alt = display.title;
        img.loading = 'lazy';
        coverWrap.appendChild(img);
      } else {
        const fb = document.createElement('span');
        fb.className = 'book-cover-fallback';
        fb.textContent = display.title;
        coverWrap.appendChild(fb);
      }

      const info = document.createElement('div');
      info.className = 'book-info';

      const topInfo = document.createElement('div');
      const titleEl = document.createElement('div');
      titleEl.className = 'book-card-title';
      titleEl.textContent = display.title;
      const authorEl = document.createElement('div');
      authorEl.className = 'book-card-author';
      authorEl.textContent = display.author;
      topInfo.append(titleEl, authorEl);

      const meta = document.createElement('div');
      meta.className = 'book-card-meta';
      const bar = document.createElement('div');
      bar.className = 'book-progress-track';
      const fill = document.createElement('div');
      fill.className = 'book-progress-fill';
      fill.style.width = pct + '%';
      bar.appendChild(fill);

      const stats = document.createElement('div');
      stats.className = 'book-card-stats';
      const pctLabel = document.createElement('span');
      pctLabel.textContent = pct >= 98 ? 'Finished' : pct > 0 ? pct + '% read' : 'New';
      stats.appendChild(pctLabel);

      const annotationsCount = (bState.notes || []).length + (bState.highlights || []).length;
      if (hasMini || annotationsCount > 0) {
        const rightBadges = document.createElement('span');
        rightBadges.className = 'book-card-badges';
        if (annotationsCount > 0) {
          const noteBadge = document.createElement('span');
          noteBadge.textContent = annotationsCount + (annotationsCount === 1 ? ' note' : ' notes');
          rightBadges.appendChild(noteBadge);
        }
        if (hasMini) {
          const bmBadge = document.createElement('span');
          bmBadge.className = 'mini-badge-inline';
          bmBadge.textContent = (annotationsCount > 0 ? ' · ' : '') + Math.round(bState.miniBookmark.percent || 0) + '% pin';
          rightBadges.appendChild(bmBadge);
        }
        stats.appendChild(rightBadges);
      }

      meta.append(bar, stats);
      info.append(topInfo, meta);

      const cardActions = document.createElement('div');
      cardActions.className = 'book-card-actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'book-edit-btn';
      editBtn.title = 'Edit title or author';
      editBtn.setAttribute('aria-label', 'Edit ' + display.title);
      editBtn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg>';
      editBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openEditBookSheet(book, bState);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'book-delete-btn';
      delBtn.title = 'Remove from library';
      delBtn.setAttribute('aria-label', 'Remove ' + display.title);
      delBtn.textContent = '×';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openDeleteConfirm(book, display.title);
      });

      cardActions.append(editBtn, delBtn);
      card.append(coverWrap, info, cardActions);

      const openHandler = () => openStoredBook(book.id);
      card.addEventListener('click', openHandler);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openHandler();
        }
      });

      els.bookGrid.appendChild(card);
    }
  }

  function openDeleteConfirm(book, displayTitle) {
    closeAllPanels();
    state.pendingDeleteBook = { id: book.id, title: displayTitle };
    els.confirmBookName.textContent = displayTitle;
    els.panelBackdrop.hidden = false;
    els.confirmModal.hidden = false;
  }

  function openEditBookSheet(book, bState) {
    closeAllPanels();
    const display = getDisplayBookMeta(book, bState);
    state.editingMetaBook = book;
    els.editBookTitle.value = display.title;
    els.editBookAuthor.value = display.author;
    els.panelBackdrop.hidden = false;
    els.editBookSheet.hidden = false;
    setTimeout(() => els.editBookTitle.focus(), 50);
  }

  async function saveEditBookMetadata() {
    if (!state.editingMetaBook) return;
    const book = state.editingMetaBook;
    const title = els.editBookTitle.value.trim();
    const author = els.editBookAuthor.value.trim();
    if (!title) {
      showToast('Title cannot be empty');
      els.editBookTitle.focus();
      return;
    }
    Storage.saveBookState(book.id, {
      customMeta: {
        title,
        author: author || 'Unknown Author',
      },
    });
    closeAllPanels();
    await renderLibrary();
    showToast('Book details updated');
  }

  async function resetEditBookMetadata() {
    if (!state.editingMetaBook) return;
    Storage.saveBookState(state.editingMetaBook.id, { customMeta: null });
    closeAllPanels();
    await renderLibrary();
    showToast('Book details reset');
  }

  async function handleFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => /\.epub$/i.test(f.name));
    if (!files.length) {
      showToast('Please select a valid .epub file');
      return;
    }

    const isServer = Storage.getMode() === 'server';
    showLoading(true, files.length > 1 ? 'Adding books...' : 'Preparing book...');
    let lastOpenedParsed = null;

    try {
      for (const file of files) {
        const buffer = await file.arrayBuffer();
        if (isServer) {
          const uploaded = await Storage.uploadLibraryBook(file.name, buffer);
          if (files.length === 1) {
            lastOpenedParsed = await Epub.parseEpub(buffer, uploaded.fileName, uploaded.id);
          }
        } else {
          const parsed = await Epub.parseEpub(buffer, file.name);
          await Storage.saveLibraryBook({
            id: parsed.id,
            fileName: file.name,
            title: parsed.title,
            author: parsed.author,
            coverDataUrl: parsed.coverDataUrl,
            totalWords: parsed.totalWords,
            addedAt: Date.now(),
            buffer,
          });
          if (files.length === 1) {
            lastOpenedParsed = parsed;
          } else {
            parsed.dispose();
          }
        }
      }

      await renderLibrary();
      if (files.length === 1 && lastOpenedParsed) {
        openParsedBook(lastOpenedParsed);
      } else {
        showToast(files.length + ' books added to library');
      }
    } catch (err) {
      console.error(err);
      showToast('Could not open book: ' + (err.message || 'Unknown error'));
    } finally {
      showLoading(false);
    }
  }

  async function openStoredBook(bookId) {
    showLoading(true, 'Opening book...');
    try {
      const record = await Storage.getLibraryBook(bookId);
      if (!record || !record.buffer) {
        showToast('Book file not found — try adding it again');
        return;
      }
      const parsed = await Epub.parseEpub(record.buffer, record.fileName, record.id);
      openParsedBook(parsed);
    } catch (err) {
      console.error(err);
      showToast('Could not open book: ' + (err.message || 'Error'));
    } finally {
      showLoading(false);
    }
  }

  // =========================================================================
  // IN-MEMORY PUBLIC-DOMAIN SAMPLE EPUB BUILDER (ZERO DEPENDENCIES)
  // =========================================================================

  const CRC_TABLE = (() => {
    const tbl = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      tbl[n] = c >>> 0;
    }
    return tbl;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function buildStoredZip(files) {
    const enc = new TextEncoder();
    const localChunks = [];
    const centralChunks = [];
    let offset = 0;

    for (const file of files) {
      const nameBytes = enc.encode(file.name);
      const dataBytes = typeof file.data === 'string' ? enc.encode(file.data) : file.data;
      const crc = crc32(dataBytes);

      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(8, 0, true); // stored
      lv.setUint32(14, crc, true);
      lv.setUint32(18, dataBytes.length, true);
      lv.setUint32(22, dataBytes.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lh.set(nameBytes, 30);

      localChunks.push(lh, dataBytes);

      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(10, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, dataBytes.length, true);
      cv.setUint32(24, dataBytes.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);

      centralChunks.push(ch);
      offset += lh.length + dataBytes.length;
    }

    const cdSize = centralChunks.reduce((sum, a) => sum + a.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);

    const totalLen = offset + cdSize + eocd.length;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    for (const c of localChunks) { out.set(c, pos); pos += c.length; }
    for (const c of centralChunks) { out.set(c, pos); pos += c.length; }
    out.set(eocd, pos);
    return out.buffer;
  }

  async function loadSampleBook() {
    const sampleFiles = [
      { name: 'mimetype', data: 'application/epub+zip' },
      {
        name: 'META-INF/container.xml',
        data: '<?xml version="1.0" encoding="UTF-8"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
      },
      {
        name: 'OEBPS/content.opf',
        data: '<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Meditations (Sample Excerpts)</dc:title><dc:creator>Marcus Aurelius</dc:creator><dc:language>en</dc:language></metadata><manifest><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/><item id="ch2" href="ch2.xhtml" media-type="application/xhtml+xml"/></manifest><spine toc="ncx"><itemref idref="ch1"/><itemref idref="ch2"/></spine></package>',
      },
      {
        name: 'OEBPS/toc.ncx',
        data: '<?xml version="1.0" encoding="UTF-8"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><navMap><navPoint id="p1" playOrder="1"><navLabel><text>Book II — Morning Reflections</text></navLabel><content src="ch1.xhtml"/></navPoint><navPoint id="p2" playOrder="2"><navLabel><text>Book IV — The Inner Citadel</text></navLabel><content src="ch2.xhtml"/></navPoint></navMap></ncx>',
      },
      {
        name: 'OEBPS/ch1.xhtml',
        data: '<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Book II — Morning Reflections</h1><p>Begin the morning by saying to yourself, I shall meet with the busybody, the ungrateful, arrogant, deceitful, envious, unsocial. All these things happen to them by reason of their ignorance of what is good and evil.</p><p>You have power over your mind — not outside events. Realize this, and you will find strength.</p><p>Try tapping any paragraph to pin a red Mini Bookmark, select a phrase to highlight it, or attach your own note. Everything stays saved locally or syncs if you run ReadFlow on your own server.</p></body></html>',
      },
      {
        name: 'OEBPS/ch2.xhtml',
        data: '<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Book IV — The Inner Citadel</h1><p>Nowhere either with more quiet or more freedom from trouble does a man retire than into his own soul, particularly when he has within him such thoughts that by looking into them he is immediately in perfect tranquility.</p><p>Waste no more time arguing about what a good man should be. Be one.</p><p>The happiness of your life depends upon the quality of your thoughts: therefore, guard accordingly, and take care that you entertain no notions unsuitable to virtue and reasonable nature.</p></body></html>',
      },
    ];

    const buffer = buildStoredZip(sampleFiles);
    const fileName = 'Marcus Aurelius - Meditations (Sample).epub';
    const isServer = Storage.getMode() === 'server';
    showLoading(true, 'Loading sample book...');
    try {
      if (isServer) {
        const uploaded = await Storage.uploadLibraryBook(fileName, buffer);
        const parsed = await Epub.parseEpub(buffer, uploaded.fileName, uploaded.id);
        await renderLibrary();
        openParsedBook(parsed);
      } else {
        const parsed = await Epub.parseEpub(buffer, fileName);
        await Storage.saveLibraryBook({
          id: parsed.id,
          fileName,
          title: parsed.title,
          author: parsed.author,
          coverDataUrl: parsed.coverDataUrl,
          totalWords: parsed.totalWords,
          addedAt: Date.now(),
          buffer,
        });
        await renderLibrary();
        openParsedBook(parsed);
      }
    } catch (err) {
      console.error(err);
      showToast('Failed to open sample book');
    } finally {
      showLoading(false);
    }
  }

  // =========================================================================
  // BACKUP EXPORT & RESTORE
  // =========================================================================

  function exportBackupJson() {
    const payload = Storage.exportAllBackup();
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'readflow-backup-' + stamp + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Backup downloaded');
  }

  async function importBackupFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const count = await Storage.importAllBackup(parsed);
      state.settings = Storage.getSettings();
      applySettings(false);
      await renderLibrary();
      showToast('Restored state for ' + count + (count === 1 ? ' book' : ' books'));
    } catch (err) {
      console.error(err);
      showToast('Invalid backup file');
    }
  }

  // =========================================================================
  // READER & CONTINUOUS SCROLL
  // =========================================================================

  function closeCurrentBook() {
    clearBlockSelection();
    hideSyncBanner();
    closeAllPanels();
    if (state.currentBook) {
      state.currentBook.dispose();
      state.currentBook = null;
    }
    state.bookState = null;
    state.editingNoteBlockId = null;
    state.chapterElements = [];
    state.blockList = [];
    els.readerContent.innerHTML = '';
    els.readerView.hidden = true;
    els.readerView.classList.remove('chrome-hidden');
    els.libraryView.hidden = false;
    window.scrollTo(0, 0);
    renderLibrary();
  }

  function applyReaderHeaderTitle() {
    if (!state.currentBook) return;
    const display = getDisplayBookMeta(state.currentBook, state.bookState);
    els.readerTitle.textContent = display.title;
  }

  function openParsedBook(book) {
    if (state.currentBook) {
      state.currentBook.dispose();
    }
    clearBlockSelection();
    hideSyncBanner();
    closeAllPanels();
    state.currentBook = book;
    state.bookState = Storage.getBookState(book.id);
    state.lastSyncCheckAt = Date.now();

    els.libraryView.hidden = true;
    els.readerView.hidden = false;
    els.readerView.classList.remove('chrome-hidden');
    applyReaderHeaderTitle();
    els.readerSubtitle.textContent = getDisplayBookMeta(book, state.bookState).author;

    renderChapters(book);
    renderToc(book);
    applyMiniBookmarkVisual();
    applyHighlightsVisual();
    applyNotesVisual();
    renderBookmarksDrawer();
    renderNotesDrawer();

    els.bookSearchInput.value = '';
    els.searchStatus.textContent = '';
    els.searchResults.innerHTML = '';

    state.isRestoringScroll = true;
    requestAnimationFrame(() => {
      restoreReadingPosition();
      updateScrollMetrics();
      setTimeout(() => {
        state.isRestoringScroll = false;
      }, 150);
    });
  }

  function renderChapters(book) {
    els.readerContent.innerHTML = '';
    state.chapterElements = [];
    const frag = document.createDocumentFragment();

    book.chapters.forEach((ch, idx) => {
      const section = document.createElement('section');
      section.className = 'epub-chapter';
      section.dataset.chapterIndex = String(ch.index);
      section.dataset.chapterOrder = String(idx);

      if (book.chapters.length > 1) {
        const divider = document.createElement('div');
        divider.className = 'chapter-divider-label';
        divider.textContent = ch.title;
        section.appendChild(divider);
      }

      const bodyWrap = document.createElement('div');
      bodyWrap.innerHTML = ch.html;
      section.appendChild(bodyWrap);

      frag.appendChild(section);
      state.chapterElements.push({ el: section, chapter: ch });
    });

    els.readerContent.appendChild(frag);
    els.readerEndBanner.hidden = false;
    state.blockList = Array.from(els.readerContent.querySelectorAll('[data-block-id]'));
  }

  function restoreReadingPosition() {
    const bs = state.bookState;
    if (!bs) {
      window.scrollTo(0, 0);
      return;
    }

    const targetBlockId = bs.lastBlockId || (bs.miniBookmark && bs.miniBookmark.blockId);
    if (targetBlockId) {
      const el = els.readerContent.querySelector('[data-block-id="' + CSS.escape(targetBlockId) + '"]');
      if (el) {
        scrollToElement(el, false);
        return;
      }
    }

    if (bs.lastPercent > 0) {
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      window.scrollTo(0, (bs.lastPercent / 100) * maxScroll);
      return;
    }

    window.scrollTo(0, 0);
  }

  function scrollToElement(el, smooth) {
    if (!el) return;
    const headerOffset = els.readerHeader.offsetHeight + 18;
    const top = el.getBoundingClientRect().top + window.scrollY - headerOffset;
    window.scrollTo({
      top: Math.max(0, top),
      behavior: smooth ? 'smooth' : 'auto',
    });
  }

  function flashBlock(el) {
    if (!el) return;
    el.classList.remove('flash-highlight');
    void el.offsetWidth;
    el.classList.add('flash-highlight');
    setTimeout(() => el.classList.remove('flash-highlight'), 1700);
  }

  function getCurrentTopBlock() {
    if (!state.blockList.length) return null;
    const threshold = els.readerView.classList.contains('chrome-hidden') ? 16 : els.readerHeader.offsetHeight + 14;

    let lo = 0;
    let hi = state.blockList.length - 1;
    let best = state.blockList[0];

    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const rect = state.blockList[mid].getBoundingClientRect();
      if (rect.bottom > threshold) {
        best = state.blockList[mid];
        hi = mid - 1;
      } else {
        lo = mid + 1;
      }
    }
    return best;
  }

  function getScrollPercent() {
    const docEl = document.documentElement;
    const maxScroll = docEl.scrollHeight - window.innerHeight;
    if (maxScroll <= 0) return 100;
    return Math.min(100, Math.max(0, (window.scrollY / maxScroll) * 100));
  }

  function getCurrentChapter() {
    if (!state.chapterElements.length) return null;
    const threshold = els.readerHeader.offsetHeight + 40;
    let current = state.chapterElements[0].chapter;
    for (const item of state.chapterElements) {
      const rect = item.el.getBoundingClientRect();
      if (rect.top <= threshold) {
        current = item.chapter;
      } else {
        break;
      }
    }
    return current;
  }

  function updateScrollMetrics() {
    if (!state.currentBook || els.readerView.hidden) return;

    const pct = getScrollPercent();
    const roundedPct = Math.round(pct);
    els.topProgressFill.style.width = pct.toFixed(2) + '%';

    const ch = getCurrentChapter();
    const chTitle = ch ? ch.title : getDisplayBookMeta(state.currentBook, state.bookState).title;
    els.readerSubtitle.textContent = chTitle;
    els.footerChapter.textContent = chTitle;

    const remainingWords = Math.max(0, Math.round(state.currentBook.totalWords * (1 - pct / 100)));
    const remainingMins = Math.ceil(remainingWords / 210);
    els.footerStats.textContent = remainingMins > 0
      ? roundedPct + '% · ~' + remainingMins + ' min left'
      : roundedPct + '% · Finished';

    updateJumpBookmarkPill();

    if (!state.isRestoringScroll) {
      if (state.saveScrollTimer) clearTimeout(state.saveScrollTimer);
      state.saveScrollTimer = setTimeout(() => {
        const topBlock = getCurrentTopBlock();
        if (!state.currentBook) return;
        state.bookState = Storage.saveBookState(state.currentBook.id, {
          lastBlockId: topBlock ? topBlock.dataset.blockId : null,
          lastPercent: Number(pct.toFixed(2)),
        });
      }, 250);
    }
  }

  // =========================================================================
  // CROSS-DEVICE SYNC (WHISPERSYNC-STYLE)
  // =========================================================================

  function hideSyncBanner() {
    state.remoteJumpTarget = null;
    if (els.syncBanner) els.syncBanner.hidden = true;
  }

  async function checkCrossDeviceUpdates() {
    if (!state.currentBook || els.readerView.hidden || Storage.getMode() !== 'server') return;
    const now = Date.now();
    if (now - state.lastSyncCheckAt < 8000) return;
    state.lastSyncCheckAt = now;

    const { changed, remoteState } = await Storage.checkRemoteState(state.currentBook.id);
    if (!changed || !remoteState) return;

    state.bookState = remoteState;
    applyReaderHeaderTitle();
    applyMiniBookmarkVisual();
    applyHighlightsVisual();
    applyNotesVisual();
    renderBookmarksDrawer();
    renderNotesDrawer();
    updateJumpBookmarkPill();

    const remotePct = Number(remoteState.lastPercent || 0);
    const localPct = getScrollPercent();
    if (Math.abs(remotePct - localPct) >= 2 && (remoteState.lastBlockId || remotePct > 0)) {
      state.remoteJumpTarget = {
        blockId: remoteState.lastBlockId,
        percent: remotePct,
      };
      els.syncBannerText.textContent = 'Synced from another device · ' + Math.round(remotePct) + '%';
      els.syncBanner.hidden = false;
    }
  }

  // =========================================================================
  // MINI BOOKMARK & EXTRA BOOKMARKS
  // =========================================================================

  function getBlockTextNodes(blockEl) {
    const nodes = [];
    if (!blockEl) return nodes;
    const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const p = node.parentElement;
        if (p && p.closest('.mini-ayrac-inline-tag, .inline-note-card')) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let cur;
    while ((cur = walker.nextNode())) {
      nodes.push(cur);
    }
    return nodes;
  }

  function getPureBlockText(blockEl) {
    if (!blockEl) return '';
    return getBlockTextNodes(blockEl).map((n) => n.nodeValue).join('').replace(/\s+/g, ' ').trim();
  }

  function extractSnippet(blockEl) {
    const text = getPureBlockText(blockEl);
    if (!text) return 'Image / Chapter start';
    return text.length > 110 ? text.slice(0, 107) + '...' : text;
  }

  function getChapterTitleForBlock(blockEl) {
    if (!blockEl || !state.currentBook) return '';
    const chIdx = Number(blockEl.dataset.chapterIndex);
    const ch = state.currentBook.chapters.find((c) => c.index === chIdx);
    return ch ? ch.title : '';
  }

  function setMiniBookmarkOnBlock(blockEl) {
    if (!state.currentBook || !blockEl) return;
    const blockId = blockEl.dataset.blockId;
    const pct = Number(getScrollPercent().toFixed(1));
    const miniBookmark = {
      blockId,
      chapterIndex: Number(blockEl.dataset.chapterIndex || 0),
      chapterTitle: getChapterTitleForBlock(blockEl),
      snippet: extractSnippet(blockEl),
      percent: pct,
      savedAt: Date.now(),
    };

    state.bookState = Storage.saveBookState(state.currentBook.id, { miniBookmark });
    applyMiniBookmarkVisual();
    refreshSelectionBar();
    renderBookmarksDrawer();
    updateJumpBookmarkPill();
    showToast('Mini bookmark pinned · ' + Math.round(pct) + '%');
  }

  function clearMiniBookmark() {
    if (!state.currentBook) return;
    state.bookState = Storage.saveBookState(state.currentBook.id, { miniBookmark: null });
    applyMiniBookmarkVisual();
    refreshSelectionBar();
    renderBookmarksDrawer();
    updateJumpBookmarkPill();
    showToast('Mini bookmark removed');
  }

  function toggleMiniBookmarkFromHeader() {
    const topBlock = getCurrentTopBlock();
    if (!topBlock) return;
    const currentMini = state.bookState && state.bookState.miniBookmark;
    if (currentMini && currentMini.blockId === topBlock.dataset.blockId) {
      clearMiniBookmark();
    } else {
      setMiniBookmarkOnBlock(topBlock);
    }
  }

  function applyMiniBookmarkVisual() {
    els.readerContent.querySelectorAll('.is-bookmarked').forEach((el) => {
      el.classList.remove('is-bookmarked');
    });
    els.readerContent.querySelectorAll('.mini-ayrac-inline-tag').forEach((el) => el.remove());

    const mini = state.bookState && state.bookState.miniBookmark;
    els.btnMiniBookmark.classList.toggle('has-bookmark', !!mini);
    if (!mini || !mini.blockId) return;

    const target = els.readerContent.querySelector('[data-block-id="' + CSS.escape(mini.blockId) + '"]');
    if (!target) return;

    target.classList.add('is-bookmarked');
    const tag = document.createElement('div');
    tag.className = 'mini-ayrac-inline-tag';

    const label = document.createElement('span');
    label.textContent = 'Mini Bookmark';

    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'mini-ayrac-inline-remove';
    rmBtn.title = 'Remove bookmark';
    rmBtn.setAttribute('aria-label', 'Remove Mini Bookmark');
    rmBtn.textContent = '×';
    rmBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      clearMiniBookmark();
    });

    tag.append(label, rmBtn);
    target.insertBefore(tag, target.firstChild);
  }

  function updateJumpBookmarkPill() {
    const mini = state.bookState && state.bookState.miniBookmark;
    if (!mini || !mini.blockId || state.selectedBlockId) {
      els.jumpBookmarkPill.hidden = true;
      return;
    }
    const target = els.readerContent.querySelector('[data-block-id="' + CSS.escape(mini.blockId) + '"]');
    if (!target) {
      els.jumpBookmarkPill.hidden = true;
      return;
    }

    const rect = target.getBoundingClientRect();
    const isVisible = rect.bottom > 40 && rect.top < window.innerHeight - 40;
    els.jumpBookmarkPill.hidden = isVisible;
    els.jumpBookmarkPct.textContent = Math.round(mini.percent || 0) + '%';
  }

  function jumpToMiniBookmark() {
    const mini = state.bookState && state.bookState.miniBookmark;
    if (!mini || !mini.blockId) return;
    const target = els.readerContent.querySelector('[data-block-id="' + CSS.escape(mini.blockId) + '"]');
    if (target) {
      scrollToElement(target, true);
      flashBlock(target);
    }
  }

  function addExtraBookmark() {
    const topBlock = getCurrentTopBlock();
    if (!state.currentBook || !topBlock) return;
    const list = (state.bookState && state.bookState.extraBookmarks) ? [...state.bookState.extraBookmarks] : [];
    const pct = Number(getScrollPercent().toFixed(1));
    list.unshift({
      id: 'bm-' + Date.now(),
      blockId: topBlock.dataset.blockId,
      chapterTitle: getChapterTitleForBlock(topBlock),
      snippet: extractSnippet(topBlock),
      percent: pct,
      savedAt: Date.now(),
    });
    state.bookState = Storage.saveBookState(state.currentBook.id, { extraBookmarks: list });
    renderBookmarksDrawer();
    showToast('Bookmark added');
  }

  function renderBookmarksDrawer() {
    const mini = state.bookState && state.bookState.miniBookmark;
    els.miniBookmarkCard.innerHTML = '';

    if (mini) {
      const card = document.createElement('div');
      card.className = 'bookmark-card';
      const title = document.createElement('div');
      title.className = 'bookmark-card-title';
      title.textContent = (mini.chapterTitle || 'Chapter') + ' · ' + Math.round(mini.percent || 0) + '%';
      const snippet = document.createElement('p');
      snippet.className = 'bookmark-card-snippet';
      snippet.textContent = mini.snippet;

      const actions = document.createElement('div');
      actions.className = 'bookmark-card-actions';
      const leftBtns = document.createElement('div');
      leftBtns.className = 'left-btns';

      const goBtn = document.createElement('button');
      goBtn.type = 'button';
      goBtn.className = 'mini-text-btn';
      goBtn.textContent = 'Go to';
      goBtn.addEventListener('click', () => {
        closeAllPanels();
        jumpToMiniBookmark();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'mini-text-btn';
      delBtn.textContent = 'Remove';
      delBtn.addEventListener('click', clearMiniBookmark);

      leftBtns.append(goBtn, delBtn);
      actions.appendChild(leftBtns);
      card.append(title, snippet, actions);
      els.miniBookmarkCard.appendChild(card);
    } else {
      const empty = document.createElement('p');
      empty.className = 'bookmark-empty';
      empty.textContent = 'No Mini Bookmark yet. Tap the bookmark icon above or double-tap any paragraph to pin it.';
      els.miniBookmarkCard.appendChild(empty);
    }

    const extras = (state.bookState && state.bookState.extraBookmarks) || [];
    els.extraBookmarksList.innerHTML = '';
    if (!extras.length) {
      const emptyExtra = document.createElement('p');
      emptyExtra.className = 'bookmark-empty';
      emptyExtra.textContent = 'No additional bookmarks.';
      els.extraBookmarksList.appendChild(emptyExtra);
      return;
    }

    for (const item of extras) {
      const li = document.createElement('li');
      const card = document.createElement('div');
      card.className = 'bookmark-card';
      const title = document.createElement('div');
      title.className = 'bookmark-card-title';
      title.textContent = (item.chapterTitle || 'Chapter') + ' · ' + Math.round(item.percent || 0) + '%';
      const snippet = document.createElement('p');
      snippet.className = 'bookmark-card-snippet';
      snippet.textContent = item.snippet;

      const actions = document.createElement('div');
      actions.className = 'bookmark-card-actions';
      const leftBtns = document.createElement('div');
      leftBtns.className = 'left-btns';

      const goBtn = document.createElement('button');
      goBtn.type = 'button';
      goBtn.className = 'mini-text-btn';
      goBtn.textContent = 'Go to';
      goBtn.addEventListener('click', () => {
        closeAllPanels();
        const target = els.readerContent.querySelector('[data-block-id="' + CSS.escape(item.blockId) + '"]');
        if (target) {
          scrollToElement(target, true);
          flashBlock(target);
        }
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'mini-text-btn';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', () => {
        const next = extras.filter((x) => x.id !== item.id);
        state.bookState = Storage.saveBookState(state.currentBook.id, { extraBookmarks: next });
        renderBookmarksDrawer();
      });

      leftBtns.append(goBtn, delBtn);
      actions.appendChild(leftBtns);
      card.append(title, snippet, actions);
      li.appendChild(card);
      els.extraBookmarksList.appendChild(li);
    }
  }

  // =========================================================================
  // PARAGRAPH SELECTION, HIGHLIGHTS & NOTES
  // =========================================================================

  function getNoteForBlock(blockId) {
    if (!blockId || !state.bookState || !state.bookState.notes) return null;
    return state.bookState.notes.find((n) => n.blockId === blockId) || null;
  }

  function getBlockOrderParts(blockId) {
    const m = /^ch(\d+)-b(\d+)$/.exec(blockId || '');
    return m ? [Number(m[1]), Number(m[2])] : [999999, 999999];
  }

  function getClosestBlockElement(node) {
    if (!node) return null;
    const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    return el ? el.closest('[data-block-id]') : null;
  }

  function readSelectionOffsetsInBlock() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
    const rawText = sel.toString().replace(/\s+/g, ' ').trim();
    if (rawText.length < 2) return null;

    const range = sel.getRangeAt(0);
    const startBlock = getClosestBlockElement(range.startContainer);
    const endBlock = getClosestBlockElement(range.endContainer);
    if (!startBlock || startBlock !== endBlock) return null;
    if (
      (range.startContainer.parentElement && range.startContainer.parentElement.closest('.mini-ayrac-inline-tag, .inline-note-card')) ||
      (range.endContainer.parentElement && range.endContainer.parentElement.closest('.mini-ayrac-inline-tag, .inline-note-card'))
    ) {
      return null;
    }

    const textNodes = getBlockTextNodes(startBlock);
    let offset = 0;
    let startOffset = -1;
    let endOffset = -1;

    for (const tn of textNodes) {
      const len = tn.nodeValue.length;
      if (tn === range.startContainer) startOffset = offset + range.startOffset;
      if (tn === range.endContainer) endOffset = offset + range.endOffset;
      offset += len;
    }

    if (startOffset < 0 || endOffset <= startOffset) return null;
    return {
      blockId: startBlock.dataset.blockId,
      startOffset,
      endOffset,
      text: rawText.slice(0, 280),
      blockEl: startBlock,
    };
  }

  function selectBlock(blockEl, opts) {
    if (!blockEl) return;
    const options = opts || {};
    clearBlockSelection(true);
    state.selectedBlockId = blockEl.dataset.blockId;
    state.pendingSelection = options.selection || null;
    state.activeHighlightId = options.highlightId || null;
    state.selectionScrollY = window.scrollY;
    if (!options.skipClass) {
      blockEl.classList.add('is-selected-block');
    }
    refreshSelectionBar();
    els.blockActionBar.hidden = false;
    updateJumpBookmarkPill();
  }

  function clearBlockSelection(keepSelectionRange) {
    state.selectedBlockId = null;
    state.pendingSelection = null;
    state.activeHighlightId = null;
    els.readerContent.querySelectorAll('.is-selected-block').forEach((el) => {
      el.classList.remove('is-selected-block');
    });
    if (els.blockActionBar) els.blockActionBar.hidden = true;
    if (!keepSelectionRange) {
      // Leave browser text selection intact unless explicitly requested
    }
    updateJumpBookmarkPill();
  }

  function refreshSelectionBar() {
    if (!state.selectedBlockId) return;
    const showHighlightBtn = !!(state.pendingSelection || state.activeHighlightId);
    els.btnBlockHighlight.hidden = !showHighlightBtn;
    els.sepBlockHighlight.hidden = !showHighlightBtn;
    if (showHighlightBtn) {
      els.btnBlockHighlightLabel.textContent = state.activeHighlightId ? 'Remove Highlight' : 'Highlight';
    }

    const existingNote = getNoteForBlock(state.selectedBlockId);
    els.btnBlockNoteLabel.textContent = existingNote ? 'Edit Note' : 'Add Note';

    const mini = state.bookState && state.bookState.miniBookmark;
    const isBookmarked = !!(mini && mini.blockId === state.selectedBlockId);
    els.btnBlockBookmarkLabel.textContent = isBookmarked ? 'Unpin' : 'Bookmark';
  }

  function savePendingHighlight() {
    if (!state.currentBook || !state.pendingSelection) return;
    const sel = state.pendingSelection;
    const highlights = state.bookState && state.bookState.highlights ? [...state.bookState.highlights] : [];

    // Avoid overlapping highlight on exact same range
    const overlaps = highlights.some(
      (h) => h.blockId === sel.blockId && !(sel.endOffset <= h.startOffset || sel.startOffset >= h.endOffset)
    );
    if (overlaps) {
      showToast('Selection already highlighted');
      const winSel = window.getSelection();
      if (winSel) winSel.removeAllRanges();
      clearBlockSelection();
      return;
    }

    const now = Date.now();
    highlights.push({
      id: 'hl-' + now,
      blockId: sel.blockId,
      chapterIndex: Number(sel.blockEl.dataset.chapterIndex || 0),
      chapterTitle: getChapterTitleForBlock(sel.blockEl),
      text: sel.text,
      startOffset: sel.startOffset,
      endOffset: sel.endOffset,
      percent: Number(getScrollPercent().toFixed(1)),
      createdAt: now,
    });

    state.bookState = Storage.saveBookState(state.currentBook.id, { highlights });
    const winSel = window.getSelection();
    if (winSel) winSel.removeAllRanges();
    applyHighlightsVisual();
    renderNotesDrawer();
    clearBlockSelection();
    showToast('Highlighted');
  }

  function removeHighlightById(hlId) {
    if (!state.currentBook || !hlId) return;
    const highlights = (state.bookState && state.bookState.highlights ? state.bookState.highlights : []).filter(
      (h) => h.id !== hlId
    );
    state.bookState = Storage.saveBookState(state.currentBook.id, { highlights });
    applyHighlightsVisual();
    renderNotesDrawer();
    clearBlockSelection();
    showToast('Highlight removed');
  }

  function unwrapAllHighlights() {
    const marks = els.readerContent.querySelectorAll('mark.user-highlight');
    const touchedParents = new Set();
    marks.forEach((mark) => {
      const parent = mark.parentNode;
      if (!parent) return;
      touchedParents.add(parent);
      while (mark.firstChild) {
        parent.insertBefore(mark.firstChild, mark);
      }
      parent.removeChild(mark);
    });
    touchedParents.forEach((p) => {
      try { p.normalize(); } catch (_) {}
    });
  }

  function wrapRangeInBlock(blockEl, startOff, endOff, hlId) {
    const textNodes = getBlockTextNodes(blockEl);
    let cursor = 0;
    const slices = [];

    for (const tn of textNodes) {
      const len = tn.nodeValue.length;
      const nodeStart = cursor;
      const nodeEnd = cursor + len;
      cursor = nodeEnd;

      if (endOff <= nodeStart || startOff >= nodeEnd) continue;
      slices.push({
        node: tn,
        localStart: Math.max(0, startOff - nodeStart),
        localEnd: Math.min(len, endOff - nodeStart),
      });
    }

    // Wrap in reverse node order just in case
    for (let i = slices.length - 1; i >= 0; i--) {
      const s = slices[i];
      if (s.localEnd <= s.localStart) continue;
      const range = document.createRange();
      range.setStart(s.node, s.localStart);
      range.setEnd(s.node, s.localEnd);
      const mark = document.createElement('mark');
      mark.className = 'user-highlight';
      mark.dataset.highlightId = hlId;
      try {
        range.surroundContents(mark);
      } catch (_) {
        const frag = range.extractContents();
        mark.appendChild(frag);
        range.insertNode(mark);
      }
    }
  }

  function applyHighlightsVisual() {
    unwrapAllHighlights();
    const highlights = (state.bookState && state.bookState.highlights) || [];
    if (!highlights.length) return;

    const byBlock = new Map();
    for (const h of highlights) {
      if (!byBlock.has(h.blockId)) byBlock.set(h.blockId, []);
      byBlock.get(h.blockId).push(h);
    }

    for (const [blockId, list] of byBlock.entries()) {
      const blockEl = els.readerContent.querySelector('[data-block-id="' + CSS.escape(blockId) + '"]');
      if (!blockEl) continue;
      // Sort descending by startOffset so wrapping later text never shifts earlier offsets
      const sorted = [...list].sort((a, b) => b.startOffset - a.startOffset);
      for (const h of sorted) {
        wrapRangeInBlock(blockEl, h.startOffset, h.endOffset, h.id);
      }
    }
  }

  function openNoteSheet(blockEl) {
    if (!state.currentBook || !blockEl) return;
    const blockId = blockEl.dataset.blockId;
    const existing = getNoteForBlock(blockId);
    const chTitle = getChapterTitleForBlock(blockEl) || getDisplayBookMeta(state.currentBook, state.bookState).title;
    const pct = Math.round(getScrollPercent());

    state.editingNoteBlockId = blockId;
    els.noteSheetTitle.textContent = existing ? 'Edit Note' : 'Add Note';
    els.noteMetaLabel.textContent = chTitle + ' · ' + (existing ? Math.round(existing.percent || 0) : pct) + '%';
    els.noteQuotePreview.textContent = extractSnippet(blockEl);
    els.noteTextarea.value = existing ? existing.text : '';
    els.btnNoteDelete.hidden = !existing;

    els.navDrawer.hidden = true;
    els.settingsSheet.hidden = true;
    els.panelBackdrop.hidden = false;
    els.noteSheet.hidden = false;
    setTimeout(() => els.noteTextarea.focus(), 60);
  }

  function saveCurrentNote() {
    if (!state.currentBook || !state.editingNoteBlockId) return;
    const text = els.noteTextarea.value.trim();
    if (!text) {
      showToast('Note cannot be empty');
      els.noteTextarea.focus();
      return;
    }

    const blockEl = els.readerContent.querySelector('[data-block-id="' + CSS.escape(state.editingNoteBlockId) + '"]');
    const notes = state.bookState && state.bookState.notes ? [...state.bookState.notes] : [];
    const idx = notes.findIndex((n) => n.blockId === state.editingNoteBlockId);
    const now = Date.now();

    if (idx >= 0) {
      notes[idx] = { ...notes[idx], text, updatedAt: now };
    } else {
      notes.push({
        id: 'note-' + now,
        blockId: state.editingNoteBlockId,
        chapterIndex: blockEl ? Number(blockEl.dataset.chapterIndex || 0) : 0,
        chapterTitle: blockEl ? getChapterTitleForBlock(blockEl) : '',
        quote: blockEl ? extractSnippet(blockEl) : '',
        text,
        percent: Number(getScrollPercent().toFixed(1)),
        createdAt: now,
        updatedAt: now,
      });
    }

    state.bookState = Storage.saveBookState(state.currentBook.id, { notes });
    applyNotesVisual();
    renderNotesDrawer();
    closeAllPanels();
    clearBlockSelection();
    showToast(idx >= 0 ? 'Note updated' : 'Note saved');
  }

  function deleteNoteByBlockId(blockId) {
    if (!state.currentBook || !blockId) return;
    const notes = (state.bookState && state.bookState.notes ? state.bookState.notes : []).filter(
      (n) => n.blockId !== blockId
    );
    state.bookState = Storage.saveBookState(state.currentBook.id, { notes });
    applyNotesVisual();
    renderNotesDrawer();
    refreshSelectionBar();
    showToast('Note deleted');
  }

  function applyNotesVisual() {
    els.readerContent.querySelectorAll('.inline-note-card').forEach((el) => el.remove());
    const notes = (state.bookState && state.bookState.notes) || [];
    for (const note of notes) {
      const target = els.readerContent.querySelector('[data-block-id="' + CSS.escape(note.blockId) + '"]');
      if (!target) continue;

      const card = document.createElement('div');
      card.className = 'inline-note-card';
      card.setAttribute('role', 'button');
      card.tabIndex = 0;

      const meta = document.createElement('div');
      meta.className = 'inline-note-meta';
      meta.textContent = 'Note · Tap to edit';

      const body = document.createElement('div');
      body.className = 'inline-note-text';
      body.textContent = note.text;

      card.append(meta, body);
      card.addEventListener('click', (e) => {
        e.stopPropagation();
        openNoteSheet(target);
      });
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          openNoteSheet(target);
        }
      });

      target.appendChild(card);
    }
  }

  function getSortedAnnotations() {
    const notes = (state.bookState && state.bookState.notes ? state.bookState.notes : []).map((n) => ({
      ...n,
      kind: 'note',
    }));
    const highlights = (state.bookState && state.bookState.highlights ? state.bookState.highlights : []).map((h) => ({
      ...h,
      kind: 'highlight',
    }));
    return [...notes, ...highlights].sort((a, b) => {
      const [ac, ab] = getBlockOrderParts(a.blockId);
      const [bc, bb] = getBlockOrderParts(b.blockId);
      if (ac !== bc) return ac - bc;
      if (ab !== bb) return ab - bb;
      return (a.startOffset || 0) - (b.startOffset || 0);
    });
  }

  function renderNotesDrawer() {
    const items = getSortedAnnotations();
    els.notesTabCount.textContent = items.length > 0 ? '(' + items.length + ')' : '';
    els.btnExportNotes.disabled = items.length === 0;
    els.notesList.innerHTML = '';

    if (!items.length) {
      const empty = document.createElement('p');
      empty.className = 'bookmark-empty';
      empty.textContent = 'No notes or highlights yet. Select text to highlight or tap any paragraph to add a note.';
      els.notesList.appendChild(empty);
      return;
    }

    for (const item of items) {
      const li = document.createElement('li');
      const card = document.createElement('div');
      card.className = 'bookmark-card';

      const title = document.createElement('div');
      title.className = 'note-meta-label';
      title.textContent = (item.chapterTitle || 'Chapter') + ' · ' + Math.round(item.percent || 0) + '%';

      const actions = document.createElement('div');
      actions.className = 'bookmark-card-actions';
      const leftBtns = document.createElement('div');
      leftBtns.className = 'left-btns';

      const goBtn = document.createElement('button');
      goBtn.type = 'button';
      goBtn.className = 'mini-text-btn';
      goBtn.textContent = 'Go to';
      goBtn.addEventListener('click', () => {
        closeAllPanels();
        const target = els.readerContent.querySelector('[data-block-id="' + CSS.escape(item.blockId) + '"]');
        if (target) {
          scrollToElement(target, true);
          flashBlock(target);
        }
      });

      if (item.kind === 'highlight') {
        const badge = document.createElement('span');
        badge.className = 'highlight-badge';
        badge.textContent = 'Highlight';

        const quote = document.createElement('blockquote');
        quote.className = 'note-list-quote';
        quote.textContent = item.text || '';

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'mini-text-btn';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', () => removeHighlightById(item.id));

        leftBtns.append(goBtn, delBtn);
        actions.appendChild(leftBtns);
        card.append(badge, title, quote, actions);
      } else {
        const quote = document.createElement('blockquote');
        quote.className = 'note-list-quote';
        quote.textContent = item.quote || '';

        const body = document.createElement('p');
        body.className = 'note-list-body';
        body.textContent = item.text;

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'mini-text-btn';
        editBtn.textContent = 'Edit';
        editBtn.addEventListener('click', () => {
          const target = els.readerContent.querySelector('[data-block-id="' + CSS.escape(item.blockId) + '"]');
          if (target) openNoteSheet(target);
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'mini-text-btn';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', () => deleteNoteByBlockId(item.blockId));

        leftBtns.append(goBtn, editBtn, delBtn);
        actions.appendChild(leftBtns);
        card.append(title, quote, body, actions);
      }

      li.appendChild(card);
      els.notesList.appendChild(li);
    }
  }

  function exportNotesMarkdown() {
    if (!state.currentBook) return;
    const items = getSortedAnnotations();
    if (!items.length) {
      showToast('No notes or highlights to export');
      return;
    }

    const display = getDisplayBookMeta(state.currentBook, state.bookState);
    const lines = [
      '# ' + display.title,
      '',
      '**Author:** ' + display.author,
      '**Annotations:** ' + items.length,
      '',
      '---',
      '',
    ];

    for (const item of items) {
      lines.push('## ' + (item.chapterTitle || 'Chapter') + ' (' + Math.round(item.percent || 0) + '%)');
      lines.push('');
      if (item.kind === 'highlight') {
        lines.push('> ' + item.text);
        lines.push('');
      } else {
        if (item.quote) {
          lines.push('> ' + item.quote);
          lines.push('');
        }
        lines.push(item.text);
        lines.push('');
      }
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const slug = (display.title || 'book')
      .toLowerCase()
      .replace(/[^a-z0-9ğüşöçıİĞÜŞÖÇ]+/gi, '-')
      .replace(/^-+|-+$/g, '') || 'book';
    const a = document.createElement('a');
    a.href = url;
    a.download = slug + '-notes.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Exported as Markdown');
  }

  // =========================================================================
  // TOC & SEARCH
  // =========================================================================

  function renderToc(book) {
    els.tocList.innerHTML = '';
    const items = (book.toc && book.toc.length)
      ? book.toc
      : book.chapters.map((ch) => ({
          label: ch.title,
          chapterIndex: ch.index,
          targetPath: ch.path,
          targetHash: '',
          depth: 0,
        }));

    for (const item of items) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toc-item-btn depth-' + Math.min(2, item.depth || 0);
      btn.textContent = item.label;
      btn.addEventListener('click', () => {
        closeAllPanels();
        navigateToInternalTarget(item.targetPath, item.targetHash, item.chapterIndex);
      });
      li.appendChild(btn);
      els.tocList.appendChild(li);
    }
  }

  function navigateToInternalTarget(targetPath, targetHash, fallbackChapterIndex) {
    if (!state.currentBook) return;
    if (targetPath && targetHash) {
      const scopedId =
        state.currentBook.anchorMap[targetPath + '#' + targetHash] ||
        state.currentBook.anchorMap[targetPath.toLowerCase() + '#' + targetHash];
      if (scopedId) {
        const anchorEl = document.getElementById(scopedId);
        if (anchorEl) {
          scrollToElement(anchorEl, true);
          return;
        }
      }
    }

    if (fallbackChapterIndex !== null && fallbackChapterIndex !== undefined) {
      const sec = els.readerContent.querySelector('.epub-chapter[data-chapter-index="' + fallbackChapterIndex + '"]');
      if (sec) {
        scrollToElement(sec, true);
        return;
      }
    }

    if (targetPath) {
      const ch = state.currentBook.chapters.find(
        (c) => c.path === targetPath || c.path.toLowerCase() === targetPath.toLowerCase()
      );
      if (ch) {
        const sec = els.readerContent.querySelector('.epub-chapter[data-chapter-index="' + ch.index + '"]');
        if (sec) scrollToElement(sec, true);
      }
    }
  }

  function runSearch(query) {
    const q = (query || '').trim();
    els.searchResults.innerHTML = '';
    if (q.length < 2) {
      els.searchStatus.textContent = q.length ? 'Type at least 2 characters.' : '';
      return;
    }

    const lowQ = q.toLocaleLowerCase();
    const matches = [];
    for (const block of state.blockList) {
      const rawText = getPureBlockText(block);
      const lowText = rawText.toLocaleLowerCase();
      const idx = lowText.indexOf(lowQ);
      if (idx !== -1) {
        matches.push({ block, rawText, idx });
        if (matches.length >= 60) break;
      }
    }

    els.searchStatus.textContent = matches.length
      ? matches.length + (matches.length === 60 ? '+ ' : ' ') + (matches.length === 1 ? 'result' : 'results')
      : 'No results found';

    for (const m of matches) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-result-btn';

      const chTitle = document.createElement('div');
      chTitle.className = 'search-result-ch';
      chTitle.textContent = getChapterTitleForBlock(m.block);

      const snippetDiv = document.createElement('div');
      snippetDiv.className = 'search-result-text';

      const start = Math.max(0, m.idx - 42);
      const end = Math.min(m.rawText.length, m.idx + q.length + 68);
      const before = (start > 0 ? '...' : '') + m.rawText.slice(start, m.idx);
      const hit = m.rawText.slice(m.idx, m.idx + q.length);
      const after = m.rawText.slice(m.idx + q.length, end) + (end < m.rawText.length ? '...' : '');

      snippetDiv.append(
        document.createTextNode(before),
        Object.assign(document.createElement('mark'), { textContent: hit }),
        document.createTextNode(after)
      );

      btn.append(chTitle, snippetDiv);
      btn.addEventListener('click', () => {
        closeAllPanels();
        scrollToElement(m.block, true);
        flashBlock(m.block);
      });

      li.appendChild(btn);
      els.searchResults.appendChild(li);
    }
  }

  // =========================================================================
  // PANELS & EVENTS
  // =========================================================================

  function openSettingsSheet() {
    closeAllPanels();
    els.panelBackdrop.hidden = false;
    els.settingsSheet.hidden = false;
  }

  function openDrawer(tabName) {
    closeAllPanels();
    els.panelBackdrop.hidden = false;
    els.navDrawer.hidden = false;
    switchDrawerTab(tabName || 'toc');
  }

  function switchDrawerTab(tabName) {
    document.querySelectorAll('.drawer-tab').forEach((t) => {
      t.classList.toggle('is-active', t.dataset.tab === tabName);
    });
    document.getElementById('tab-toc').hidden = tabName !== 'toc';
    document.getElementById('tab-bookmarks').hidden = tabName !== 'bookmarks';
    document.getElementById('tab-notes').hidden = tabName !== 'notes';
    document.getElementById('tab-search').hidden = tabName !== 'search';
    if (tabName === 'search') {
      setTimeout(() => els.bookSearchInput.focus(), 50);
    }
  }

  function closeAllPanels() {
    els.panelBackdrop.hidden = true;
    els.settingsSheet.hidden = true;
    els.navDrawer.hidden = true;
    if (els.noteSheet) els.noteSheet.hidden = true;
    if (els.editBookSheet) els.editBookSheet.hidden = true;
    if (els.confirmModal) els.confirmModal.hidden = true;
    state.editingNoteBlockId = null;
    state.editingMetaBook = null;
    state.pendingDeleteBook = null;
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    const isSecure = window.location.protocol === 'https:' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    if (!isSecure) return;
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  function bindEvents() {
    const triggerFilePicker = () => els.fileInput.click();
    els.libAddBtn.addEventListener('click', triggerFilePicker);
    els.uploadZone.addEventListener('click', triggerFilePicker);
    els.uploadZone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        triggerFilePicker();
      }
    });
    els.fileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files.length) {
        handleFiles(e.target.files);
        e.target.value = '';
      }
    });

    // Library filters, search, sample book & backup
    document.querySelectorAll('[data-lib-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.libraryFilter = btn.dataset.libFilter;
        document.querySelectorAll('[data-lib-filter]').forEach((b) => {
          b.classList.toggle('is-active', b.dataset.libFilter === state.libraryFilter);
        });
        renderLibrary();
      });
    });
    els.librarySearch.addEventListener('input', (e) => {
      state.libraryQuery = e.target.value;
      renderLibrary();
    });
    els.btnSampleBook.addEventListener('click', loadSampleBook);
    els.btnBackupExport.addEventListener('click', exportBackupJson);
    els.btnBackupImport.addEventListener('click', () => els.backupFileInput.click());
    els.backupFileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        importBackupFile(e.target.files[0]);
        e.target.value = '';
      }
    });

    // Global drag & drop
    let dragCounter = 0;
    document.addEventListener('dragenter', (e) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) {
        dragCounter++;
        els.dropOverlay.hidden = false;
      }
    });
    document.addEventListener('dragleave', () => {
      dragCounter = Math.max(0, dragCounter - 1);
      if (dragCounter === 0) els.dropOverlay.hidden = true;
    });
    document.addEventListener('dragover', (e) => e.preventDefault());
    document.addEventListener('drop', (e) => {
      e.preventDefault();
      dragCounter = 0;
      els.dropOverlay.hidden = true;
      if (e.dataTransfer && e.dataTransfer.files.length) {
        handleFiles(e.dataTransfer.files);
      }
    });

    els.libThemeToggle.addEventListener('click', toggleQuickDarkMode);
    els.btnThemeQuick.addEventListener('click', toggleQuickDarkMode);
    els.btnBack.addEventListener('click', closeCurrentBook);
    els.btnEndBack.addEventListener('click', closeCurrentBook);
    els.btnMiniBookmark.addEventListener('click', toggleMiniBookmarkFromHeader);
    els.jumpBookmarkPill.addEventListener('click', jumpToMiniBookmark);

    // Sync banner
    els.btnSyncJump.addEventListener('click', () => {
      const target = state.remoteJumpTarget;
      hideSyncBanner();
      if (!target) return;
      if (target.blockId) {
        const el = els.readerContent.querySelector('[data-block-id="' + CSS.escape(target.blockId) + '"]');
        if (el) {
          scrollToElement(el, true);
          flashBlock(el);
          return;
        }
      }
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      window.scrollTo({ top: (target.percent / 100) * maxScroll, behavior: 'smooth' });
    });
    els.btnSyncDismiss.addEventListener('click', hideSyncBanner);

    // Settings, Edit Book, Confirm Delete
    els.btnSettings.addEventListener('click', openSettingsSheet);
    els.btnCloseSettings.addEventListener('click', closeAllPanels);
    els.panelBackdrop.addEventListener('click', closeAllPanels);

    els.btnCloseEditBook.addEventListener('click', closeAllPanels);
    els.btnEditBookCancel.addEventListener('click', closeAllPanels);
    els.btnEditBookSave.addEventListener('click', saveEditBookMetadata);
    els.btnEditBookReset.addEventListener('click', resetEditBookMetadata);

    els.btnConfirmCancel.addEventListener('click', closeAllPanels);
    els.btnConfirmRemove.addEventListener('click', async () => {
      const pending = state.pendingDeleteBook;
      closeAllPanels();
      if (!pending) return;
      try {
        await Storage.deleteLibraryBook(pending.id);
        await renderLibrary();
        showToast('Removed from library');
      } catch (err) {
        showToast('Could not remove book');
      }
    });

    document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.settings.theme = btn.dataset.themeChoice;
        applySettings(false);
      });
    });

    document.querySelectorAll('[data-font-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.settings.font = btn.dataset.fontChoice;
        applySettings(true);
      });
    });

    document.querySelectorAll('[data-lh-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.settings.lineHeight = Number(btn.dataset.lhChoice);
        applySettings(true);
      });
    });

    document.querySelectorAll('[data-width-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.settings.maxWidth = Number(btn.dataset.widthChoice);
        applySettings(true);
      });
    });

    const changeFontSize = (nextSize) => {
      state.settings.fontSize = Math.min(28, Math.max(14, nextSize));
      applySettings(true);
    };
    els.fontSizeRange.addEventListener('input', (e) => changeFontSize(Number(e.target.value)));
    els.btnFontDec.addEventListener('click', () => changeFontSize(state.settings.fontSize - 1));
    els.btnFontInc.addEventListener('click', () => changeFontSize(state.settings.fontSize + 1));

    els.btnDrawer.addEventListener('click', () => openDrawer('toc'));
    els.btnCloseDrawer.addEventListener('click', closeAllPanels);
    document.querySelectorAll('.drawer-tab').forEach((tab) => {
      tab.addEventListener('click', () => switchDrawerTab(tab.dataset.tab));
    });
    els.btnDrawerSetMini.addEventListener('click', () => {
      const topBlock = getCurrentTopBlock();
      if (topBlock) setMiniBookmarkOnBlock(topBlock);
    });
    els.btnAddExtraBookmark.addEventListener('click', addExtraBookmark);
    els.btnExportNotes.addEventListener('click', exportNotesMarkdown);

    // Quick Action Bar
    els.btnBlockHighlight.addEventListener('click', () => {
      if (state.activeHighlightId) {
        removeHighlightById(state.activeHighlightId);
      } else if (state.pendingSelection) {
        savePendingHighlight();
      }
    });
    els.btnBlockNote.addEventListener('click', () => {
      if (!state.selectedBlockId) return;
      const block = els.readerContent.querySelector('[data-block-id="' + CSS.escape(state.selectedBlockId) + '"]');
      if (block) openNoteSheet(block);
    });
    els.btnBlockBookmark.addEventListener('click', () => {
      if (!state.selectedBlockId) return;
      const block = els.readerContent.querySelector('[data-block-id="' + CSS.escape(state.selectedBlockId) + '"]');
      if (!block) return;
      const mini = state.bookState && state.bookState.miniBookmark;
      if (mini && mini.blockId === state.selectedBlockId) {
        clearMiniBookmark();
      } else {
        setMiniBookmarkOnBlock(block);
      }
      clearBlockSelection();
    });
    els.btnBlockFocus.addEventListener('click', () => {
      els.readerView.classList.toggle('chrome-hidden');
      clearBlockSelection();
    });
    els.btnBlockClose.addEventListener('click', clearBlockSelection);

    els.btnCloseNote.addEventListener('click', closeAllPanels);
    els.btnNoteCancel.addEventListener('click', closeAllPanels);
    els.btnNoteSave.addEventListener('click', saveCurrentNote);
    els.btnNoteDelete.addEventListener('click', () => {
      if (!state.editingNoteBlockId) return;
      const idToDelete = state.editingNoteBlockId;
      closeAllPanels();
      deleteNoteByBlockId(idToDelete);
      clearBlockSelection();
    });
    els.noteTextarea.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        saveCurrentNote();
      }
    });

    let searchDebounce = null;
    els.bookSearchInput.addEventListener('input', () => {
      clearTimeout(searchDebounce);
      searchDebounce = setTimeout(() => runSearch(els.bookSearchInput.value), 160);
    });

    // Selection detection for Highlight button
    let selDebounce = null;
    const handlePossibleTextSelection = () => {
      if (!state.currentBook || els.readerView.hidden) return;
      clearTimeout(selDebounce);
      selDebounce = setTimeout(() => {
        const selInfo = readSelectionOffsetsInBlock();
        if (selInfo) {
          selectBlock(selInfo.blockEl, { selection: selInfo, skipClass: true });
        }
      }, 120);
    };
    document.addEventListener('selectionchange', handlePossibleTextSelection);

    els.readerContent.addEventListener('click', (e) => {
      const link = e.target.closest('a[data-epub-path]');
      if (link) {
        e.preventDefault();
        navigateToInternalTarget(link.dataset.epubPath, link.dataset.epubHash || '', null);
        return;
      }

      const hlMark = e.target.closest('mark.user-highlight');
      if (hlMark) {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed) {
          const parentBlock = hlMark.closest('[data-block-id]');
          if (parentBlock) {
            selectBlock(parentBlock, { highlightId: hlMark.dataset.highlightId, skipClass: true });
          }
          return;
        }
      }

      if (e.target.closest('a, button, .mini-ayrac-inline-tag, .inline-note-card')) return;
      const sel = window.getSelection();
      if (sel && sel.toString().trim().length > 0) return;

      const block = e.target.closest('[data-block-id]');
      if (block) {
        if (state.selectedBlockId === block.dataset.blockId && !state.pendingSelection && !state.activeHighlightId) {
          clearBlockSelection();
          els.readerView.classList.toggle('chrome-hidden');
        } else {
          selectBlock(block);
        }
        return;
      }

      clearBlockSelection();
      els.readerView.classList.toggle('chrome-hidden');
    });

    els.readerContent.addEventListener('dblclick', (e) => {
      if (e.target.closest('a, button, .mini-ayrac-inline-tag, .inline-note-card, mark.user-highlight')) return;
      const block = e.target.closest('[data-block-id]');
      if (block) {
        const sel = window.getSelection();
        if (sel) sel.removeAllRanges();
        clearBlockSelection();
        setMiniBookmarkOnBlock(block);
      }
    });

    window.addEventListener('scroll', () => {
      if (!state.currentBook || els.readerView.hidden) return;
      const y = window.scrollY;
      if (state.selectedBlockId && Math.abs(y - state.selectionScrollY) > 40) {
        clearBlockSelection();
      }
      if (!state.isRestoringScroll) {
        if (y > state.lastScrollY + 48 && y > 120) {
          els.readerView.classList.add('chrome-hidden');
        } else if (y < state.lastScrollY - 32 || y < 60) {
          els.readerView.classList.remove('chrome-hidden');
        }
      }
      state.lastScrollY = y;

      if (!state.scrollRaf) {
        state.scrollRaf = requestAnimationFrame(() => {
          state.scrollRaf = null;
          updateScrollMetrics();
        });
      }
    }, { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkCrossDeviceUpdates();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeAllPanels();
        clearBlockSelection();
        return;
      }
      if (!state.currentBook || els.readerView.hidden) return;
      if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;

      const key = e.key.toLowerCase();
      if (key === 'd') toggleQuickDarkMode();
      else if (key === 'b') toggleMiniBookmarkFromHeader();
      else if (key === 'g') jumpToMiniBookmark();
      else if (key === 't') openDrawer('toc');
      else if (key === 'n') {
        const target = state.selectedBlockId
          ? els.readerContent.querySelector('[data-block-id="' + CSS.escape(state.selectedBlockId) + '"]')
          : getCurrentTopBlock();
        if (target) openNoteSheet(target);
      }
      else if (e.key === '+' || e.key === '=') changeFontSize(state.settings.fontSize + 1);
      else if (e.key === '-') changeFontSize(state.settings.fontSize - 1);
    });
  }

  async function init() {
    applySettings(false);
    bindEvents();
    registerServiceWorker();
    await Storage.initStorageMode();
    updateModeBadge();
    await renderLibrary();
  }

  init();
})(window);
