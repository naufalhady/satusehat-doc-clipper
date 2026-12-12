import type {
  ExtractedPage,
  ExtractedSection,
  ExtractMode,
  OutputFormat,
} from '@/types/extractor';

export function slugify(input: string, maxLength = 64): string {
  const normalized = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  if (!normalized) return 'document';
  if (normalized.length <= maxLength) return normalized;
  return normalized.slice(0, maxLength).replace(/-+$/, '');
}

export function buildDownloadFilename(
  page: Pick<ExtractedPage, 'title'>,
  extractMode: ExtractMode,
  selectedSections: Array<Pick<ExtractedSection, 'title'>>,
  ext: OutputFormat,
): string {
  const pageSlug = slugify(page.title, 48);

  if (extractMode === 'full' || selectedSections.length === 0) {
    return `${pageSlug}.${ext}`;
  }

  if (selectedSections.length === 1) {
    const secSlug = slugify(selectedSections[0].title, 48);
    if (secSlug && secSlug !== pageSlug) {
      return `${pageSlug}-${secSlug}.${ext}`;
    }
    return `${pageSlug}.${ext}`;
  }

  return `${pageSlug}-${selectedSections.length}-sections.${ext}`;
}
