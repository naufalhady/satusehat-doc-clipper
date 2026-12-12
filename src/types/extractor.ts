export type HeadingLevel = 2 | 3 | 4;
export type SiteMode = 'satusehat' | 'generic';
export type ExtractMode = 'full' | 'sections';
export type OutputFormat = 'md' | 'txt';

export interface SectionOutline {
  id: string;
  index: number;
  anchorId: string;
  title: string;
  level: HeadingLevel;
  charEstimate: number;
  parentId: string | null;
  childIds: string[];
}

export interface PageOutline {
  siteMode: SiteMode;
  title: string;
  source: string;
  lastUpdated: string | null;
  tags: string[];
  totalCharEstimate: number;
  sections: SectionOutline[];
  capturedAt: string;
}

export interface ExtractedSection {
  id: string;
  anchorId: string;
  title: string;
  level: HeadingLevel;
  html: string;
  parentId: string | null;
  childIds: string[];
}

export interface ExtractedPage {
  siteMode: SiteMode;
  title: string;
  source: string;
  lastUpdated: string | null;
  tags: string[];
  fullHtml: string;
  sections: ExtractedSection[];
  capturedAt: string;
}

export interface ExtractedHtmlPayload {
  fullHtml: string;
  sectionHtmlByIndex: Record<number, string>;
}

export type CheckState = 'checked' | 'unchecked' | 'indeterminate';
