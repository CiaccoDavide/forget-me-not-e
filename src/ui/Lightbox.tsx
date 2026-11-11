import { t } from "../i18n";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { Modal } from "./Modal";
import {
  panLightbox,
  resetLightboxView,
  zoomLightboxAt,
  type LightboxView,
} from "./lightboxZoom";

export type LightboxSlide =
  | {
      kind: "image";
      src: string;
      alt: string;
      mediaPath?: string | null;
    }
  | {
      kind: "svg";
      svg: string;
      alt: string;
    };

type Props = {
  open: boolean;
  slides: LightboxSlide[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  onReveal?: (mediaPath: string) => void;
  onOpenLibrary?: (mediaPath: string) => void;
};

export function Lightbox({
  open,
  slides,
  index,
  onIndexChange,
  onClose,
  onReveal,
  onOpenLibrary,
}: Props) {
  const [view, setView] = useState<LightboxView>(resetLightboxView);
  const [msg, setMsg] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
  } | null>(null);
  const reduceMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const slide = slides[index] ?? null;
  const mediaPath =
    slide?.kind === "image" ? slide.mediaPath ?? null : null;

  useEffect(() => {
    if (!open) return;
    setView(resetLightboxView());
    setMsg(null);
  }, [open, index]);

  const go = useCallback(
    (delta: number) => {
      if (slides.length === 0) return;
      const next = (index + delta + slides.length) % slides.length;
      onIndexChange(next);
    },
    [index, onIndexChange, slides.length],
  );

  const onWheel = (e: ReactWheelEvent) => {
    e.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const ox = e.clientX - (rect.left + rect.width / 2);
    const oy = e.clientY - (rect.top + rect.height / 2);
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    setView((v) => zoomLightboxAt(v, factor, ox, oy));
  };

  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    dragRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    setView((v) => panLightbox(v, dx, dy));
  };

  const onPointerUp = (e: ReactPointerEvent) => {
    if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null;
  };

  const copyCurrent = async () => {
    if (!slide) return;
    try {
      if (slide.kind === "svg") {
        await navigator.clipboard.writeText(slide.svg);
        setMsg(t("lightbox.copiedSvg"));
        return;
      }
      const res = await fetch(slide.src);
      const blob = await res.blob();
      if (typeof ClipboardItem !== "undefined") {
        await navigator.clipboard.write([
          new ClipboardItem({ [blob.type || "image/png"]: blob }),
        ]);
      } else {
        await navigator.clipboard.writeText(slide.src);
      }
      setMsg(t("lightbox.copiedImage"));
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    }
  };

  if (!open || !slide) return null;

  const transform = `translate(${view.tx}px, ${view.ty}px) scale(${view.scale})`;
  const transition = reduceMotion ? undefined : "transform 80ms ease-out";

  return (
    <Modal
      open={open}
      onClose={onClose}
      label={t("lightbox.title")}
      closeOnBackdrop
      className="lightbox-modal"
    >
      <div
        className="lightbox"
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") {
            e.preventDefault();
            go(-1);
          } else if (e.key === "ArrowRight") {
            e.preventDefault();
            go(1);
          } else if (e.key === "+" || e.key === "=") {
            e.preventDefault();
            setView((v) => zoomLightboxAt(v, 1.2));
          } else if (e.key === "-" || e.key === "_") {
            e.preventDefault();
            setView((v) => zoomLightboxAt(v, 1 / 1.2));
          } else if (e.key === "0") {
            e.preventDefault();
            setView(resetLightboxView());
          }
        }}
      >
        <div className="lightbox-toolbar">
          <span className="lightbox-caption">
            {slide.alt || t("lightbox.untitled")}
            {slides.length > 1
              ? ` · ${index + 1}/${slides.length}`
              : ""}
          </span>
          <div className="lightbox-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setView((v) => zoomLightboxAt(v, 1.2))}
            >
              {t("lightbox.zoomIn")}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setView((v) => zoomLightboxAt(v, 1 / 1.2))}
            >
              {t("lightbox.zoomOut")}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setView(resetLightboxView())}
            >
              {t("lightbox.resetZoom")}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => void copyCurrent()}>
              {slide.kind === "svg"
                ? t("lightbox.copySvg")
                : t("lightbox.copyImage")}
            </button>
            {mediaPath && onReveal && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => onReveal(mediaPath)}
              >
                {t("lightbox.reveal")}
              </button>
            )}
            {mediaPath && onOpenLibrary && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => onOpenLibrary(mediaPath)}
              >
                {t("lightbox.openLibrary")}
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              {t("common.close")}
            </button>
          </div>
        </div>
        {msg && <div className="lightbox-msg muted">{msg}</div>}
        <div
          ref={stageRef}
          className="lightbox-stage"
          onWheel={onWheel}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div
            className="lightbox-transform"
            style={{ transform, transition }}
          >
            {slide.kind === "image" ? (
              <img src={slide.src} alt={slide.alt} draggable={false} />
            ) : (
              <div
                className="lightbox-svg"
                dangerouslySetInnerHTML={{ __html: slide.svg }}
              />
            )}
          </div>
        </div>
        {slides.length > 1 && (
          <div className="lightbox-nav">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => go(-1)}
              aria-label={t("lightbox.prev")}
            >
              ←
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => go(1)}
              aria-label={t("lightbox.next")}
            >
              →
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Collect lightbox slides from a preview root (images + Mermaid SVGs). */
export function collectLightboxSlides(root: ParentNode): LightboxSlide[] {
  const slides: LightboxSlide[] = [];
  const seen = new Set<Element>();
  for (const el of Array.from(
    root.querySelectorAll("[data-lightbox], .preview-lightbox-target"),
  )) {
    if (seen.has(el)) continue;
    seen.add(el);
    if (el instanceof HTMLImageElement) {
      const src = el.currentSrc || el.src;
      if (!src) continue;
      slides.push({
        kind: "image",
        src,
        alt: el.alt || "",
        mediaPath: el.getAttribute("data-media-path"),
      });
      continue;
    }
    const svg = el.querySelector("svg");
    if (svg) {
      slides.push({
        kind: "svg",
        svg: svg.outerHTML,
        alt: el.getAttribute("aria-label") || "Diagram",
      });
    }
  }
  return slides;
}

export function slideIndexForTarget(
  slides: LightboxSlide[],
  target: Element,
): number {
  if (target instanceof HTMLImageElement) {
    const src = target.currentSrc || target.src;
    const path = target.getAttribute("data-media-path");
    const i = slides.findIndex(
      (s) =>
        s.kind === "image" &&
        (s.src === src || (path != null && s.mediaPath === path)),
    );
    return i >= 0 ? i : 0;
  }
  const svg = target.closest(".md-mermaid")?.querySelector("svg");
  if (svg) {
    const html = svg.outerHTML;
    const i = slides.findIndex((s) => s.kind === "svg" && s.svg === html);
    return i >= 0 ? i : 0;
  }
  return 0;
}
