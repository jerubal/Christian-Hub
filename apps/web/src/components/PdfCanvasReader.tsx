import { useEffect, useRef, useState } from 'react';
import { ListTree, Loader2 } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ThemeMode } from '@christian-hub/shared';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface TocEntry {
  title: string;
  pageNumber: number | null;
}

interface TextSpan {
  str: string;
  left: number;
  top: number;
  fontSize: number;
  fontFamily: string;
}

interface PdfCanvasReaderProps {
  url: string;
  page: number;
  scalePercent: number;
  theme: ThemeMode;
  onPageChange: (nextPage: number) => void;
  onFallbackNative: () => void;
  onTextSelect?: (text: string) => void;
}

/**
 * True pdf.js canvas reader with selectable text overlay, Light/Sepia/Dark themes,
 * and toggleable Table of Contents outline (FR-LIB-02, FR-LIB-04).
 */
export function PdfCanvasReader({
  url,
  page,
  scalePercent,
  theme,
  onPageChange,
  onFallbackNative,
  onTextSelect,
}: PdfCanvasReaderProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [doc, setDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [toc, setToc] = useState<TocEntry[]>([]);
  const [tocOpen, setTocOpen] = useState(false);
  const [loadingDoc, setLoadingDoc] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [spans, setSpans] = useState<TextSpan[]>([]);
  const [dims, setDims] = useState<{ width: number; height: number }>({ width: 0, height: 0 });

  useEffect(() => {
    let cancelled = false;
    setLoadingDoc(true);
    setError(null);
    setToc([]);
    const loadingTask = pdfjsLib.getDocument({
      url,
      withCredentials: false,
      disableAutoFetch: true,
      disableStream: false,
      rangeChunkSize: 65536,
    });

    void loadingTask.promise
      .then(async (pdfDoc) => {
        if (cancelled) {
          return;
        }
        setDoc(pdfDoc);
        setLoadingDoc(false);
        try {
          const outline = await pdfDoc.getOutline();
          if (outline && outline.length > 0 && !cancelled) {
            const entries: TocEntry[] = [];
            for (const item of outline.slice(0, 40)) {
              let pageNumber: number | null = null;
              if (item.dest) {
                try {
                  const destArr =
                    typeof item.dest === 'string'
                      ? await pdfDoc.getDestination(item.dest)
                      : item.dest;
                  if (Array.isArray(destArr) && destArr[0]) {
                    const pageIdx = await pdfDoc.getPageIndex(destArr[0] as Parameters<typeof pdfDoc.getPageIndex>[0]);
                    pageNumber = pageIdx + 1;
                  }
                } catch {
                  pageNumber = null;
                }
              }
              entries.push({ title: item.title, pageNumber });
            }
            if (!cancelled) setToc(entries);
          }
        } catch {
          // Outline optional
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load PDF in canvas reader.');
        setLoadingDoc(false);
      });

    return () => {
      cancelled = true;
      void loadingTask.destroy();
    };
  }, [url]);

  useEffect(() => {
    if (!doc || !canvasRef.current) return;
    let cancelled = false;
    setRendering(true);
    const clampedPage = Math.max(1, Math.min(doc.numPages, page));
    const scale = Math.max(0.85, Math.min(2.0, scalePercent / 100));

    let renderTask: pdfjsLib.RenderTask | null = null;

    void doc.getPage(clampedPage).then(async (pdfPage) => {
      if (cancelled || !canvasRef.current) return;
      const viewport = pdfPage.getViewport({ scale });
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const canvas = canvasRef.current;
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      setDims({ width: viewport.width, height: viewport.height });

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      renderTask = pdfPage.render({ canvas, canvasContext: ctx, viewport });
      await renderTask.promise;

      try {
        const textContent = await pdfPage.getTextContent();
        if (cancelled) return;
        const nextSpans: TextSpan[] = [];
        for (const item of textContent.items) {
          if (!('str' in item) || !item.str) continue;
          const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
          const fontSize = Math.hypot(tx[0] ?? 0, tx[1] ?? 0);
          nextSpans.push({
            str: item.str,
            left: tx[4] ?? 0,
            top: (tx[5] ?? 0) - fontSize,
            fontSize,
            fontFamily: item.fontName || 'sans-serif',
          });
        }
        setSpans(nextSpans);
      } catch {
        setSpans([]);
      } finally {
        if (!cancelled) setRendering(false);
      }
    }).catch(() => {
      if (!cancelled) setRendering(false);
    });

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [doc, page, scalePercent]);

  const canvasFilterClass =
    theme === 'dark'
      ? 'invert-[0.92] hue-rotate-180 contrast-[1.08]'
      : theme === 'sepia'
        ? 'sepia-[0.35] brightness-[0.98]'
        : '';

  if (loadingDoc) {
    return (
      <div className="flex h-[55vh] flex-col items-center justify-center gap-2 rounded-xl border border-border bg-surface text-xs text-secondary">
        <Loader2 className="h-5 w-5 animate-spin text-accent" />
        <span>Rendering PDF canvas reader…</span>
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="space-y-3 rounded-xl border border-warning/40 bg-warning/10 p-5 text-xs text-warning">
        <p>Canvas PDF viewer could not open this file ({error}). This often happens when cross-origin CORS headers are not yet enabled on Cloudflare R2.</p>
        <button
          type="button"
          onClick={onFallbackNative}
          className="rounded-lg border border-warning px-3 py-1.5 font-semibold"
        >
          Switch to Native Browser PDF Viewer
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {toc.length > 0 && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTocOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium hover:bg-canvas"
          >
            <ListTree className="h-3.5 w-3.5 text-accent" /> Table of Contents ({toc.length})
          </button>
          {rendering && <span className="text-[11px] text-secondary">Rendering page…</span>}
        </div>
      )}

      {tocOpen && toc.length > 0 && (
        <nav aria-label="PDF table of contents" className="max-h-48 overflow-y-auto rounded-lg border border-border bg-surface p-2 text-xs">
          {toc.map((entry, idx) => (
            <button
              key={`${entry.title}-${idx}`}
              type="button"
              disabled={!entry.pageNumber}
              onClick={() => {
                if (entry.pageNumber) {
                  onPageChange(entry.pageNumber);
                  setTocOpen(false);
                }
              }}
              className="flex w-full items-center justify-between rounded px-2 py-1 text-left hover:bg-canvas disabled:opacity-50"
            >
              <span className="truncate">{entry.title}</span>
              {entry.pageNumber && <span className="text-secondary">p.{entry.pageNumber}</span>}
            </button>
          ))}
        </nav>
      )}

      <div
        className="max-h-[68vh] overflow-auto rounded-xl border border-border bg-surface p-3"
        onMouseUp={() => {
          const sel = window.getSelection()?.toString()?.trim();
          if (sel && onTextSelect) onTextSelect(sel);
        }}
      >
        <div className="relative mx-auto" style={{ width: dims.width || undefined, height: dims.height || undefined }}>
          <canvas ref={canvasRef} className={`block rounded shadow-sm ${canvasFilterClass}`} />
          {/* Selectable transparent text layer overlay */}
          <div className="pointer-events-auto absolute inset-0 overflow-hidden select-text">
            {spans.map((s, idx) => (
              <span
                key={idx}
                style={{
                  position: 'absolute',
                  left: `${s.left}px`,
                  top: `${s.top}px`,
                  fontSize: `${Math.max(6, s.fontSize)}px`,
                  fontFamily: s.fontFamily,
                  color: 'transparent',
                  whiteSpace: 'pre',
                  lineHeight: 1,
                }}
              >
                {s.str}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
