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
    editingNoteBlockId: null,
    selectionScrollY: 0,
  };

  const els = {
    fileInput: document.getElementById('file-input'),
    dropOverlay: document.getElementById('drop-overlay'),
    libraryView: document.getElementById('library-view'),
    readerView: document.getElementById('reader-view'),
    storageModeBadge: document.getElementById('storage-mode-badge'),
    uploadZoneDesc: document.getElementById('upload-zone-desc'),
    libThemeToggle: document.getElementById('lib-theme-toggle'),
    libAddBtn: document.getElementById('lib-add-btn'),
    uploadZone: document.getElementById('upload-zone'),
    bookCount: document.getElementById('book-count'),
    bookGrid: document.getElementById('book-grid'),
    emptyLibrary: document.getElementById('empty-library'),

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
    blockActionBar: document.getElementById('block-action-bar'),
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
      ? 'Books are stored on your server — reading progress, bookmarks, and notes sync across devices.'
      : 'Books stay in your browser — reading progress, bookmarks, and notes are saved locally.';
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
  // LIBRARY
  // =========================================================================

  async function renderLibrary() {
    let books = [];
    try {
      books = await Storage.listLibraryBooks();
    } catch (err) {
      console.error(err);
      showToast('Failed to load library');
    }

    els.bookCount.textContent = books.length + (books.length === 1 ? ' book' : ' books');
    els.bookGrid.innerHTML = '';

    if (!books.length) {
      els.emptyLibrary.hidden = false;
      return;
    }
    els.emptyLibrary.hidden = true;

    for (const book of books) {
      const bState = Storage.getBookState(book.id);
      const pct = Math.round(bState.lastPercent || 0);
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
        img.alt = book.title;
        img.loading = 'lazy';
        coverWrap.appendChild(img);
      } else {
        const fb = document.createElement('span');
        fb.className = 'book-cover-fallback';
        fb.textContent = book.title;
        coverWrap.appendChild(fb);
      }

      const info = document.createElement('div');
      info.className = 'book-info';

      const topInfo = document.createElement('div');
      const titleEl = document.createElement('div');
      titleEl.className = 'book-card-title';
      titleEl.textContent = book.title;
      const authorEl = document.createElement('div');
      authorEl.className = 'book-card-author';
      authorEl.textContent = book.author || 'Unknown Author';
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
      pctLabel.textContent = pct > 0 ? pct + '% read' : 'New';
      stats.appendChild(pctLabel);

      const notesCount = (bState.notes || []).length;
      if (hasMini || notesCount > 0) {
        const rightBadges = document.createElement('span');
        rightBadges.className = 'book-card-badges';
        if (notesCount > 0) {
          const noteBadge = document.createElement('span');
          noteBadge.textContent = notesCount + (notesCount === 1 ? ' note' : ' notes');
          rightBadges.appendChild(noteBadge);
        }
        if (hasMini) {
          const bmBadge = document.createElement('span');
          bmBadge.className = 'mini-badge-inline';
          bmBadge.textContent = (notesCount > 0 ? ' · ' : '') + Math.round(bState.miniBookmark.percent || 0) + '% pin';
          rightBadges.appendChild(bmBadge);
        }
        stats.appendChild(rightBadges);
      }

      meta.append(bar, stats);
      info.append(topInfo, meta);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'book-delete-btn';
      delBtn.title = 'Remove from library';
      delBtn.setAttribute('aria-label', 'Remove ' + book.title);
      delBtn.textContent = '×';
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        try {
          await Storage.deleteLibraryBook(book.id);
          await renderLibrary();
          showToast('Removed from library');
        } catch (err) {
          showToast('Could not remove book');
        }
      });

      card.append(coverWrap, info, delBtn);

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
          const uploaded = await Storage.uploadLibraryBook(file, buffer);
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
  // READER & CONTINUOUS SCROLL
  // =========================================================================

  function closeCurrentBook() {
    clearBlockSelection();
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

  function openParsedBook(book) {
    if (state.currentBook) {
      state.currentBook.dispose();
    }
    clearBlockSelection();
    closeAllPanels();
    state.currentBook = book;
    state.bookState = Storage.getBookState(book.id);

    els.libraryView.hidden = true;
    els.readerView.hidden = false;
    els.readerView.classList.remove('chrome-hidden');
    els.readerTitle.textContent = book.title;
    els.readerSubtitle.textContent = book.author;

    renderChapters(book);
    renderToc(book);
    applyMiniBookmarkVisual();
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
    const chTitle = ch ? ch.title : state.currentBook.title;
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
  // MINI BOOKMARK & EXTRA BOOKMARKS
  // =========================================================================

  function getPureBlockText(blockEl) {
    if (!blockEl) return '';
    const clone = blockEl.cloneNode(true);
    clone.querySelectorAll('.mini-ayrac-inline-tag, .inline-note-card').forEach((n) => n.remove());
    return (clone.textContent || '').replace(/\s+/g, ' ').trim();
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
  // PARAGRAPH SELECTION & NOTES
  // =========================================================================

  function getNoteForBlock(blockId) {
    if (!blockId || !state.bookState || !state.bookState.notes) return null;
    return state.bookState.notes.find((n) => n.blockId === blockId) || null;
  }

  function getBlockOrderParts(blockId) {
    const m = /^ch(\d+)-b(\d+)$/.exec(blockId || '');
    return m ? [Number(m[1]), Number(m[2])] : [999999, 999999];
  }

  function selectBlock(blockEl) {
    if (!blockEl) return;
    clearBlockSelection();
    state.selectedBlockId = blockEl.dataset.blockId;
    state.selectionScrollY = window.scrollY;
    blockEl.classList.add('is-selected-block');
    refreshSelectionBar();
    els.blockActionBar.hidden = false;
    updateJumpBookmarkPill();
  }

  function clearBlockSelection() {
    state.selectedBlockId = null;
    els.readerContent.querySelectorAll('.is-selected-block').forEach((el) => {
      el.classList.remove('is-selected-block');
    });
    if (els.blockActionBar) els.blockActionBar.hidden = true;
    updateJumpBookmarkPill();
  }

  function refreshSelectionBar() {
    if (!state.selectedBlockId) return;
    const existingNote = getNoteForBlock(state.selectedBlockId);
    els.btnBlockNoteLabel.textContent = existingNote ? 'Edit Note' : 'Add Note';

    const mini = state.bookState && state.bookState.miniBookmark;
    const isBookmarked = !!(mini && mini.blockId === state.selectedBlockId);
    els.btnBlockBookmarkLabel.textContent = isBookmarked ? 'Unpin' : 'Bookmark';
  }

  function openNoteSheet(blockEl) {
    if (!state.currentBook || !blockEl) return;
    const blockId = blockEl.dataset.blockId;
    const existing = getNoteForBlock(blockId);
    const chTitle = getChapterTitleForBlock(blockEl) || state.currentBook.title;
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

  function getSortedNotes() {
    const notes = (state.bookState && state.bookState.notes) ? [...state.bookState.notes] : [];
    return notes.sort((a, b) => {
      const [ac, ab] = getBlockOrderParts(a.blockId);
      const [bc, bb] = getBlockOrderParts(b.blockId);
      return ac !== bc ? ac - bc : ab - bb;
    });
  }

  function renderNotesDrawer() {
    const notes = getSortedNotes();
    els.notesTabCount.textContent = notes.length > 0 ? '(' + notes.length + ')' : '';
    els.btnExportNotes.disabled = notes.length === 0;
    els.notesList.innerHTML = '';

    if (!notes.length) {
      const empty = document.createElement('p');
      empty.className = 'bookmark-empty';
      empty.textContent = 'No notes yet. Tap any paragraph while reading and select "Add Note".';
      els.notesList.appendChild(empty);
      return;
    }

    for (const item of notes) {
      const li = document.createElement('li');
      const card = document.createElement('div');
      card.className = 'bookmark-card';

      const title = document.createElement('div');
      title.className = 'note-meta-label';
      title.textContent = (item.chapterTitle || 'Chapter') + ' · ' + Math.round(item.percent || 0) + '%';

      const quote = document.createElement('blockquote');
      quote.className = 'note-list-quote';
      quote.textContent = item.quote || '';

      const body = document.createElement('p');
      body.className = 'note-list-body';
      body.textContent = item.text;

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
      li.appendChild(card);
      els.notesList.appendChild(li);
    }
  }

  function exportNotesMarkdown() {
    if (!state.currentBook) return;
    const notes = getSortedNotes();
    if (!notes.length) {
      showToast('No notes to export');
      return;
    }

    const lines = [
      '# ' + state.currentBook.title,
      '',
      '**Author:** ' + (state.currentBook.author || 'Unknown Author'),
      '**Notes:** ' + notes.length,
      '',
      '---',
      '',
    ];

    for (const n of notes) {
      lines.push('## ' + (n.chapterTitle || 'Chapter') + ' (' + Math.round(n.percent || 0) + '%)');
      lines.push('');
      if (n.quote) {
        lines.push('> ' + n.quote);
        lines.push('');
      }
      lines.push(n.text);
      lines.push('');
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const slug = (state.currentBook.title || 'book')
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
    showToast('Notes exported as Markdown');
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
    els.navDrawer.hidden = true;
    els.noteSheet.hidden = true;
    els.panelBackdrop.hidden = false;
    els.settingsSheet.hidden = false;
  }

  function openDrawer(tabName) {
    els.settingsSheet.hidden = true;
    els.noteSheet.hidden = true;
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
    state.editingNoteBlockId = null;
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

    els.btnSettings.addEventListener('click', openSettingsSheet);
    els.btnCloseSettings.addEventListener('click', closeAllPanels);
    els.panelBackdrop.addEventListener('click', closeAllPanels);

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

    els.readerContent.addEventListener('click', (e) => {
      const link = e.target.closest('a[data-epub-path]');
      if (link) {
        e.preventDefault();
        navigateToInternalTarget(link.dataset.epubPath, link.dataset.epubHash || '', null);
        return;
      }
      if (e.target.closest('a, button, .mini-ayrac-inline-tag, .inline-note-card')) return;
      const sel = window.getSelection();
      if (sel && sel.toString().length > 0) return;

      const block = e.target.closest('[data-block-id]');
      if (block) {
        if (state.selectedBlockId === block.dataset.blockId) {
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
      if (e.target.closest('a, button, .mini-ayrac-inline-tag, .inline-note-card')) return;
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
    await Storage.initStorageMode();
    updateModeBadge();
    await renderLibrary();
  }

  init();
})(window);
