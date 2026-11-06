import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type {
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
} from "pdfjs-dist";
import { mediaSrc } from "../vault/api";

type Props = {
  pdfPath: string;
  onClose: () => void;
};

export function PdfPane({ pdfPath, onClose }: Props) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const pdfRef = useRef<PDFDocumentProxy | null>(null);
  const taskRef = useRef<PDFDocumentLoadingTask | null>(null);

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    setError(null);
    setPage(1);
    setPageCount(0);
    pdfRef.current = null;

    void (async () => {
      try {
        const src = await mediaSrc(pdfPath);
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.min.mjs",
          import.meta.url,
        ).toString();
        const task = pdfjs.getDocument({ url: src });
        taskRef.current = task;
        const doc = await task.promise;
        if (cancelled) {
          void task.destroy();
          return;
        }
        pdfRef.current = doc;
        setPageCount(doc.numPages);
        setBusy(false);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
          setBusy(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      pdfRef.current = null;
      const task = taskRef.current;
      taskRef.current = null;
      void task?.destroy();
    };
  }, [pdfPath]);

  useEffect(() => {
    const doc = pdfRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || page < 1 || page > pageCount) return;
    let cancelled = false;
    void (async () => {
      try {
        const pdfPage = await doc.getPage(page);
        if (cancelled) return;
        const viewport = pdfPage.getViewport({ scale: 1.25 });
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await pdfPage.render({ canvas, canvasContext: ctx, viewport }).promise;
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [page, pageCount, pdfPath, busy]);

  return (
    <aside className="pdf-pane" aria-label={t("pdf.paneTitle")}>
      <div className="pdf-pane-toolbar">
        <div className="pdf-pane-title mono" title={pdfPath}>
          {pdfPath.split("/").pop() ?? pdfPath}
        </div>
        <div className="pdf-pane-nav">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={page <= 1 || busy}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            ‹
          </button>
          <span className="muted mono" style={{ fontSize: "0.75rem" }}>
            {pageCount > 0 ? `${page} / ${pageCount}` : "—"}
          </span>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={page >= pageCount || busy}
            onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
          >
            ›
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onClose}
            title={t("pdf.hide")}
          >
            ×
          </button>
        </div>
      </div>
      <p className="muted pdf-pane-hint">{t("pdf.annotateHint")}</p>
      {error && <div className="sync-error">{error}</div>}
      {busy && !error && (
        <p className="muted" style={{ padding: "0.75rem" }}>
          {t("pdf.loading")}
        </p>
      )}
      <div className="pdf-pane-canvas-wrap">
        <canvas ref={canvasRef} className="pdf-pane-canvas" />
      </div>
    </aside>
  );
}
