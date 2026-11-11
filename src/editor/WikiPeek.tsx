/**
 * Wiki link peek (#107): a small read-only preview of the target note when a
 * wiki link in the preview is hovered or keyboard-focused. Nothing runs or
 * unlocks inside it (see `peekMarkdown`).
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { getAppConfig } from "../app/config";
import type { SearchCorpus } from "../search/types";
import { localVault } from "../vault/api";
import { markdownToHtml, rewriteLocalImageSrcs } from "./markdownHtml";
import { peekMarkdown } from "./peekContent";

const OPEN_DELAY_MS = 400;
const CLOSE_DELAY_MS = 180;
export const WIKI_PEEK_PREF_EVENT = "fmn:wiki-peek-pref";

type Target = { path: string; heading: string | null; rect: DOMRect };

let enabledCache: boolean | null = null;
async function loadEnabled(): Promise<boolean> {
  try {
    enabledCache = (await getAppConfig()).wikiPeekEnabled !== false;
  } catch {
    enabledCache = true;
  }
  return enabledCache;
}

type Props = {
  /** Preview root that contains `.wiki-link` spans. */
  rootRef: RefObject<HTMLElement | null>;
  corpus?: SearchCorpus | null;
  onOpenNote?: (path: string) => void;
};

export function WikiPeek({ rootRef, corpus, onOpenNote }: Props) {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(enabledCache ?? true);
  const [target, setTarget] = useState<Target | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const openTimer = useRef(0);
  const closeTimer = useRef(0);
  const popRef = useRef<HTMLDivElement>(null);
  const corpusRef = useRef(corpus);
  corpusRef.current = corpus;

  useEffect(() => {
    const refresh = () => void loadEnabled().then(setEnabled);
    refresh();
    window.addEventListener(WIKI_PEEK_PREF_EVENT, refresh);
    return () => window.removeEventListener(WIKI_PEEK_PREF_EVENT, refresh);
  }, []);

  const close = useCallback(() => {
    window.clearTimeout(openTimer.current);
    window.clearTimeout(closeTimer.current);
    setTarget(null);
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !enabled) return;
    const linkOf = (e: Event): HTMLElement | null => {
      const el = (e.target as HTMLElement | null)?.closest?.(".wiki-link") as HTMLElement | null;
      return el && root.contains(el) ? el : null;
    };
    const schedule = (el: HTMLElement) => {
      const path = el.getAttribute("data-wiki-path");
      if (!path) return;
      window.clearTimeout(closeTimer.current);
      window.clearTimeout(openTimer.current);
      openTimer.current = window.setTimeout(() => {
        setTarget({
          path,
          heading: el.getAttribute("data-wiki-heading"),
          rect: el.getBoundingClientRect(),
        });
      }, OPEN_DELAY_MS);
    };
    const leave = () => {
      window.clearTimeout(openTimer.current);
      closeTimer.current = window.setTimeout(() => setTarget(null), CLOSE_DELAY_MS);
    };
    const onOver = (e: MouseEvent) => {
      const el = linkOf(e);
      if (el) schedule(el);
    };
    const onOut = (e: MouseEvent) => {
      if (linkOf(e)) leave();
    };
    const onFocusIn = (e: FocusEvent) => {
      const el = linkOf(e);
      // Keyboard focus only: a mouse click is about to open the note.
      if (el?.matches(":focus-visible")) schedule(el);
    };
    const onFocusOut = (e: FocusEvent) => {
      if (linkOf(e)) leave();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    root.addEventListener("mouseover", onOver);
    root.addEventListener("mouseout", onOut);
    root.addEventListener("focusin", onFocusIn);
    root.addEventListener("focusout", onFocusOut);
    root.addEventListener("click", close);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    return () => {
      root.removeEventListener("mouseover", onOver);
      root.removeEventListener("mouseout", onOut);
      root.removeEventListener("focusin", onFocusIn);
      root.removeEventListener("focusout", onFocusOut);
      root.removeEventListener("click", close);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      close();
    };
  }, [close, enabled, rootRef]);

  // Load and render the target once a peek opens.
  useEffect(() => {
    setHtml(null);
    setMore(false);
    if (!target) return;
    let alive = true;
    (async () => {
      try {
        const doc = corpusRef.current?.byPath.get(target.path);
        const raw = doc ? doc.lines.join("\n") : await localVault.readNote(target.path);
        const peek = peekMarkdown(raw, target.heading);
        const rendered = await rewriteLocalImageSrcs(await markdownToHtml(peek.markdown || ""));
        if (!alive) return;
        setHtml(rendered);
        setMore(peek.truncated);
      } catch {
        if (alive) setTarget(null);
      }
    })();
    return () => {
      alive = false;
    };
  }, [target]);

  if (!target || !enabled) return null;

  // Below the link when there is room, otherwise above; kept inside the window.
  const width = Math.min(420, window.innerWidth - 24);
  const left = Math.max(12, Math.min(target.rect.left, window.innerWidth - width - 12));
  const below = window.innerHeight - target.rect.bottom > 280 || target.rect.top < 280;
  const style = below
    ? { left, width, top: target.rect.bottom + 6, maxHeight: window.innerHeight - target.rect.bottom - 18 }
    : { left, width, bottom: window.innerHeight - target.rect.top + 6, maxHeight: target.rect.top - 18 };
  const name = target.path.replace(/\.md$/i, "").split("/").pop() ?? target.path;

  return (
    <div
      ref={popRef}
      className="wiki-peek"
      role="tooltip"
      aria-label={t("editor.peekLabel", { name })}
      style={style}
      onMouseEnter={() => window.clearTimeout(closeTimer.current)}
      onMouseLeave={() => {
        closeTimer.current = window.setTimeout(() => setTarget(null), CLOSE_DELAY_MS);
      }}
    >
      <div className="wiki-peek-head">
        <span className="wiki-peek-title">
          {name}
          {target.heading ? ` › ${target.heading}` : ""}
        </span>
        {onOpenNote ? (
          <button
            type="button"
            className="btn btn-ghost wiki-peek-open"
            onClick={() => {
              const path = target.path;
              close();
              onOpenNote(path);
            }}
          >
            {t("editor.peekOpen")}
          </button>
        ) : null}
      </div>
      {html == null ? (
        <p className="muted wiki-peek-body">{t("common.loading")}</p>
      ) : html.trim() ? (
        <div className="wiki-peek-body markdown-preview" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <p className="muted wiki-peek-body">{t("editor.peekEmpty")}</p>
      )}
      {more ? <div className="muted wiki-peek-more">…</div> : null}
    </div>
  );
}
