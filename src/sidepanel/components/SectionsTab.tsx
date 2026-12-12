import {
  AlertCircle,
  FileText,
  Layers,
  RefreshCw,
  Search,
  Tag,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { getSectionCheckState } from '@/lib/section-tree';
import type {
  ExtractMode,
  HeadingLevel,
  PageOutline,
  SectionOutline,
} from '@/types/extractor';

interface SectionsTabProps {
  outline: PageOutline | null;
  errorMsg: string | null;
  extractMode: ExtractMode;
  onExtractModeChange: (mode: ExtractMode) => void;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  filteredSections: SectionOutline[];
  selectedIds: Set<string>;
  descendantsMap: Map<string, string[]>;
  onToggleSection: (sectionId: string, nextChecked: boolean) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
}

function getLevelIndentClass(level: HeadingLevel): string {
  if (level === 2) return 'pl-2';
  if (level === 3) return 'pl-6';
  return 'pl-10';
}

export function SectionsTab({
  outline,
  errorMsg,
  extractMode,
  onExtractModeChange,
  searchQuery,
  onSearchQueryChange,
  filteredSections,
  selectedIds,
  descendantsMap,
  onToggleSection,
  onSelectAll,
  onClearAll,
}: SectionsTabProps) {
  if (errorMsg) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center rounded-md border border-dashed p-5 text-center">
        <AlertCircle className="mb-2 h-6 w-6 text-muted-foreground" />
        <p className="text-xs font-medium">Halaman Tidak Didukung</p>
        <p className="mt-1 text-[11px] text-muted-foreground">{errorMsg}</p>
      </div>
    );
  }

  if (!outline) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center rounded-md border border-dashed p-5 text-center">
        <RefreshCw className="mb-2 h-5 w-5 animate-spin text-muted-foreground" />
        <p className="text-xs text-muted-foreground">Memindai outline halaman...</p>
      </div>
    );
  }

  const totalSections = outline.sections.length;
  const selectedCount = selectedIds.size;

  return (
    <>
      {/* Extract Mode Toggle: Full Page vs Select Sections */}
      <div className="mb-2">
        <SegmentedToggle
          fullWidth
          value={extractMode}
          onValueChange={onExtractModeChange}
          options={[
            { value: 'full', label: 'Full Page' },
            {
              value: 'sections',
              label: 'Select Sections',
              disabled: totalSections === 0,
            },
          ]}
        />
      </div>

      {extractMode === 'full' ? (
        <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto rounded-md border bg-card p-3">
          <div className="flex items-center gap-2 text-xs font-medium">
            <Layers className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>Mode Full Page Aktif</span>
          </div>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Seluruh isi artikel utama halaman ini ({totalSections} section terdeteksi)
            akan diekstrak secara on-demand saat kamu klik Preview, Copy, atau Download.
          </p>
          {outline.tags.length > 0 && (
            <div className="mt-1">
              <div className="mb-1.5 flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                <Tag className="h-3 w-3" />
                <span>Tags Otomatis (Obsidian)</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {outline.tags.map((tag) => (
                  <Badge key={tag} variant="secondary">
                    #{tag}
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-1 flex-col overflow-hidden">
          {/* Search input */}
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Cari section / heading..."
              className="pl-8"
            />
          </div>

          {/* Select All / Clear toolbar */}
          <div className="mb-1.5 flex items-center justify-between text-[11px]">
            <span className="tabular-nums text-muted-foreground">
              {selectedCount} / {totalSections} dipilih
            </span>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-[11px]"
                onClick={onSelectAll}
              >
                Select All
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-[11px]"
                onClick={onClearAll}
              >
                Clear
              </Button>
            </div>
          </div>

          {/* Tree Checklist */}
          <div className="flex-1 overflow-y-auto rounded-md border bg-card">
            {filteredSections.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                <FileText className="mb-1.5 h-5 w-5 text-muted-foreground/70" />
                <p className="text-xs text-muted-foreground">
                  Tidak ada section yang cocok dengan &ldquo;{searchQuery}&rdquo;.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-border/50 py-1">
                {filteredSections.map((sec) => {
                  const checkState = getSectionCheckState(
                    outline.sections,
                    selectedIds,
                    sec.id,
                    descendantsMap,
                  );

                  return (
                    <li
                      key={sec.id}
                      className={`flex items-start gap-2 py-1.5 pr-2.5 transition-colors hover:bg-accent/50 ${getLevelIndentClass(sec.level)}`}
                    >
                      <Checkbox
                        id={sec.id}
                        checked={checkState === 'checked'}
                        indeterminate={checkState === 'indeterminate'}
                        onCheckedChange={(next) => onToggleSection(sec.id, next)}
                        className="mt-0.5"
                        aria-label={sec.title}
                      />
                      <label
                        htmlFor={sec.id}
                        className="flex min-w-0 flex-1 cursor-pointer items-start justify-between gap-1.5 text-xs leading-snug"
                      >
                        <span
                          className={
                            sec.level === 2
                              ? 'font-medium text-foreground'
                              : 'text-foreground/90'
                          }
                        >
                          {sec.title}
                        </span>
                        <span className="shrink-0 rounded bg-muted px-1 py-0.5 font-mono text-[10px] text-muted-foreground">
                          H{sec.level}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </>
  );
}
