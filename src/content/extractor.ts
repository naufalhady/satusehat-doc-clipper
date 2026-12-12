import type {
  ExtractedHtmlPayload,
  ExtractMode,
  HeadingLevel,
  PageOutline,
  SectionOutline,
} from '@/types/extractor';

/**
 * STAGE 1 (Ultra-lightweight, <5ms):
 * Extracts ONLY page metadata and the heading outline (H2-H4) WITHOUT cloning the DOM
 * or serializing any HTML. Intended for `chrome.scripting.executeScript({ func: extractPageOutline })`.
 *
 * IMPORTANT: Must remain completely self-contained (no external runtime imports).
 */
export function extractPageOutline(): PageOutline {
  const pageUrl = window.location.href;
  const hostname = window.location.hostname;
  const isSatusehat = hostname === 'satusehat.kemkes.go.id';

  const pad2 = (n: number): string => String(n).padStart(2, '0');
  const formatNow = (): string => {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  };

  const cleanText = (value: string): string =>
    value.replace(/\u200B/g, '').replace(/\s+/g, ' ').trim();

  const buildAutoTags = (urlStr: string, satusehatMode: boolean): string[] => {
    const tags: string[] = [];
    if (satusehatMode) tags.push('satusehat');

    try {
      const parsed = new URL(urlStr);
      const ignored = new Set([
        'platform',
        'docs',
        'doc',
        'id',
        'en',
        'index',
        'index.html',
      ]);

      const segments = parsed.pathname
        .split('/')
        .map((s) => decodeURIComponent(s).trim().toLowerCase())
        .filter(Boolean);

      for (const seg of segments) {
        const normalized = seg
          .replace(/\.html?$/i, '')
          .replace(/[^a-z0-9-_]+/g, '-')
          .replace(/-+/g, '-')
          .replace(/^-|-$/g, '');

        if (!normalized || ignored.has(normalized)) continue;
        if (!tags.includes(normalized)) tags.push(normalized);
      }

      if (!satusehatMode && tags.length === 0) {
        const hostTag = parsed.hostname
          .replace(/^www\./, '')
          .split('.')[0]
          ?.toLowerCase();
        if (hostTag) tags.push(hostTag);
      }
    } catch {
      // ignore
    }

    return tags.slice(0, 6);
  };

  const findMainContainer = (satusehatMode: boolean): HTMLElement => {
    const satusehatSelectors = [
      'article .markdown',
      '.theme-doc-markdown',
      'main article',
      'article',
      '.doc-content',
      '.docs-content',
      '.markdown-body',
      'main',
      '[role="main"]',
    ];

    const genericSelectors = [
      'article',
      'main',
      '[role="main"]',
      '.markdown-body',
      '.theme-doc-markdown',
      '.prose',
      '.content',
    ];

    const selectors = satusehatMode ? satusehatSelectors : genericSelectors;
    for (const selector of selectors) {
      const el = document.querySelector<HTMLElement>(selector);
      if (el && cleanText(el.textContent || '').length > 40) {
        return el;
      }
    }
    return document.body;
  };

  const isInsideNoise = (el: HTMLElement): boolean =>
    Boolean(
      el.closest(
        'nav, aside, footer, .sidebar, .toc, .table-of-contents, .theme-doc-toc-desktop, .theme-doc-toc-mobile, .breadcrumbs, .breadcrumb',
      ),
    );

  const findLastUpdated = (root: HTMLElement): string | null => {
    const parseDate = (raw: string): string | null => {
      const match = cleanText(raw).match(
        /(?:terakhir\s+(?:disunting|diperbarui|diubah)\s+pada|last\s+updated(?:\s+on)?)\s*:?\s*(.+)$/i,
      );
      return match?.[1]?.trim() || null;
    };

    const revAttr =
      root.getAttribute('data-revision') ||
      root.closest('[data-revision]')?.getAttribute('data-revision') ||
      document.querySelector('[data-revision]')?.getAttribute('data-revision');
    if (revAttr) {
      const parsed = parseDate(revAttr);
      if (parsed) return parsed;
    }

    const candidates = Array.from(
      root.querySelectorAll<HTMLElement>('p, span, div, small, time'),
    ).slice(0, 20);

    for (const el of candidates) {
      if (el.children.length > 2) continue;
      const parsed = parseDate(el.textContent || '');
      if (parsed) return parsed;
    }
    return null;
  };

  const container = findMainContainer(isSatusehat);
  const totalCharEstimate = cleanText(container.textContent || '').length;
  const lastUpdated = findLastUpdated(container);

  const cleanTitle = (raw: string): string =>
    cleanText(raw)
      .replace(
        /\s*(?:terakhir\s+(?:disunting|diperbarui|diubah)\s+pada|last\s+updated(?:\s+on)?)\s*:?\s*.+$/i,
        '',
      )
      .trim();

  const h1El = container.querySelector('h1');
  const pageTitle =
    cleanTitle(h1El?.textContent || '') ||
    cleanTitle(document.querySelector('h1')?.textContent || '') ||
    cleanTitle(document.title) ||
    'Untitled Document';

  const headingEls = Array.from(
    container.querySelectorAll<HTMLHeadingElement>('h2, h3, h4'),
  ).filter((h) => !isInsideNoise(h) && cleanText(h.textContent || '').length > 0);

  const avgCharPerSection =
    headingEls.length > 0
      ? Math.max(80, Math.round(totalCharEstimate / headingEls.length))
      : totalCharEstimate;

  const sections: SectionOutline[] = [];
  const levelStack: SectionOutline[] = [];

  for (let i = 0; i < headingEls.length; i++) {
    const heading = headingEls[i];
    const rawLevel = Number(heading.tagName.slice(1));
    const level: HeadingLevel = rawLevel === 2 ? 2 : rawLevel === 3 ? 3 : 4;
    const title = cleanText(heading.textContent || '');
    const anchorId = heading.id || `section-${i + 1}`;
    const id = `sec-${i + 1}-${anchorId}`;

    // Fast sibling character estimate (zero Range/DOM cloning)
    let charEstimate = title.length;
    let sibling = heading.nextElementSibling;
    let steps = 0;
    while (sibling && steps < 40) {
      const tag = sibling.tagName.toLowerCase();
      if (tag === 'h2' || tag === 'h3' || tag === 'h4') break;
      charEstimate += (sibling.textContent || '').length;
      sibling = sibling.nextElementSibling;
      steps++;
    }
    if (charEstimate <= title.length + 5) {
      charEstimate = avgCharPerSection;
    }

    while (
      levelStack.length > 0 &&
      levelStack[levelStack.length - 1].level >= level
    ) {
      levelStack.pop();
    }

    const parentSection =
      levelStack.length > 0 ? levelStack[levelStack.length - 1] : null;

    const section: SectionOutline = {
      id,
      index: i,
      anchorId,
      title,
      level,
      charEstimate,
      parentId: parentSection?.id ?? null,
      childIds: [],
    };

    if (parentSection) {
      parentSection.childIds.push(id);
    }

    sections.push(section);
    levelStack.push(section);
  }

  return {
    siteMode: isSatusehat ? 'satusehat' : 'generic',
    title: pageTitle,
    source: pageUrl,
    lastUpdated,
    tags: buildAutoTags(pageUrl, isSatusehat),
    totalCharEstimate,
    sections,
    capturedAt: formatNow(),
  };
}

/**
 * STAGE 2 (On-Demand — only runs on Preview / Copy / Download):
 * Extracts cleaned HTML ONLY for the requested mode and selected section indices.
 *
 * IMPORTANT: Must remain completely self-contained (no external runtime imports).
 */
export function extractSelectedHtml(
  extractMode: ExtractMode,
  selectedIndices: number[],
): ExtractedHtmlPayload {
  const pageUrl = window.location.href;
  const isSatusehat = window.location.hostname === 'satusehat.kemkes.go.id';

  const cleanText = (value: string): string =>
    value.replace(/\u200B/g, '').replace(/\s+/g, ' ').trim();

  const findMainContainer = (satusehatMode: boolean): HTMLElement => {
    const satusehatSelectors = [
      'article .markdown',
      '.theme-doc-markdown',
      'main article',
      'article',
      '.doc-content',
      '.docs-content',
      '.markdown-body',
      'main',
      '[role="main"]',
    ];

    const genericSelectors = [
      'article',
      'main',
      '[role="main"]',
      '.markdown-body',
      '.theme-doc-markdown',
      '.prose',
      '.content',
    ];

    const selectors = satusehatMode ? satusehatSelectors : genericSelectors;
    for (const selector of selectors) {
      const el = document.querySelector<HTMLElement>(selector);
      if (el && cleanText(el.textContent || '').length > 40) {
        return el;
      }
    }
    return document.body;
  };

  const resolveUrls = (root: HTMLElement): void => {
    root.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((a) => {
      const rawHref = a.getAttribute('href');
      if (!rawHref || rawHref.startsWith('javascript:')) return;
      try {
        a.setAttribute('href', new URL(rawHref, pageUrl).href);
      } catch {
        // ignore invalid href
      }
    });

    root.querySelectorAll<HTMLImageElement>('img[src]').forEach((img) => {
      const rawSrc = img.getAttribute('src');
      if (!rawSrc || rawSrc.startsWith('data:')) return;
      try {
        img.setAttribute('src', new URL(rawSrc, pageUrl).href);
      } catch {
        // ignore invalid src
      }
    });
  };

  const stripNoise = (root: HTMLElement): void => {
    const noiseSelectors = [
      'script',
      'style',
      'noscript',
      'iframe',
      'nav',
      'aside',
      'footer',
      '.sidebar',
      '.toc',
      '.table-of-contents',
      '.theme-doc-toc-desktop',
      '.theme-doc-toc-mobile',
      '.theme-doc-breadcrumbs',
      '.pagination-nav',
      '.breadcrumbs',
      '.breadcrumb',
      '[aria-label="breadcrumb"]',
      '[aria-label="Breadcrumbs"]',
      'button.clean-btn',
      '.copy-code-button',
      '.source-toolbox',
      '.copy-button',
      '.copy-toast',
      'img[alt="copy icon"]',
      '.hash-link',
      '.headerlink',
    ];

    for (const selector of noiseSelectors) {
      root.querySelectorAll(selector).forEach((el) => el.remove());
    }

    root.querySelectorAll<HTMLElement>('button, a.btn').forEach((btn) => {
      const txt = cleanText(btn.textContent || '').toLowerCase();
      if (
        txt === 'daftar isi' ||
        txt === 'copy' ||
        txt === 'copied' ||
        txt === 'copied!' ||
        txt === 'salin' ||
        txt === ''
      ) {
        btn.remove();
      }
    });

    // Remove last-updated subtitle element if present at top
    const candidates = Array.from(
      root.querySelectorAll<HTMLElement>('p, span, div, small, time'),
    ).slice(0, 20);
    for (const el of candidates) {
      if (el.children.length > 2) continue;
      const text = cleanText(el.textContent || '');
      if (
        /(?:terakhir\s+(?:disunting|diperbarui|diubah)\s+pada|last\s+updated(?:\s+on)?)\s*:?\s*(.+)$/i.test(
          text,
        )
      ) {
        el.remove();
        break;
      }
    }

    const h1El = root.querySelector('h1');
    if (h1El) h1El.remove();
  };

  const container = findMainContainer(isSatusehat);
  const clone = container.cloneNode(true) as HTMLElement;
  stripNoise(clone);
  resolveUrls(clone);

  if (extractMode === 'full') {
    return {
      fullHtml: clone.innerHTML.trim(),
      sectionHtmlByIndex: {},
    };
  }

  const headingEls = Array.from(
    clone.querySelectorAll<HTMLHeadingElement>('h2, h3, h4'),
  ).filter((h) => cleanText(h.textContent || '').length > 0);

  const sectionHtmlByIndex: Record<number, string> = {};
  const wanted = new Set(selectedIndices);

  for (let i = 0; i < headingEls.length; i++) {
    if (!wanted.has(i)) continue;
    const heading = headingEls[i];
    const nextHeading = headingEls[i + 1] ?? null;

    const range = document.createRange();
    range.setStartBefore(heading);
    if (nextHeading) {
      range.setEndBefore(nextHeading);
    } else if (clone.lastChild) {
      range.setEndAfter(clone.lastChild);
    }

    const fragment = range.cloneContents();
    const wrapper = document.createElement('div');
    wrapper.appendChild(fragment);
    sectionHtmlByIndex[i] = wrapper.innerHTML.trim();
  }

  return {
    fullHtml: '',
    sectionHtmlByIndex,
  };
}
