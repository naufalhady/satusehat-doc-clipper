import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Globe,
  Loader2,
  Moon,
  RefreshCw,
  Sun,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { extractPageOutline, extractSelectedHtml } from '@/content/extractor';
import { convertPageToMarkdown } from '@/lib/markdown';
import { convertPageToPlainText } from '@/lib/plaintext';
import { buildDescendantsMap, toggleSectionInTree } from '@/lib/section-tree';
import { buildDownloadFilename } from '@/lib/slug';
import { PreviewTab } from '@/sidepanel/components/PreviewTab';
import { SectionsTab } from '@/sidepanel/components/SectionsTab';
import type {
  ExtractedHtmlPayload,
  ExtractedPage,
  ExtractMode,
  OutputFormat,
  PageOutline,
} from '@/types/extractor';

type ThemeMode = 'light' | 'dark';

const THEME_STORAGE_KEY = 'satusehat_clipper_theme';

function isRestrictedUrl(url: string): boolean {
  return (
    url.startsWith('chrome://') ||
    url.startsWith('chrome-extension://') ||
    url.startsWith('edge://') ||
    url.startsWith('brave://') ||
    url.startsWith('about:') ||
    url.startsWith('devtools://') ||
    url.startsWith('view-source:')
  );
}

function getBaseUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}${parsed.search}`;
  } catch {
    return url;
  }
}

function getHostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '-';
  }
}

function formatNumber(n: number): string {
  return n.toLocaleString('id-ID');
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [activeTab, setActiveTab] = useState<string>('sections');
  const [format, setFormat] = useState<OutputFormat>('md');
  const [extractMode, setExtractMode] = useState<ExtractMode>('sections');

  const [outline, setOutline] = useState<PageOutline | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loadingOutline, setLoadingOutline] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Lazy Stage 2 output state
  const [previewText, setPreviewText] = useState<string>('');
  const [previewKey, setPreviewKey] = useState<string>('');
  const [generatingOutput, setGeneratingOutput] = useState<boolean>(false);
  const [outputError, setOutputError] = useState<string | null>(null);

  const [copied, setCopied] = useState<boolean>(false);
  const [downloaded, setDownloaded] = useState<boolean>(false);

  const activeTabIdRef = useRef<number | null>(null);
  const lastBaseUrlRef = useRef<string>('');
  const copyTimerRef = useRef<number | null>(null);
  const downloadTimerRef = useRef<number | null>(null);

  // Cleanup any active feedback timers on unmount
  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      if (downloadTimerRef.current !== null) {
        window.clearTimeout(downloadTimerRef.current);
      }
    };
  }, []);

  // Load saved theme with cancellation guard
  useEffect(() => {
    let cancelled = false;

    async function loadTheme() {
      try {
        if (typeof chrome !== 'undefined' && chrome.storage?.local) {
          const result = await chrome.storage.local.get(THEME_STORAGE_KEY);
          const saved = result[THEME_STORAGE_KEY] as ThemeMode | undefined;
          if (!cancelled && (saved === 'light' || saved === 'dark')) {
            setTheme(saved);
            return;
          }
        }
      } catch {
        // Ignore storage errors outside extension runtime
      }
      if (!cancelled) {
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        setTheme(prefersDark ? 'dark' : 'light');
      }
    }

    void loadTheme();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  async function toggleTheme() {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        await chrome.storage.local.set({ [THEME_STORAGE_KEY]: next });
      }
    } catch {
      // Ignore storage errors outside extension runtime
    }
  }

  // STAGE 1: Ultra-lightweight outline scan (<5ms, zero HTML cloning)
  const scanActiveTabOutline = useCallback(async (force = false) => {
    try {
      if (
        typeof chrome === 'undefined' ||
        !chrome.tabs?.query ||
        !chrome.scripting?.executeScript
      ) {
        setErrorMsg('Extension API tidak tersedia di lingkungan ini.');
        setOutline(null);
        return;
      }

      const [currentTab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });

      if (!currentTab?.id || !currentTab.url) {
        setErrorMsg('Tidak ada tab aktif yang bisa dibaca.');
        setOutline(null);
        return;
      }

      if (isRestrictedUrl(currentTab.url)) {
        lastBaseUrlRef.current = '';
        activeTabIdRef.current = null;
        setErrorMsg(
          'Halaman internal browser tidak dapat diekstrak. Buka halaman dokumentasi SATUSEHAT atau web lain.',
        );
        setOutline(null);
        setPreviewText('');
        setPreviewKey('');
        return;
      }

      const baseUrl = getBaseUrl(currentTab.url);
      if (
        !force &&
        activeTabIdRef.current === currentTab.id &&
        lastBaseUrlRef.current === baseUrl
      ) {
        // Same page (only #hash changed) — skip re-extraction
        return;
      }

      setLoadingOutline(true);
      setErrorMsg(null);
      setOutputError(null);
      setCopied(false);
      setDownloaded(false);

      const results = await chrome.scripting.executeScript({
        target: { tabId: currentTab.id },
        func: extractPageOutline,
      });

      const scanned = results?.[0]?.result as PageOutline | undefined;
      if (!scanned) {
        setErrorMsg('Gagal membaca konten halaman. Coba klik Refresh.');
        setOutline(null);
        return;
      }

      activeTabIdRef.current = currentTab.id;
      lastBaseUrlRef.current = baseUrl;
      setOutline(scanned);
      setSearchQuery('');
      setPreviewText('');
      setPreviewKey('');

      if (scanned.sections.length > 0) {
        setSelectedIds(new Set(scanned.sections.map((s) => s.id)));
      } else {
        setSelectedIds(new Set());
        setExtractMode('full');
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Gagal mengekstrak konten halaman.';
      setErrorMsg(`Tidak dapat mengakses halaman ini (${message}).`);
      setOutline(null);
    } finally {
      setLoadingOutline(false);
    }
  }, []);

  // Initial scan + auto-refresh on tab switch / URL change
  useEffect(() => {
    void scanActiveTabOutline(true);

    if (typeof chrome === 'undefined' || !chrome.tabs) return;

    const handleActivated = () => {
      void scanActiveTabOutline(false);
    };

    const handleUpdated = (
      _tabId: number,
      changeInfo: chrome.tabs.TabChangeInfo,
      tab: chrome.tabs.Tab,
    ) => {
      if (!tab.active) return;
      if (changeInfo.status === 'complete' || changeInfo.url) {
        void scanActiveTabOutline(false);
      }
    };

    chrome.tabs.onActivated.addListener(handleActivated);
    chrome.tabs.onUpdated.addListener(handleUpdated);

    return () => {
      chrome.tabs.onActivated.removeListener(handleActivated);
      chrome.tabs.onUpdated.removeListener(handleUpdated);
    };
  }, [scanActiveTabOutline]);

  // Precomputed O(1) tree descendants map
  const descendantsMap = useMemo(
    () => buildDescendantsMap(outline?.sections ?? []),
    [outline],
  );

  const filteredSections = useMemo(() => {
    if (!outline) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return outline.sections;
    return outline.sections.filter((sec) => sec.title.toLowerCase().includes(q));
  }, [outline, searchQuery]);

  const selectedSections = useMemo(() => {
    if (!outline) return [];
    return outline.sections.filter((s) => selectedIds.has(s.id));
  }, [outline, selectedIds]);

  const hasOutput = useMemo(() => {
    if (!outline) return false;
    return extractMode === 'full' || selectedSections.length > 0;
  }, [outline, extractMode, selectedSections.length]);

  const currentSelectionKey = useMemo(() => {
    if (!outline || !hasOutput) return '';
    const indicesKey =
      extractMode === 'full'
        ? 'full'
        : selectedSections.map((s) => s.index).join(',');
    return `${lastBaseUrlRef.current}|${format}|${extractMode}|${indicesKey}`;
  }, [outline, hasOutput, format, extractMode, selectedSections]);

  // Fast character/token estimate (exact if preview matches current selection)
  const { displayChars, displayTokens, isExactStats } = useMemo(() => {
    if (!outline || !hasOutput) {
      return { displayChars: 0, displayTokens: 0, isExactStats: true };
    }
    if (previewKey === currentSelectionKey && previewText.length > 0) {
      return {
        displayChars: previewText.length,
        displayTokens: Math.ceil(previewText.length / 4),
        isExactStats: true,
      };
    }
    const estChars =
      extractMode === 'full'
        ? outline.totalCharEstimate
        : selectedSections.reduce((sum, s) => sum + s.charEstimate, 0);
    return {
      displayChars: estChars,
      displayTokens: Math.ceil(estChars / 4),
      isExactStats: false,
    };
  }, [
    outline,
    hasOutput,
    previewKey,
    currentSelectionKey,
    previewText,
    extractMode,
    selectedSections,
  ]);

  const downloadFilename = useMemo(() => {
    if (!outline) return `document.${format}`;
    return buildDownloadFilename(outline, extractMode, selectedSections, format);
  }, [outline, extractMode, selectedSections, format]);

  // STAGE 2: Lazy on-demand extraction & conversion ONLY for Preview / Copy / Download
  const generateOutputOnDemand = useCallback(async (): Promise<string> => {
    if (!outline || !hasOutput || !activeTabIdRef.current) return '';

    if (previewKey === currentSelectionKey && previewText) {
      return previewText;
    }

    setGeneratingOutput(true);
    setOutputError(null);
    try {
      const selectedIndices =
        extractMode === 'full' ? [] : selectedSections.map((s) => s.index);

      const results = await chrome.scripting.executeScript({
        target: { tabId: activeTabIdRef.current },
        func: extractSelectedHtml,
        args: [extractMode, selectedIndices],
      });

      const payload = results?.[0]?.result as ExtractedHtmlPayload | undefined;
      if (!payload) {
        setOutputError('Konten halaman tidak dapat dibaca. Coba klik Refresh.');
        return '';
      }

      const pageForConvert: ExtractedPage = {
        siteMode: outline.siteMode,
        title: outline.title,
        source: outline.source,
        lastUpdated: outline.lastUpdated,
        tags: outline.tags,
        fullHtml: payload.fullHtml,
        sections: selectedSections.map((sec) => ({
          id: sec.id,
          anchorId: sec.anchorId,
          title: sec.title,
          level: sec.level,
          html: payload.sectionHtmlByIndex[sec.index] ?? '',
          parentId: sec.parentId,
          childIds: sec.childIds,
        })),
        capturedAt: outline.capturedAt,
      };

      const converted =
        format === 'md'
          ? convertPageToMarkdown(pageForConvert, extractMode, selectedIds)
          : convertPageToPlainText(pageForConvert, extractMode, selectedIds);

      setPreviewText(converted);
      setPreviewKey(currentSelectionKey);
      return converted;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Gagal mengekstrak konten.';
      console.error('[SATUSEHAT Doc Clipper] Stage 2 extraction failed:', error);
      setOutputError(`Gagal mengekstrak konten (${message}).`);
      return '';
    } finally {
      setGeneratingOutput(false);
    }
  }, [
    outline,
    hasOutput,
    previewKey,
    currentSelectionKey,
    previewText,
    extractMode,
    selectedSections,
    format,
    selectedIds,
  ]);

  // Run Stage 2 automatically only when viewing Preview tab
  useEffect(() => {
    if (activeTab === 'preview' && hasOutput && previewKey !== currentSelectionKey) {
      void generateOutputOnDemand();
    }
  }, [activeTab, hasOutput, previewKey, currentSelectionKey, generateOutputOnDemand]);

  function handleToggleSection(sectionId: string, nextChecked: boolean) {
    if (!outline) return;
    setSelectedIds((prev) =>
      toggleSectionInTree(
        outline.sections,
        prev,
        sectionId,
        nextChecked,
        descendantsMap,
      ),
    );
  }

  function handleSelectAll() {
    if (!outline) return;
    setSelectedIds(new Set(outline.sections.map((s) => s.id)));
  }

  function handleClearAll() {
    setSelectedIds(new Set());
  }

  async function handleCopy() {
    const text = await generateOutputOnDemand();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 1800);
  }

  async function handleDownload() {
    const text = await generateOutputOnDemand();
    if (!text) return;
    const mimeType =
      format === 'md'
        ? 'text/markdown;charset=utf-8'
        : 'text/plain;charset=utf-8';
    const blob = new Blob([text], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = downloadFilename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);

    setDownloaded(true);
    if (downloadTimerRef.current !== null) {
      window.clearTimeout(downloadTimerRef.current);
    }
    downloadTimerRef.current = window.setTimeout(() => {
      setDownloaded(false);
      downloadTimerRef.current = null;
    }, 1500);
  }

  const totalSections = outline?.sections.length ?? 0;

  return (
    <div className="flex h-full flex-col bg-background text-foreground">
      {/* Header Bar */}
      <header className="flex items-center justify-between border-b px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-emerald-600 text-xs font-bold text-white shadow-sm">
            S
          </div>
          <h1 className="truncate text-xs font-semibold tracking-tight">
            SATUSEHAT Clipper
          </h1>
        </div>

        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => void scanActiveTabOutline(true)}
            disabled={loadingOutline}
            title="Refresh & scan ulang halaman aktif"
            aria-label="Refresh halaman aktif"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingOutline ? 'animate-spin' : ''}`}
            />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => void toggleTheme()}
            title={theme === 'dark' ? 'Beralih ke Light Mode' : 'Beralih ke Dark Mode'}
            aria-label="Toggle tema Light/Dark"
          >
            {theme === 'dark' ? (
              <Sun className="h-3.5 w-3.5" />
            ) : (
              <Moon className="h-3.5 w-3.5" />
            )}
          </Button>
        </div>
      </header>

      {/* Active Page Card */}
      <section className="border-b bg-muted/30 px-3 py-2">
        <div className="flex items-start gap-2">
          <Globe className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium">
              {loadingOutline
                ? 'Membaca halaman aktif...'
                : outline?.title ?? 'Tidak ada halaman aktif'}
            </p>
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <span className="truncate">
                {outline ? getHostname(outline.source) : 'Buka halaman dokumentasi'}
              </span>
              {outline?.lastUpdated && (
                <>
                  <span>·</span>
                  <span className="shrink-0">{outline.lastUpdated}</span>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Tabs */}
      <main className="flex flex-1 flex-col overflow-hidden px-3 pt-2.5">
        <Tabs
          value={activeTab}
          onValueChange={setActiveTab}
          className="flex flex-1 flex-col overflow-hidden"
        >
          <TabsList className="w-full">
            <TabsTrigger value="sections">
              Sections{totalSections > 0 ? ` (${totalSections})` : ''}
            </TabsTrigger>
            <TabsTrigger value="preview">Preview</TabsTrigger>
          </TabsList>

          <TabsContent
            value="sections"
            className="flex flex-1 flex-col overflow-hidden"
          >
            <SectionsTab
              outline={outline}
              errorMsg={errorMsg}
              extractMode={extractMode}
              onExtractModeChange={setExtractMode}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              filteredSections={filteredSections}
              selectedIds={selectedIds}
              descendantsMap={descendantsMap}
              onToggleSection={handleToggleSection}
              onSelectAll={handleSelectAll}
              onClearAll={handleClearAll}
            />
          </TabsContent>

          <TabsContent
            value="preview"
            className="flex flex-1 flex-col overflow-hidden"
          >
            <PreviewTab
              hasOutput={hasOutput}
              generatingOutput={generatingOutput}
              outputError={outputError}
              format={format}
              downloadFilename={downloadFilename}
              previewText={previewText}
            />
          </TabsContent>
        </Tabs>
      </main>

      {/* Sticky Footer Action Bar */}
      <footer className="mt-2 border-t bg-card px-3 py-2.5">
        {outputError && activeTab !== 'preview' && (
          <p className="mb-2 truncate text-[11px] text-destructive" title={outputError}>
            {outputError}
          </p>
        )}

        <div className="mb-2 flex items-center justify-between gap-2">
          <SegmentedToggle
            size="sm"
            value={format}
            onValueChange={setFormat}
            options={[
              { value: 'md', label: '.md' },
              { value: 'txt', label: '.txt' },
            ]}
          />

          <span className="text-[11px] tabular-nums text-muted-foreground">
            {isExactStats ? '' : '~'}
            {formatNumber(displayChars)} chars · ~{formatNumber(displayTokens)} tokens
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="default"
            disabled={!hasOutput || generatingOutput}
            onClick={() => void handleCopy()}
          >
            {generatingOutput ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Processing...
              </>
            ) : copied ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy .{format}
              </>
            )}
          </Button>
          <Button
            variant="outline"
            disabled={!hasOutput || generatingOutput}
            onClick={() => void handleDownload()}
          >
            {downloaded ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Saved!
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                Download
              </>
            )}
          </Button>
        </div>
      </footer>
    </div>
  );
}
