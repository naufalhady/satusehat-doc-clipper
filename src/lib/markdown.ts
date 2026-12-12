import type {
  ExtractedPage,
  ExtractedSection,
  ExtractMode,
} from '@/types/extractor';

interface CalloutInfo {
  obsidianType: 'important' | 'tip' | 'warning' | 'note';
  label: string;
  bodyNodes: Node[];
}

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

function escapeYamlString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ').trim();
}

function normalizeInlineWhitespace(value: string): string {
  return value.replace(/\u200B/g, '').replace(/[ \t\r\n]+/g, ' ');
}

function escapeTableCell(value: string): string {
  return value
    .replace(/\r?\n+/g, '<br>')
    .replace(/\|/g, '\\|')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectCodeLanguage(preEl: HTMLElement, codeText: string): string {
  const codeEl = preEl.querySelector('code');
  const className = `${preEl.className || ''} ${codeEl?.className || ''}`;
  const langMatch = className.match(/(?:language-|lang-)([a-z0-9_+-]+)/i);
  if (langMatch?.[1]) {
    return langMatch[1].toLowerCase();
  }

  const trimmed = codeText.trim();
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      JSON.parse(trimmed);
      return 'json';
    } catch {
      if (trimmed.includes('"resourceType"') || trimmed.includes('":')) {
        return 'json';
      }
    }
  }

  if (/^(GET|POST|PUT|PATCH|DELETE)\s+\//m.test(trimmed)) {
    return 'http';
  }

  return '';
}

function mapCalloutKeyword(raw: string): {
  obsidianType: 'important' | 'tip' | 'warning' | 'note';
  label: string;
} | null {
  const clean = raw.replace(/[:!]/g, '').trim().toUpperCase();
  if (clean === 'PENTING' || clean === 'IMPORTANT' || clean === 'DANGER') {
    return { obsidianType: 'important', label: clean === 'PENTING' ? 'PENTING' : 'IMPORTANT' };
  }
  if (clean === 'TIPS' || clean === 'TIP') {
    return { obsidianType: 'tip', label: clean === 'TIPS' ? 'TIPS' : 'TIP' };
  }
  if (clean === 'PERINGATAN' || clean === 'WARNING' || clean === 'CAUTION') {
    return { obsidianType: 'warning', label: clean === 'PERINGATAN' ? 'PERINGATAN' : 'WARNING' };
  }
  if (clean === 'CATATAN' || clean === 'NOTE' || clean === 'INFO') {
    return { obsidianType: 'note', label: clean === 'CATATAN' ? 'CATATAN' : 'NOTE' };
  }
  return null;
}

function extractAdmonitionTableNodes(el: HTMLElement): Node[] | null {
  const table = el.querySelector(':scope > table');
  if (!table) return null;

  const contentCell = table.querySelector<HTMLElement>('td.content');
  if (contentCell) {
    return Array.from(contentCell.childNodes);
  }

  const rows = Array.from(table.querySelectorAll('tr'));
  if (rows.length !== 1 || table.querySelector('thead, th')) {
    return null;
  }

  const cells = Array.from(rows[0].children).filter(
    (c) => c.tagName.toLowerCase() === 'td',
  ) as HTMLElement[];
  const bodyCells = cells.filter((cell) => {
    const text = (cell.textContent || '').replace(/\s+/g, ' ').trim();
    return text.length > 0 && !mapCalloutKeyword(text);
  });

  if (bodyCells.length === 0) return null;
  return bodyCells.flatMap((cell) => Array.from(cell.childNodes));
}

function detectCallout(el: HTMLElement): CalloutInfo | null {
  const tag = el.tagName.toLowerCase();
  if (tag !== 'div' && tag !== 'aside' && tag !== 'section') {
    return null;
  }

  const cls = (el.className || '').toLowerCase();
  const hasCalloutClass =
    cls.includes('admonition') ||
    cls.includes('callout') ||
    cls.includes('alert') ||
    cls.includes('custom-block') ||
    cls.includes('notice');

  const elementChildren = Array.from(el.children);
  if (elementChildren.length === 0) return null;

  const firstChild = elementChildren[0] as HTMLElement;
  const firstText = (firstChild.textContent || '').replace(/\s+/g, ' ').trim();
  const mapped = mapCalloutKeyword(firstText);

  if (mapped && firstText.length <= 24) {
    const tableBodyNodes = extractAdmonitionTableNodes(el);
    if (tableBodyNodes) {
      return {
        obsidianType: mapped.obsidianType,
        label: mapped.label,
        bodyNodes: tableBodyNodes,
      };
    }

    const bodyNodes: Node[] = [];
    for (let i = 0; i < el.childNodes.length; i++) {
      const child = el.childNodes[i];
      if (child === firstChild) continue;
      bodyNodes.push(child);
    }
    return {
      obsidianType: mapped.obsidianType,
      label: mapped.label,
      bodyNodes,
    };
  }

  if (hasCalloutClass) {
    let obsidianType: 'important' | 'tip' | 'warning' | 'note' = 'note';
    let label = 'NOTE';
    if (cls.includes('danger') || cls.includes('important') || cls.includes('error')) {
      obsidianType = 'important';
      label = 'PENTING';
    } else if (cls.includes('tip') || cls.includes('success')) {
      obsidianType = 'tip';
      label = 'TIPS';
    } else if (cls.includes('warn') || cls.includes('caution')) {
      obsidianType = 'warning';
      label = 'PERINGATAN';
    }

    const tableBodyNodes = extractAdmonitionTableNodes(el);
    return {
      obsidianType,
      label,
      bodyNodes: tableBodyNodes ?? Array.from(el.childNodes),
    };
  }

  return null;
}

function renderInlineNodes(nodes: NodeListOf<ChildNode> | Node[]): string {
  const parts: string[] = [];
  for (const node of Array.from(nodes)) {
    parts.push(renderInlineNode(node));
  }
  return parts.join('');
}

function escapeMarkdownText(value: string): string {
  // Prevent sequences like `<?>` (FHIR choice types e.g. born<?>) or `<tag>`
  // from being parsed as raw HTML / XML processing instructions in Obsidian.
  return normalizeInlineWhitespace(value).replace(/<(?=[?!/a-zA-Z])/g, '\\<');
}

function renderInlineNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeMarkdownText(node.textContent || '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === 'br') return '\n';

  if (tag === 'code') {
    const raw = (el.textContent || '').replace(/\u200B/g, '');
    if (!raw.trim()) return '';
    const fence = raw.includes('`') ? '``' : '`';
    return `${fence}${raw}${fence}`;
  }

  if (tag === 'strong' || tag === 'b') {
    const inner = renderInlineNodes(el.childNodes).trim();
    return inner ? `**${inner}**` : '';
  }

  if (tag === 'em' || tag === 'i') {
    const inner = renderInlineNodes(el.childNodes).trim();
    return inner ? `*${inner}*` : '';
  }

  if (tag === 'del' || tag === 's') {
    const inner = renderInlineNodes(el.childNodes).trim();
    return inner ? `~~${inner}~~` : '';
  }

  if (tag === 'a') {
    const href = el.getAttribute('href')?.trim() || '';
    const label = renderInlineNodes(el.childNodes).trim();
    if (!label && !href) return '';
    if (!href || href.startsWith('javascript:')) return label;
    return `[${label || href}](${href})`;
  }

  if (tag === 'img') {
    const src = el.getAttribute('src')?.trim() || '';
    const alt = (el.getAttribute('alt') || '').trim();
    if (!src) return '';
    return `![${alt}](${src})`;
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

function renderTableCellContent(cell: HTMLElement, depth: number): string {
  const hasBlocks = Array.from(cell.children).some(
    (c) => !INLINE_TAGS.has(c.tagName.toLowerCase()),
  );
  if (!hasBlocks) {
    return escapeTableCell(renderInlineNodes(cell.childNodes));
  }
  const blockText = renderBlockNodes(cell.childNodes, depth).trim();
  return escapeTableCell(blockText);
}

function renderTable(tableEl: HTMLElement, depth = 0): string {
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
    const blocks = cells
      .map((cell) => renderBlockNodes(cell.childNodes, depth).trim())
      .filter(Boolean);
    return blocks.join('\n\n');
  }

  const matrix: string[][] = [];
  for (const row of rows) {
    const cells = Array.from(row.children).filter(
      (c) => c.tagName.toLowerCase() === 'th' || c.tagName.toLowerCase() === 'td',
    ) as HTMLElement[];
    if (cells.length === 0) continue;
    matrix.push(cells.map((cell) => renderTableCellContent(cell, depth)));
  }

  if (matrix.length === 0) return '';

  const colCount = Math.max(...matrix.map((r) => r.length));
  const normalizeRow = (r: string[]): string[] => {
    const padded = [...r];
    while (padded.length < colCount) padded.push('');
    return padded;
  };

  const header = normalizeRow(matrix[0]);
  const separator = Array(colCount).fill(':---');
  const body = matrix.slice(1).map(normalizeRow);

  const lines = [
    `| ${header.join(' | ')} |`,
    `| ${separator.join(' | ')} |`,
    ...body.map((r) => `| ${r.join(' | ')} |`),
  ];

  const tableMd = lines.join('\n');
  return captionText ? `**${captionText}**\n\n${tableMd}` : tableMd;
}

function renderList(listEl: HTMLElement, depth = 0): string {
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
          const nested = renderList(childEl, depth + 1);
          if (nested) nestedBlocks.push(nested);
          continue;
        }
        if (childTag === 'pre') {
          const codeBlock = renderBlockNode(childEl, depth + 1);
          if (codeBlock) nestedBlocks.push(codeBlock);
          continue;
        }
        if (childTag === 'p') {
          pushParagraph(renderInlineNodes(childEl.childNodes));
          continue;
        }
        if (!INLINE_TAGS.has(childTag)) {
          // Handle Antora wrappers like <div class="ulist"><ul>...</ul></div> or <div class="paragraph"><p>...</p></div>
          const directList = Array.from(childEl.children).find(
            (c) => c.tagName.toLowerCase() === 'ul' || c.tagName.toLowerCase() === 'ol',
          ) as HTMLElement | undefined;
          if (directList && childEl.children.length === 1) {
            const nested = renderList(directList, depth + 1);
            if (nested) nestedBlocks.push(nested);
            continue;
          }
          const rendered = renderBlockNode(childEl, depth + 1);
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

function renderBlockNodes(nodes: NodeListOf<ChildNode> | Node[], depth = 0): string {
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
      if ((node.textContent || '').trim()) {
        inlineBuffer.push(node);
      }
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
    const rendered = renderBlockNode(el, depth);
    if (rendered) {
      blocks.push(rendered);
    }
  }

  flushInline();
  return blocks.join('\n\n');
}

function renderHeading(el: HTMLElement, level: number): string {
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

  const prefix = '#'.repeat(level);
  if (anchorHref && !text.includes('](')) {
    return `${prefix} [${text}](${anchorHref})`;
  }
  return `${prefix} ${text}`;
}

function renderBlockNode(el: HTMLElement, depth = 0): string {
  const tag = el.tagName.toLowerCase();

  if (/^h[1-6]$/.test(tag)) {
    return renderHeading(el, Number(tag.slice(1)));
  }

  if (tag === 'p') {
    return renderInlineNodes(el.childNodes).trim();
  }

  if (tag === 'hr') {
    return '---';
  }

  if (tag === 'pre') {
    const codeEl = el.querySelector('code');
    const rawCode = (codeEl ? codeEl.textContent : el.textContent) || '';
    const cleanedCode = rawCode.replace(/^\n+|\n+$/g, '');
    if (!cleanedCode) return '';
    const lang = detectCodeLanguage(el, cleanedCode);
    const fence = cleanedCode.includes('```') ? '````' : '```';
    return `${fence}${lang}\n${cleanedCode}\n${fence}`;
  }

  if (tag === 'ul' || tag === 'ol') {
    return renderList(el, depth);
  }

  if (tag === 'summary') {
    const text = renderInlineNodes(el.childNodes).trim();
    if (!text || text.toLowerCase() === 'details') return '';
    return `**${text}**`;
  }

  if (tag === 'table') {
    return renderTable(el, depth);
  }

  if (tag === 'blockquote') {
    const inner = renderBlockNodes(el.childNodes, depth).trim();
    if (!inner) return '';
    return inner
      .split('\n')
      .map((line) => (line.trim() ? `> ${line}` : '>'))
      .join('\n');
  }

  const callout = detectCallout(el);
  if (callout) {
    const body = renderBlockNodes(callout.bodyNodes, depth).trim();
    if (!body) return `> [!${callout.obsidianType}] ${callout.label}`;
    const quotedBody = body
      .split('\n')
      .map((line) => (line.trim() ? `> ${line}` : '>'))
      .join('\n');
    return `> [!${callout.obsidianType}] ${callout.label}\n${quotedBody}`;
  }

  return renderBlockNodes(el.childNodes, depth);
}

export function htmlToMarkdown(html: string): string {
  if (!html.trim()) return '';
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';

  return renderBlockNodes(root.childNodes)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function buildObsidianFrontmatter(
  page: ExtractedPage,
  selectedSections: ExtractedSection[],
  extractMode: ExtractMode,
): string {
  const displayTitle =
    extractMode === 'sections' && selectedSections.length === 1
      ? `${page.title} — ${selectedSections[0].title}`
      : page.title;

  const lines: string[] = [
    '---',
    `title: "${escapeYamlString(displayTitle)}"`,
    `source: "${escapeYamlString(page.source)}"`,
    `captured: "${escapeYamlString(page.capturedAt)}"`,
  ];

  if (page.lastUpdated) {
    lines.push(`last_updated: "${escapeYamlString(page.lastUpdated)}"`);
  }

  if (page.tags.length > 0) {
    lines.push('tags:');
    for (const tag of page.tags) {
      lines.push(`  - ${tag}`);
    }
  }

  lines.push('---');
  return lines.join('\n');
}

export function convertPageToMarkdown(
  page: ExtractedPage,
  extractMode: ExtractMode,
  selectedIds: Set<string>,
): string {
  const selectedSections = page.sections.filter((s) => selectedIds.has(s.id));
  const frontmatter = buildObsidianFrontmatter(page, selectedSections, extractMode);

  const bodyParts: string[] = [`# ${page.title}`];

  if (extractMode === 'full') {
    const fullMd = htmlToMarkdown(page.fullHtml);
    if (fullMd) bodyParts.push(fullMd);
  } else {
    for (const sec of selectedSections) {
      const secMd = htmlToMarkdown(sec.html);
      if (secMd) bodyParts.push(secMd);
    }
  }

  return `${frontmatter}\n\n${bodyParts.join('\n\n')}\n`;
}
