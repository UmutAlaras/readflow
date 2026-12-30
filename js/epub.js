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

  // -------------------------------------------------------------------------
  // Sanitizer: books are untrusted. Rebuild each chapter from an allowlist
  // instead of deleting known-bad parts, so comments, processing instructions,
  // raw-text elements and unknown attributes never reach innerHTML.
  // -------------------------------------------------------------------------

  const NS_HTML = 'http://www.w3.org/1999/xhtml';
  const NS_SVG = 'http://www.w3.org/2000/svg';
  const NS_MATHML = 'http://www.w3.org/1998/Math/MathML';
  const NS_XLINK = 'http://www.w3.org/1999/xlink';

  const wordSet = (text) => new Set(text.trim().split(/\s+/));

  const ALLOWED_TAGS = {
    [NS_HTML]: wordSet(`
      a abbr address article aside b bdi bdo big blockquote br caption center cite code col colgroup
      dd del details dfn div dl dt em figcaption figure font footer h1 h2 h3 h4 h5 h6 header hgroup hr
      i img ins kbd li main mark menu nav ol p pre q rb rp rt rtc ruby s samp section small span strike
      strong sub summary sup table tbody td tfoot th thead time tr tt u ul var wbr`),
    [NS_SVG]: wordSet('svg g path rect circle ellipse line polyline polygon text tspan image'),
    [NS_MATHML]: wordSet(`
      math mrow mi mn mo ms mtext mspace msup msub msubsup mfrac msqrt mroot mover munder munderover
      mtable mtr mtd mfenced mpadded mphantom mstyle menclose mmultiscripts mprescripts none merror semantics`),
  };

  // Removed together with their content. Any other unknown tag is unwrapped, so its text stays readable.
  const DROPPED_TAGS = wordSet(`
    script style link meta base title iframe frame frameset object embed applet form input button select
    textarea noscript noembed noframes template audio video source track foreignobject annotation
    annotation-xml desc metadata`);

  const GLOBAL_ATTRS = wordSet('id title lang dir style');
  const TAG_ATTRS = {
    a: wordSet('href'),
    img: wordSet('src alt'),
    td: wordSet('colspan rowspan align valign'),
    th: wordSet('colspan rowspan align valign scope'),
    tr: wordSet('align valign'),
    p: wordSet('align'),
    div: wordSet('align'),
    h1: wordSet('align'),
    h2: wordSet('align'),
    h3: wordSet('align'),
    col: wordSet('span'),
    colgroup: wordSet('span'),
    ol: wordSet('start type reversed'),
    ul: wordSet('type'),
    li: wordSet('value type'),
    time: wordSet('datetime'),
    details: wordSet('open'),
  };
  const SVG_ATTRS = wordSet(`
    id viewBox preserveAspectRatio width height x y x1 y1 x2 y2 cx cy r rx ry dx dy d points transform
    fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin
    stroke-dasharray opacity font-size font-family font-weight font-style text-anchor`);
  const MATHML_ATTRS = wordSet(`
    id dir display displaystyle scriptlevel mathvariant stretchy fence separator separators accent
    linethickness columnalign rowalign columnspan rowspan open close notation width`);

  const ALLOWED_STYLE_PROPS = wordSet(`
    text-align text-indent text-transform text-decoration text-decoration-line text-decoration-style
    font-style font-weight font-variant vertical-align white-space direction unicode-bidi hyphens
    margin margin-top margin-bottom padding padding-top padding-bottom
    border border-top border-right border-bottom border-left border-width border-style border-color
    border-collapse border-spacing display float clear list-style-type
    page-break-before page-break-after page-break-inside break-before break-after break-inside`);

  function sanitizeInlineStyle(styleText) {
    const kept = [];
    for (const decl of (styleText || '').split(';')) {
      const idx = decl.indexOf(':');
      if (idx === -1) continue;
      const prop = decl.slice(0, idx).trim().toLowerCase();
      const val = decl.slice(idx + 1).trim();
      if (!val || !ALLOWED_STYLE_PROPS.has(prop)) continue;
      // Backslash escapes could hide a url(); nothing in the allowlist needs either.
      if (/\\|\/\*|url|image|expression/i.test(val)) continue;
      kept.push(prop + ': ' + val);
    }
    return kept.join('; ');
  }

  // Browsers ignore whitespace and control characters inside a URL scheme.
  function urlScheme(url) {
    const compact = (url || '').replace(/[\u0000-\u0020\u007f-\u009f]+/g, '');
    const m = /^([a-z][a-z0-9+.-]*):/i.exec(compact);
    return m ? m[1].toLowerCase() : '';
  }

  function isInlineRasterImage(url) {
    return /^data:image\/(png|jpe?g|gif|webp);/i.test((url || '').trim());
  }

  function copyAllowedAttributes(from, to, ns, tag) {
    for (const attr of Array.from(from.attributes)) {
      const name = attr.name;
      let allowed;
      if (ns === NS_SVG) allowed = SVG_ATTRS.has(name) && !/\\|url\s*\(/i.test(attr.value);
      else if (ns === NS_MATHML) allowed = MATHML_ATTRS.has(name);
      else allowed = GLOBAL_ATTRS.has(name) || (TAG_ATTRS[tag] && TAG_ATTRS[tag].has(name));
      if (!allowed) continue;
      if (name === 'style') {
        const cleaned = sanitizeInlineStyle(attr.value);
        if (cleaned) to.setAttribute('style', cleaned);
      } else {
        to.setAttribute(name, attr.value);
      }
    }
    if (ns === NS_SVG && tag === 'image') {
      const href = from.getAttribute('href') || from.getAttributeNS(NS_XLINK, 'href') || from.getAttribute('xlink:href');
      if (href) to.setAttribute('href', href);
    }
  }

  function appendSanitized(source, target, parentNs) {
    const outDoc = target.ownerDocument;
    for (const node of Array.from(source.childNodes)) {
      if (node.nodeType === 3 || node.nodeType === 4) {
        target.appendChild(outDoc.createTextNode(node.nodeValue || ''));
        continue;
      }
      if (node.nodeType !== 1) continue;

      const local = (node.localName || '').split(':').pop();
      const lower = local.toLowerCase();
      if (DROPPED_TAGS.has(lower)) continue;

      let ns = node.namespaceURI;
      if (ns !== NS_HTML && ns !== NS_SVG && ns !== NS_MATHML) {
        ns = lower === 'svg' ? NS_SVG : lower === 'math' ? NS_MATHML : parentNs;
      }
      const tag = ns === NS_HTML ? lower : local;
      if (!ALLOWED_TAGS[ns].has(tag)) {
        appendSanitized(node, target, parentNs);
        continue;
      }
      const el = outDoc.createElementNS(ns, tag);
      copyAllowedAttributes(node, el, ns, tag);
      appendSanitized(node, el, ns);
      target.appendChild(el);
    }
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
            coverDataUrl = bytesToDataUrl(coverBytes, guessImageMime(coverItem.path));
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
        appendSanitized(body, container, NS_HTML);

        // Resolve images. Only files inside the EPUB load; remote images would tell a server what is being read.
        const imgs = container.querySelectorAll('img, image');
        for (let k = 0; k < imgs.length; k++) {
          const img = imgs[k];
          const attr = img.localName === 'img' ? 'src' : 'href';
          const src = img.getAttribute(attr);
          if (src && !isInlineRasterImage(src)) {
            const blobUrl = urlScheme(src)
              ? null
              : await getImageBlobUrl(root.Zip.resolveRelativePath(sp.path, src));
            if (blobUrl) img.setAttribute(attr, blobUrl);
            else img.removeAttribute(attr);
          }
          if (attr === 'src') img.setAttribute('loading', 'lazy');
        }

        // Remap IDs and mark internal links
        const allEls = container.querySelectorAll('*');
        for (let k = 0; k < allEls.length; k++) {
          const el = allEls[k];
          if (el.hasAttribute('id')) {
            const origId = el.getAttribute('id');
            const scopedId = 'ch' + ci + '-' + origId;
            el.setAttribute('id', scopedId);
            anchorMap[sp.path + '#' + origId] = scopedId;
            anchorMap[sp.path.toLowerCase() + '#' + origId] = scopedId;
          }
          if (el.localName === 'a' && el.hasAttribute('href')) {
            const href = el.getAttribute('href').trim();
            const scheme = urlScheme(href);
            if (scheme === 'http' || scheme === 'https') {
              el.setAttribute('target', '_blank');
              el.setAttribute('rel', 'noopener noreferrer');
            } else if (!href || (scheme && scheme !== 'mailto')) {
              el.removeAttribute('href');
            } else if (!scheme) {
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
