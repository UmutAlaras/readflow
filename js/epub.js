(function (global) {
  'use strict';

  const root = (global.EpubReader = global.EpubReader || {});

  function parseXml(xmlText, mimeType) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, mimeType || 'application/xml');
    return doc;
  }

  function hasParserError(doc) {
    if (!doc) return true;
    return doc.getElementsByTagName('parsererror').length > 0;
  }

  function firstByLocalName(parent, localName) {
    if (!parent) return null;
    const all = parent.getElementsByTagName('*');
    const target = localName.toLowerCase();
    for (let i = 0; i < all.length; i++) {
      const name = (all[i].localName || all[i].nodeName || '').split(':').pop().toLowerCase();
      if (name === target) return all[i];
    }
    return null;
  }

  function allByLocalName(parent, localName) {
    if (!parent) return [];
    const all = parent.getElementsByTagName('*');
    const target = localName.toLowerCase();
    const res = [];
    for (let i = 0; i < all.length; i++) {
      const name = (all[i].localName || all[i].nodeName || '').split(':').pop().toLowerCase();
      if (name === target) res.push(all[i]);
    }
    return res;
  }

  function bytesToDataUrl(bytes, mimeType) {
    const chunkSize = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const chunk = bytes.subarray(i, i + chunkSize);
      binary += String.fromCharCode.apply(null, chunk);
    }
    return 'data:' + (mimeType || 'image/jpeg') + ';base64,' + btoa(binary);
  }

  function hashString(str) {
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }

  function guessImageMime(path) {
    const low = (path || '').toLowerCase();
    if (low.endsWith('.png')) return 'image/png';
    if (low.endsWith('.webp')) return 'image/webp';
    if (low.endsWith('.gif')) return 'image/gif';
    if (low.endsWith('.svg')) return 'image/svg+xml';
    return 'image/jpeg';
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

  function countWords(text) {
    const trimmed = (text || '').trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).length;
  }

  function sanitizeInlineStyle(styleText) {
    if (!styleText) return '';
    const blockedProps = new Set([
      'color',
      'background',
      'background-color',
      'background-image',
      'font-family',
      'font-size',
      'line-height',
      'width',
      'min-width',
      'max-width',
      'height',
      'min-height',
      'position',
      'left',
      'right',
      'top',
      'bottom',
      'margin-left',
      'margin-right',
      'padding-left',
      'padding-right',
      'letter-spacing',
      'word-spacing',
    ]);
    const kept = [];
    for (const decl of styleText.split(';')) {
      const idx = decl.indexOf(':');
      if (idx === -1) continue;
      const prop = decl.slice(0, idx).trim().toLowerCase();
      const val = decl.slice(idx + 1).trim();
      if (!prop || !val || blockedProps.has(prop)) continue;
      if (val.toLowerCase().includes('expression(') || val.toLowerCase().includes('url(')) continue;
      kept.push(prop + ': ' + val);
    }
    return kept.join('; ');
  }

  function isSafeHref(href) {
    if (!href) return false;
    const trimmed = href.trim().toLowerCase();
    if (trimmed.startsWith('javascript:') || trimmed.startsWith('vbscript:') || trimmed.startsWith('data:text/html')) {
      return false;
    }
    return true;
  }

  async function parseNavToc(zip, navPath) {
    const text = await zip.getEntryText(navPath);
    if (!text) return [];
    let doc = parseXml(text, 'application/xhtml+xml');
    if (hasParserError(doc)) {
      doc = parseXml(text, 'text/html');
    }
    const navs = allByLocalName(doc, 'nav');
    if (!navs.length) return [];

    let tocNav = navs.find((n) => {
      const typeAttr = (n.getAttribute('epub:type') || n.getAttribute('type') || n.getAttribute('role') || '').toLowerCase();
      return typeAttr.includes('toc') || typeAttr === 'doc-toc';
    }) || navs[0];

    const listEl = firstByLocalName(tocNav, 'ol') || firstByLocalName(tocNav, 'ul');
    if (!listEl) return [];

    const items = [];
    function walkList(ol, depth) {
      for (let i = 0; i < ol.children.length; i++) {
        const li = ol.children[i];
        if ((li.localName || li.nodeName || '').toLowerCase() !== 'li') continue;
        let link = null;
        let subList = null;
        for (let j = 0; j < li.children.length; j++) {
          const child = li.children[j];
          const tag = (child.localName || child.nodeName || '').toLowerCase();
          if (tag === 'a' || tag === 'span') {
            if (!link && tag === 'a') link = child;
          } else if (tag === 'ol' || tag === 'ul') {
            subList = child;
          }
        }
        if (link) {
          const label = (link.textContent || '').replace(/\s+/g, ' ').trim();
          const rawHref = link.getAttribute('href') || '';
          if (label && rawHref) {
            const hashIdx = rawHref.indexOf('#');
            const relPart = hashIdx >= 0 ? rawHref.slice(0, hashIdx) : rawHref;
            const hashPart = hashIdx >= 0 ? rawHref.slice(hashIdx + 1) : '';
            const targetPath = relPart ? root.Zip.resolveRelativePath(navPath, relPart) : navPath;
            items.push({
              label,
              targetPath,
              targetHash: hashPart,
              depth,
            });
          }
        }
        if (subList) walkList(subList, depth + 1);
      }
    }

    walkList(listEl, 0);
    return items;
  }

  async function parseNcxToc(zip, ncxPath) {
    const text = await zip.getEntryText(ncxPath);
    if (!text) return [];
    const doc = parseXml(text, 'application/xml');
    const navMap = firstByLocalName(doc, 'navMap');
    if (!navMap) return [];

    const items = [];
    function walkPoint(parent, depth) {
      for (let i = 0; i < parent.children.length; i++) {
        const child = parent.children[i];
        const tag = (child.localName || child.nodeName || '').split(':').pop().toLowerCase();
        if (tag !== 'navpoint') continue;

        const navLabel = firstByLocalName(child, 'navLabel');
        const labelEl = navLabel ? firstByLocalName(navLabel, 'text') : null;
        const contentEl = firstByLocalName(child, 'content');
        const label = labelEl ? (labelEl.textContent || '').replace(/\s+/g, ' ').trim() : '';
        const rawSrc = contentEl ? (contentEl.getAttribute('src') || '') : '';

        if (label && rawSrc) {
          const hashIdx = rawSrc.indexOf('#');
          const relPart = hashIdx >= 0 ? rawSrc.slice(0, hashIdx) : rawSrc;
          const hashPart = hashIdx >= 0 ? rawSrc.slice(hashIdx + 1) : '';
          const targetPath = root.Zip.resolveRelativePath(ncxPath, relPart);
          items.push({
            label,
            targetPath,
            targetHash: hashPart,
            depth,
          });
        }

        walkPoint(child, depth + 1);
      }
    }

    walkPoint(navMap, 0);
    return items;
  }

  async function parseEpub(arrayBuffer, fallbackFileName, overrideId) {
    const zip = new root.Zip.ZipArchive(arrayBuffer);
    const blobUrls = [];

    const dispose = () => {
      for (const u of blobUrls) {
        try {
          URL.revokeObjectURL(u);
        } catch (_) {}
      }
      blobUrls.length = 0;
    };

    try {
      // 1. Locate OPF
      let opfPath = '';
      const containerXml = await zip.getEntryText('META-INF/container.xml');
      if (containerXml) {
        const containerDoc = parseXml(containerXml, 'application/xml');
        const rootfile = firstByLocalName(containerDoc, 'rootfile');
        if (rootfile) {
          opfPath = root.Zip.normalizePath(rootfile.getAttribute('full-path') || '');
        }
      }
      if (!opfPath || !zip.findEntry(opfPath)) {
        opfPath = zip.listPaths().find((p) => p.toLowerCase().endsWith('.opf')) || '';
      }
      if (!opfPath) {
        throw new Error('OPF package document not found inside EPUB.');
      }

      const opfText = await zip.getEntryText(opfPath);
      if (!opfText) {
        throw new Error('Unable to read OPF file: ' + opfPath);
      }
      const opfDoc = parseXml(opfText, 'application/xml');

      // 2. Metadata
      const titleEl = firstByLocalName(opfDoc, 'title');
      const creatorEl = firstByLocalName(opfDoc, 'creator');
      const languageEl = firstByLocalName(opfDoc, 'language');

      const rawTitle = titleEl && titleEl.textContent ? titleEl.textContent.trim() : '';
      const title = (!isMessyScrapedTitle(rawTitle) ? rawTitle : '') || cleanTitleFromFilename(fallbackFileName);
      const author = (creatorEl && creatorEl.textContent ? creatorEl.textContent.trim() : '') || 'Unknown Author';
      const language = (languageEl && languageEl.textContent ? languageEl.textContent.trim() : '') || 'en';

      // 3. Manifest
      const manifestById = new Map();
      const manifestItems = allByLocalName(opfDoc, 'item');
      for (const item of manifestItems) {
        const id = item.getAttribute('id') || '';
        const href = item.getAttribute('href') || '';
        const mediaType = (item.getAttribute('media-type') || '').toLowerCase();
        const properties = (item.getAttribute('properties') || '').toLowerCase();
        if (!id || !href) continue;
        manifestById.set(id, {
          id,
          href,
          path: root.Zip.resolveRelativePath(opfPath, href),
          mediaType,
          properties,
        });
      }

      // 4. Cover image extraction
      let coverDataUrl = null;
      let coverItem = null;
      for (const item of manifestById.values()) {
        if (item.properties.split(/\s+/).includes('cover-image')) {
          coverItem = item;
          break;
        }
      }
      if (!coverItem) {
        const metas = allByLocalName(opfDoc, 'meta');
        const coverMeta = metas.find((m) => (m.getAttribute('name') || '').toLowerCase() === 'cover');
        if (coverMeta) {
          const coverId = coverMeta.getAttribute('content') || '';
          const candidate = manifestById.get(coverId);
          if (candidate && candidate.mediaType.startsWith('image/')) {
            coverItem = candidate;
          }
        }
      }
      if (!coverItem) {
        for (const item of manifestById.values()) {
          if (item.mediaType.startsWith('image/') && /cover|kapak/i.test(item.id + ' ' + item.href)) {
            coverItem = item;
            break;
          }
        }
      }
      if (coverItem) {
        try {
          const coverBytes = await zip.getEntryBytes(coverItem.path);
          if (coverBytes && coverBytes.length > 0 && coverBytes.length < 4 * 1024 * 1024) {
            coverDataUrl = bytesToDataUrl(coverBytes, coverItem.mediaType || guessImageMime(coverItem.path));
          }
        } catch (_) {}
      }

      // 5. Spine
      const spineEl = firstByLocalName(opfDoc, 'spine');
      const itemrefs = spineEl ? allByLocalName(spineEl, 'itemref') : [];
      const spineItems = [];
      for (const ref of itemrefs) {
        const idref = ref.getAttribute('idref');
        if (!idref) continue;
        const m = manifestById.get(idref);
        if (m) spineItems.push(m);
      }
      if (!spineItems.length) {
        throw new Error('No readable chapters found inside EPUB.');
      }

      // 6. TOC
      let toc = [];
      const navItem = Array.from(manifestById.values()).find((m) => m.properties.split(/\s+/).includes('nav'));
      if (navItem) {
        try {
          toc = await parseNavToc(zip, navItem.path);
        } catch (_) {}
      }
      if (!toc.length) {
        const spineTocId = spineEl ? spineEl.getAttribute('toc') : '';
        const ncxItem = (spineTocId && manifestById.get(spineTocId)) ||
          Array.from(manifestById.values()).find((m) => m.mediaType.includes('ncx'));
        if (ncxItem) {
          try {
            toc = await parseNcxToc(zip, ncxItem.path);
          } catch (_) {}
        }
      }

      // 7. Image blob cache for chapter inline images
      const imageUrlCache = new Map();
      async function getImageBlobUrl(imgPath) {
        if (!imgPath) return null;
        const norm = root.Zip.normalizePath(imgPath);
        if (imageUrlCache.has(norm)) return imageUrlCache.get(norm);
        const bytes = await zip.getEntryBytes(norm);
        if (!bytes) return null;
        const mime = guessImageMime(norm);
        const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
        blobUrls.push(url);
        imageUrlCache.set(norm, url);
        return url;
      }

      // Map TOC path -> first label for chapter title lookup
      const tocLabelByPath = new Map();
      for (const t of toc) {
        if (t.targetPath && !tocLabelByPath.has(t.targetPath)) {
          tocLabelByPath.set(t.targetPath, t.label);
        }
      }

      // 8. Parse and sanitize each chapter
      const chapters = [];
      const anchorMap = {}; // "path#id" -> "chX-id", and "path" -> chapterIndex
      const pathToChapterIndex = new Map();
      let totalWords = 0;

      for (let ci = 0; ci < spineItems.length; ci++) {
        const sp = spineItems[ci];
        pathToChapterIndex.set(sp.path, ci);
        pathToChapterIndex.set(sp.path.toLowerCase(), ci);

        const rawHtml = await zip.getEntryText(sp.path);
        if (!rawHtml) continue;

        let doc = parseXml(rawHtml, 'application/xhtml+xml');
        if (hasParserError(doc) || !firstByLocalName(doc, 'body')) {
          doc = parseXml(rawHtml, 'text/html');
        }
        const body = firstByLocalName(doc, 'body') || doc.documentElement;
        if (!body) continue;

        // Build clean container via document (real HTML DOM so cloning into main DOM is clean)
        const tempDoc = document.implementation.createHTMLDocument('');
        const container = tempDoc.createElement('div');
        for (let k = 0; k < body.childNodes.length; k++) {
          container.appendChild(tempDoc.importNode(body.childNodes[k], true));
        }

        // Remove dangerous or layout-breaking tags
        const stripSelectors = 'script, style, link, meta, title, iframe, object, embed, form, noscript, audio, video';
        container.querySelectorAll(stripSelectors).forEach((el) => el.remove());

        // Resolve images
        const imgs = container.querySelectorAll('img');
        for (let k = 0; k < imgs.length; k++) {
          const img = imgs[k];
          const src = img.getAttribute('src');
          if (src && !src.startsWith('data:') && !src.startsWith('http')) {
            const resolved = root.Zip.resolveRelativePath(sp.path, src);
            const blobUrl = await getImageBlobUrl(resolved);
            if (blobUrl) {
              img.setAttribute('src', blobUrl);
            } else {
              img.removeAttribute('src');
            }
          }
          img.removeAttribute('width');
          img.removeAttribute('height');
          img.setAttribute('loading', 'lazy');
        }

        const svgImages = container.querySelectorAll('image');
        for (let k = 0; k < svgImages.length; k++) {
          const img = svgImages[k];
          const href = img.getAttribute('href') || img.getAttribute('xlink:href');
          if (href && !href.startsWith('data:') && !href.startsWith('http')) {
            const resolved = root.Zip.resolveRelativePath(sp.path, href);
            const blobUrl = await getImageBlobUrl(resolved);
            if (blobUrl) {
              img.setAttribute('href', blobUrl);
              if (img.hasAttribute('xlink:href')) img.setAttribute('xlink:href', blobUrl);
            }
          }
        }

        // Sanitize attributes, remap IDs, and mark internal links
        const allEls = container.querySelectorAll('*');
        for (let k = 0; k < allEls.length; k++) {
          const el = allEls[k];
          for (let a = el.attributes.length - 1; a >= 0; a--) {
            const attrName = el.attributes[a].name.toLowerCase();
            if (attrName.startsWith('on') || attrName === 'bgcolor' || attrName === 'color' || attrName === 'face') {
              el.removeAttribute(el.attributes[a].name);
            }
          }
          if (el.hasAttribute('style')) {
            const cleanedStyle = sanitizeInlineStyle(el.getAttribute('style'));
            if (cleanedStyle) el.setAttribute('style', cleanedStyle);
            else el.removeAttribute('style');
          }
          if (el.hasAttribute('id')) {
            const origId = el.getAttribute('id');
            const scopedId = 'ch' + ci + '-' + origId;
            el.setAttribute('id', scopedId);
            anchorMap[sp.path + '#' + origId] = scopedId;
            anchorMap[sp.path.toLowerCase() + '#' + origId] = scopedId;
          }
          if (el.tagName && el.tagName.toLowerCase() === 'a') {
            const href = el.getAttribute('href') || '';
            if (!isSafeHref(href)) {
              el.removeAttribute('href');
            } else if (/^https?:\/\//i.test(href)) {
              el.setAttribute('target', '_blank');
              el.setAttribute('rel', 'noopener noreferrer');
            } else if (href && !href.startsWith('mailto:')) {
              const hashIdx = href.indexOf('#');
              const relPart = hashIdx >= 0 ? href.slice(0, hashIdx) : href;
              const hashPart = hashIdx >= 0 ? href.slice(hashIdx + 1) : '';
              const targetPath = relPart ? root.Zip.resolveRelativePath(sp.path, relPart) : sp.path;
              el.setAttribute('data-epub-path', targetPath);
              if (hashPart) el.setAttribute('data-epub-hash', hashPart);
              el.setAttribute('href', '#');
            }
          }
        }

        // Tag readable block elements deterministically (no nested block IDs)
        const blockCandidates = container.querySelectorAll('p, h1, h2, h3, h4, h5, h6, blockquote, li, figure, pre, div');
        let bi = 0;
        for (let k = 0; k < blockCandidates.length; k++) {
          const el = blockCandidates[k];
          const tag = el.tagName.toLowerCase();
          if (tag === 'div') {
            // Only tag leaf divs that directly contain meaningful text and no block elements
            if (el.querySelector('p, h1, h2, h3, h4, h5, h6, blockquote, li, figure, pre, div')) continue;
            if ((el.textContent || '').trim().length < 2) continue;
          } else {
            if (el.querySelector('p, h1, h2, h3, h4, h5, h6, blockquote, pre')) continue;
            const hasText = (el.textContent || '').trim().length > 0;
            const hasMedia = !!el.querySelector('img, svg');
            if (!hasText && !hasMedia) continue;
          }
          el.setAttribute('data-block-id', 'ch' + ci + '-b' + bi);
          el.setAttribute('data-chapter-index', String(ci));
          bi++;
        }

        // If chapter had body text directly without block tags, wrap content so it still has at least one block
        const textContent = (container.textContent || '').replace(/\s+/g, ' ').trim();
        const hasImages = !!container.querySelector('img, svg');
        if (!textContent && !hasImages) continue;

        if (bi === 0) {
          const fallbackBlock = tempDoc.createElement('div');
          fallbackBlock.setAttribute('data-block-id', 'ch' + ci + '-b0');
          fallbackBlock.setAttribute('data-chapter-index', String(ci));
          while (container.firstChild) fallbackBlock.appendChild(container.firstChild);
          container.appendChild(fallbackBlock);
        }

        const headingEl = container.querySelector('h1, h2, h3');
        const headingText = headingEl ? (headingEl.textContent || '').replace(/\s+/g, ' ').trim() : '';
        const chapterTitle =
          tocLabelByPath.get(sp.path) ||
          (headingText && headingText.length <= 120 ? headingText : '') ||
          'Chapter ' + (chapters.length + 1);

        const words = countWords(textContent);
        totalWords += words;

        chapters.push({
          index: ci,
          order: chapters.length,
          path: sp.path,
          title: chapterTitle,
          html: container.innerHTML,
          words,
        });
      }

      if (!chapters.length) {
        throw new Error('No readable text could be extracted from EPUB.');
      }

      // Attach resolved chapter index to TOC items
      const resolvedToc = toc.map((item) => {
        const chIdx =
          pathToChapterIndex.get(item.targetPath) ??
          pathToChapterIndex.get((item.targetPath || '').toLowerCase()) ??
          null;
        return {
          label: item.label,
          targetPath: item.targetPath,
          targetHash: item.targetHash,
          chapterIndex: chIdx,
          depth: item.depth,
        };
      });

      const fingerprint = hashString([title, author, String(arrayBuffer.byteLength), String(chapters.length)].join('|'));

      return {
        id: overrideId || ('book-' + fingerprint),
        title,
        author,
        language,
        coverDataUrl,
        chapters,
        toc: resolvedToc,
        anchorMap,
        totalWords,
        dispose,
      };
    } catch (err) {
      dispose();
      throw err;
    }
  }

  root.Epub = {
    parseEpub,
  };
})(window);
