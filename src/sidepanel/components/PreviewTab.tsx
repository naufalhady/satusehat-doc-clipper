import { AlertCircle, FileCode2, Loader2 } from 'lucide-react';
import type { OutputFormat } from '@/types/extractor';

interface PreviewTabProps {
  hasOutput: boolean;
  generatingOutput: boolean;
  outputError: string | null;
  format: OutputFormat;
  downloadFilename: string;
  previewText: string;
}

export function PreviewTab({
  hasOutput,
  generatingOutput,
  outputError,
  format,
  downloadFilename,
  previewText,
}: PreviewTabProps) {
  if (outputError) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center rounded-md border border-dashed p-6 text-center">
        <AlertCircle className="mb-2 h-6 w-6 text-destructive" />
        <p className="text-xs font-medium">Gagal Mengonversi Konten</p>
        <p className="mt-1 text-[11px] text-muted-foreground">{outputError}</p>
      </div>
    );
  }

  if (!hasOutput) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center rounded-md border border-dashed p-6 text-center">
        <FileCode2 className="mb-2 h-6 w-6 text-muted-foreground/70" />
        <p className="text-xs font-medium">Belum Ada Konten Terpilih</p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Pilih minimal 1 section pada tab Sections atau gunakan mode Full Page.
        </p>
      </div>
    );
  }

  if (generatingOutput) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center rounded-md border border-dashed p-6 text-center">
        <Loader2 className="mb-2 h-5 w-5 animate-spin text-muted-foreground" />
        <p className="text-xs text-muted-foreground">
          Mengonversi section terpilih ke .{format}...
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden rounded-md border bg-card">
      <div className="flex items-center justify-between border-b bg-muted/40 px-2.5 py-1.5 text-[11px] text-muted-foreground">
        <span className="truncate font-mono">{downloadFilename}</span>
        <span className="shrink-0 uppercase">{format}</span>
      </div>
      <pre className="flex-1 overflow-auto whitespace-pre-wrap break-words p-3 font-mono text-[11px] leading-relaxed text-foreground">
        {previewText}
      </pre>
    </div>
  );
}
