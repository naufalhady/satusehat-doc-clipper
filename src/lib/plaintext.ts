import type { ExtractedPage, ExtractMode } from '@/types/extractor';

const INLINE_TAGS = new Set([
  'a',
  'span',
  'strong',
  'b',
  'em',
  'i',
  'code',
  'small',
  'sub',
  'sup',
  'mark',
  'del',
  's',
  'br',
  'img',
]);

function normalizeInlineWhitespace(value: string): string {
  return value.replace(/\u200B/g, '').replace(/[ \t\r\n]+/g, ' ');
}

function detectPlainCalloutLabel(raw: string): string | null {
  const clean = raw.replace(/[:!]/g, '').trim().toUpperCase();
  if (
    ['PENTING', 'IMPORTANT', 'DANGER', 'TIPS', 'TIP', 'PERINGATAN', 'WARNING', 'CAUTION', 'CATATAN', 'NOTE', 'INFO'].includes(
      clean,
    )
  ) {
    return clean;
  }
  return null;
}

function renderInlineNodes(nodes: NodeListOf<ChildNode> | Node[]): string {
  return Array.from(nodes).map(renderInlineNode).join('');
}

function renderInlineNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return normalizeInlineWhitespace(node.textContent || '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === 'br') return '\n';

  if (tag === 'code') {
    return (el.textContent || '').replace(/\u200B/g, '');
  }

  if (tag === 'a') {
    const href = el.getAttribute('href')?.trim() || '';
    const label = renderInlineNodes(el.childNodes).trim();
    if (!href || href.startsWith('javascript:')) return label;
    if (!label || label === href) return href;
    return `${label} (${href})`;
  }

  if (tag === 'img') {
    const src = el.getAttribute('src')?.trim() || '';
    const alt = (el.getAttribute('alt') || '').trim();
    if (!src) return '';
    return alt ? `[Image: ${alt}] (${src})` : `[Image] (${src})`;
  }

  return renderInlineNodes(el.childNodes);
}

function getDirectTableRows(tableEl: HTMLElement): HTMLTableRowElement[] {
  const rows: HTMLTableRowElement[] = [];
  for (const child of Array.from(tableEl.children)) {
    const tag = child.tagName.toLowerCase();
    if (tag === 'tr') {
      rows.push(child as HTMLTableRowElement);
    } else if (tag === 'thead' || tag === 'tbody' || tag === 'tfoot') {
      for (const grand of Array.from(child.children)) {
        if (grand.tagName.toLowerCase() === 'tr') {
          rows.push(grand as HTMLTableRowElement);
        }
      }
    }
  }
  return rows;
}

function renderPlainTableCell(cell: HTMLElement, depth: number): string {
  const hasBlocks = Array.from(cell.children).some(
    (c) => !INLINE_TAGS.has(c.tagName.toLowerCase()),
  );
  if (!hasBlocks) {
    return renderInlineNodes(cell.childNodes).replace(/\s+/g, ' ').trim();
  }
  return renderPlainBlocks(cell.childNodes, depth)
    .replace(/\r?\n+/g, '; ')
    .replace(/\s+/g, ' ')
    .trim();
}

function renderPlainTable(tableEl: HTMLElement, depth = 0): string {
  const rows = getDirectTableRows(tableEl);
  if (rows.length === 0) return '';

  const captionEl = Array.from(tableEl.children).find(
    (c) => c.tagName.toLowerCase() === 'caption',
  ) as HTMLElement | undefined;
  const captionText = captionEl ? renderInlineNodes(captionEl.childNodes).trim() : '';

  // Single-row layout table without header cells (e.g. admonition/callout wrapper)
  const hasHeader = rows.some((row) =>
    Array.from(row.children).some((c) => c.tagName.toLowerCase() === 'th'),
  );
  if (rows.length === 1 && !hasHeader) {
    const cells = Array.from(rows[0].children).filter(
      (c) => c.tagName.toLowerCase() === 'td',
    ) as HTMLElement[];
    return cells
      .map((cell) => renderPlainBlocks(cell.childNodes, depth).trim())
      .filter(Boolean)
      .join('\n\n');
  }

  const lines: string[] = [];
  if (captionText) {
    lines.push(captionText);
  }
  rows.forEach((row, rowIdx) => {
    const cells = Array.from(row.children).filter(
      (c) => c.tagName.toLowerCase() === 'th' || c.tagName.toLowerCase() === 'td',
    ) as HTMLElement[];
    if (cells.length === 0) return;

    const formatted = cells
      .map((cell) => renderPlainTableCell(cell, depth))
      .join(' | ');
    lines.push(`| ${formatted} |`);

    if (rowIdx === 0) {
      lines.push('-'.repeat(Math.min(formatted.length + 4, 72)));
    }
  });

  return lines.join('\n');
}

function renderPlainList(listEl: HTMLElement, depth = 0): string {
  const isOrdered = listEl.tagName.toLowerCase() === 'ol';
  const items = Array.from(listEl.children).filter(
    (c) => c.tagName.toLowerCase() === 'li',
  ) as HTMLElement[];

  const indent = '  '.repeat(depth);
  const contIndent = '  '.repeat(depth + 1);
  const lines: string[] = [];

  items.forEach((li, index) => {
    const marker = isOrdered ? `${index + 1}. ` : '- ';
    const inlineParts: string[] = [];
    const extraParagraphs: string[] = [];
    const nestedBlocks: string[] = [];

    const hasInlineContent = () => inlineParts.join('').trim().length > 0;

    const pushParagraph = (text: string) => {
      const cleaned = text.replace(/\s+/g, ' ').trim();
      if (!cleaned) return;
      if (!hasInlineContent() && extraParagraphs.length === 0) {
        inlineParts.push(cleaned);
      } else {
        extraParagraphs.push(cleaned);
      }
    };

    for (const child of Array.from(li.childNodes)) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const childEl = child as HTMLElement;
        const childTag = childEl.tagName.toLowerCase();
        if (childTag === 'ul' || childTag === 'ol') {
          const nested = renderPlainList(childEl, depth + 1);
          if (nested) nestedBlocks.push(nested);
          continue;
        }
        if (childTag === 'p') {
          pushParagraph(renderInlineNodes(childEl.childNodes));
          continue;
        }
        if (!INLINE_TAGS.has(childTag)) {
          const directList = Array.from(childEl.children).find(
            (c) => c.tagName.toLowerCase() === 'ul' || c.tagName.toLowerCase() === 'ol',
          ) as HTMLElement | undefined;
          if (directList && childEl.children.length === 1) {
            const nested = renderPlainList(directList, depth + 1);
            if (nested) nestedBlocks.push(nested);
            continue;
          }
          const rendered = renderPlainBlock(childEl, depth + 1);
          if (rendered) {
            if (!hasInlineContent() && extraParagraphs.length === 0 && !rendered.includes('\n')) {
              inlineParts.push(rendered);
            } else {
              nestedBlocks.push(rendered);
            }
          }
          continue;
        }
      }
      const inline = renderInlineNode(child);
      if (inline) inlineParts.push(inline);
    }

    const firstLine = inlineParts.join('').replace(/\s+/g, ' ').trim();
    if (firstLine) {
      lines.push(`${indent}${marker}${firstLine}`);
    } else if (extraParagraphs.length > 0 || nestedBlocks.length > 0) {
      lines.push(`${indent}${marker}`);
    }
    for (const para of extraParagraphs) {
      lines.push(`${contIndent}${para}`);
    }
    for (const nested of nestedBlocks) {
      lines.push(nested);
    }
  });

  return lines.join('\n');
}

function renderPlainBlocks(nodes: NodeListOf<ChildNode> | Node[], depth = 0): string {
  const blocks: string[] = [];
  let inlineBuffer: Node[] = [];

  const flushInline = () => {
    if (inlineBuffer.length === 0) return;
    const text = renderInlineNodes(inlineBuffer).trim();
    if (text) blocks.push(text);
    inlineBuffer = [];
  };

  for (const node of Array.from(nodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      if ((node.textContent || '').trim()) inlineBuffer.push(node);
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (INLINE_TAGS.has(tag)) {
      inlineBuffer.push(node);
      continue;
    }

    flushInline();
    const rendered = renderPlainBlock(el, depth);
    if (rendered) blocks.push(rendered);
  }

  flushInline();
  return blocks.join('\n\n');
}

function extractPlainHeading(el: HTMLElement): string {
  let anchorHref: string | null = null;
  const contentNodes: Node[] = [];

  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      const childEl = child as HTMLElement;
      if (childEl.tagName.toLowerCase() === 'a') {
        const href = childEl.getAttribute('href')?.trim() || '';
        const label = (childEl.textContent || '').trim();
        const isHeadingAnchor =
          childEl.classList.contains('anchor') ||
          label === '' ||
          label === '#' ||
          label === '¶';
        if (isHeadingAnchor && href && !href.startsWith('javascript:')) {
          if (!anchorHref) anchorHref = href;
          continue;
        }
      }
    }
    contentNodes.push(child);
  }

  const text = renderInlineNodes(contentNodes).trim();
  if (!text) return '';
  return anchorHref ? `${text} (${anchorHref})` : text;
}

function renderPlainBlock(el: HTMLElement, depth = 0): string {
  const tag = el.tagName.toLowerCase();

  if (tag === 'h1' || tag === 'h2') {
    const text = extractPlainHeading(el);
    return text ? `=== ${text} ===` : '';
  }

  if (tag === 'h3') {
    const text = extractPlainHeading(el);
    return text ? `--- ${text} ---` : '';
  }

  if (tag === 'h4' || tag === 'h5' || tag === 'h6') {
    const text = extractPlainHeading(el);
    return text ? `[${text}]` : '';
  }

  if (tag === 'p') {
    return renderInlineNodes(el.childNodes).trim();
  }

  if (tag === 'hr') {
    return '------------------------------------------------------------';
  }

  if (tag === 'pre') {
    const codeEl = el.querySelector('code');
    const raw = (codeEl ? codeEl.textContent : el.textContent) || '';
    const cleaned = raw.replace(/^\n+|\n+$/g, '');
    return cleaned ? `---\n${cleaned}\n---` : '';
  }

  if (tag === 'ul' || tag === 'ol') {
    return renderPlainList(el, depth);
  }

  if (tag === 'summary') {
    const text = renderInlineNodes(el.childNodes).trim();
    if (!text || text.toLowerCase() === 'details') return '';
    return text;
  }

  if (tag === 'table') {
    return renderPlainTable(el, depth);
  }

  if (tag === 'div' || tag === 'aside' || tag === 'section') {
    const cls = (el.className || '').toLowerCase();
    const hasCalloutClass =
      cls.includes('admonition') ||
      cls.includes('callout') ||
      cls.includes('alert') ||
      cls.includes('custom-block') ||
      cls.includes('notice');

    const firstEl = el.children[0] as HTMLElement | undefined;
    const firstText = (firstEl?.textContent || '').replace(/\s+/g, ' ').trim();
    const label = firstText.length <= 24 ? detectPlainCalloutLabel(firstText) : null;
    if (label && firstEl) {
      const contentCell = el.querySelector<HTMLElement>(':scope > table td.content');
      const bodyNodes = contentCell
        ? Array.from(contentCell.childNodes)
        : Array.from(el.childNodes).filter((n) => n !== firstEl);
      const body = renderPlainBlocks(bodyNodes, depth).trim();
      const indented = body
        .split('\n')
        .map((line) => (line.trim() ? `  ${line}` : ''))
        .join('\n');
      return `[${label}]\n${indented}`;
    }

    if (hasCalloutClass) {
      let classLabel = 'NOTE';
      if (cls.includes('danger') || cls.includes('important') || cls.includes('error')) {
        classLabel = 'PENTING';
      } else if (cls.includes('tip') || cls.includes('success')) {
        classLabel = 'TIPS';
      } else if (cls.includes('warn') || cls.includes('caution')) {
        classLabel = 'PERINGATAN';
      }
      const contentCell = el.querySelector<HTMLElement>(':scope > table td.content');
      const bodyNodes = contentCell
        ? Array.from(contentCell.childNodes)
        : Array.from(el.childNodes);
      const body = renderPlainBlocks(bodyNodes, depth).trim();
      const indented = body
        .split('\n')
        .map((line) => (line.trim() ? `  ${line}` : ''))
        .join('\n');
      return `[${classLabel}]\n${indented}`;
    }
  }

  return renderPlainBlocks(el.childNodes, depth);
}

export function htmlToPlainText(html: string): string {
  if (!html.trim()) return '';
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';

  return renderPlainBlocks(root.childNodes)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function convertPageToPlainText(
  page: ExtractedPage,
  extractMode: ExtractMode,
  selectedIds: Set<string>,
): string {
  const selectedSections = page.sections.filter((s) => selectedIds.has(s.id));
  const displayTitle =
    extractMode === 'sections' && selectedSections.length === 1
      ? `${page.title} — ${selectedSections[0].title}`
      : page.title;

  const headerLines = [
    `TITLE: ${displayTitle}`,
    `SOURCE: ${page.source}`,
    `CAPTURED: ${page.capturedAt}`,
  ];
  if (page.lastUpdated) {
    headerLines.push(`LAST UPDATED: ${page.lastUpdated}`);
  }
  if (page.tags.length > 0) {
    headerLines.push(`TAGS: ${page.tags.join(', ')}`);
  }
  headerLines.push('============================================================');

  const bodyParts: string[] = [];
  if (extractMode === 'full') {
    const fullTxt = htmlToPlainText(page.fullHtml);
    if (fullTxt) bodyParts.push(fullTxt);
  } else {
    for (const sec of selectedSections) {
      const secTxt = htmlToPlainText(sec.html);
      if (secTxt) bodyParts.push(secTxt);
    }
  }

  return `${headerLines.join('\n')}\n\n${bodyParts.join('\n\n')}\n`;
}
