import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { splitCanvasBlocks } from "../canvas";
import {
  decryptLockEnvelope,
  isEmptyLockEnvelope,
  splitLockBlocks,
  type LockEnvelope,
} from "../crypto/tmnLock";
import { EVENT_RE, parseEventMatch } from "../events/parse";
import { FOCUS_RE, parseFocusMs } from "../focus/parse";
import {
  bodiesFromCorpus,
  decorateTransclusions,
} from "../meta/transclusion";
import { decorateWikiLinks } from "../meta/wiki";
import type { EventItem } from "../events/types";
import type { VaultIndex } from "../meta/types";
import { CardBlock } from "../cards/CardBlock";
import { splitCardBlocks } from "../cards/parse";
import { QueryBlock } from "../search/QueryBlock";
import { splitQueryBlocks } from "../search/tmnQuery";
import type { SearchCorpus } from "../search/types";
import { ScriptFrame, splitScriptBlocks } from "../scripts";
import type { PreviewSegment } from "../scripts";
import type { TaskItem } from "../tasks/types";
import "../canvas/canvasBoard.css";
import {
  DEFER_RE,
  DUE_RE,
  WAITING_RE,
  dueUrgency,
  formatDueLabel,
  parseDueDate,
} from "../tasks/parse";
import {
  decorateTranscriptTimestamps,
  findSeekAudio,
  seekPreviewAudio,
} from "../audio/transcriptTimestamps";
import { decorateCallouts } from "./callouts";
import { WikiPeek } from "./WikiPeek";
import {
  markLightboxTargets,
  markdownToHtml,
  rewriteLocalImageSrcs,
} from "./markdownHtml";
import { renderMermaidInElement } from "./mermaidRender";
import {
  collectLightboxSlides,
  Lightbox,
  slideIndexForTarget,
  type LightboxSlide,
} from "../ui/Lightbox";
import { absVaultPath, revealPath } from "../app/reveal";
import { getVaultPath } from "../vault/api";
import "katex/dist/katex.min.css";

type NoteRef = { path: string; name: string };

type Props = {
  markdown: string;
  notes?: NoteRef[];
  /** Search corpus — note bodies for `![[transclusion]]`. */
  corpus?: SearchCorpus | null;
  vaultIndex?: VaultIndex | null;
  tasks?: TaskItem[];
  events?: EventItem[];
  onToggleTask?: (taskIndex: number) => void;
  onOpenNote?: (path: string, opts?: { line?: number }) => void;
  /** Create & open a missing `[[wiki]]` target (no silent auto-create). */
  onCreateWiki?: (target: string) => void;
  /** Duration in milliseconds. */
  onStartFocus?: (
    ms: number,
    opts?: { lineIndex?: number | null },
  ) => void;
  onOpenBoard?: () => void;
  /** Spoken sentence highlight for Read aloud (#87). */
  speakHighlight?: { from: number; to: number; text: string } | null;
  /** Open Library focused on a media path (#125). */
  onOpenLibrary?: (mediaPath: string) => void;
};

function decorateTaskMarkers(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let node = walker.nextNode();
  while (node) {
    textNodes.push(node as Text);
    node = walker.nextNode();
  }

  type Hit = {
    index: number;
    length: number;
    raw: string;
    kind: "due" | "waiting" | "defer";
    iso?: string;
    every?: string | null;
    name?: string;
  };

  for (const textNode of textNodes) {
    const value = textNode.nodeValue ?? "";
    if (
      !DUE_RE.test(value) &&
      !WAITING_RE.test(value) &&
      !DEFER_RE.test(value)
    ) {
      continue;
    }

    const hits: Hit[] = [];
    const dueRe = new RegExp(DUE_RE.source, "gi");
    let match: RegExpExecArray | null;
    while ((match = dueRe.exec(value))) {
      hits.push({
        index: match.index,
        length: match[0].length,
        raw: match[0],
        kind: "due",
        iso: match[1].replace("T", " "),
        every: match[2]?.toLowerCase() ?? null,
      });
    }
    const waitRe = new RegExp(WAITING_RE.source, "gi");
    while ((match = waitRe.exec(value))) {
      hits.push({
        index: match.index,
        length: match[0].length,
        raw: match[0],
        kind: "waiting",
        name: match[1].trim(),
      });
    }
    const deferRe = new RegExp(DEFER_RE.source, "gi");
    while ((match = deferRe.exec(value))) {
      hits.push({
        index: match.index,
        length: match[0].length,
        raw: match[0],
        kind: "defer",
        iso: match[1].replace("T", " "),
      });
    }
    hits.sort((a, b) => a.index - b.index);

    const frag = doc.createDocumentFragment();
    let last = 0;
    for (const hit of hits) {
      if (hit.index < last) continue;
      if (hit.index > last) {
        frag.appendChild(doc.createTextNode(value.slice(last, hit.index)));
      }
      const badge = doc.createElement("span");
      badge.title = hit.raw;
      if (hit.kind === "due" && hit.iso) {
        const due = parseDueDate(`@due(${hit.iso})`);
        const urgency = dueUrgency(due, undefined, hit.iso);
        badge.className = `due-badge${urgency ? ` due-${urgency}` : ""}`;
        const repeat =
          hit.every === "day"
            ? " · daily"
            : hit.every === "week"
              ? " · weekly"
              : hit.every === "month"
                ? " · monthly"
                : "";
        badge.textContent = `${formatDueLabel(hit.iso, urgency)}${repeat}`;
      } else if (hit.kind === "waiting") {
        badge.className = "due-badge due-later";
        badge.textContent = `Waiting ${hit.name ?? ""}`.trim();
      } else {
        badge.className = "due-badge due-later";
        badge.textContent = `Defer ${hit.iso ?? ""}`.trim();
      }
      frag.appendChild(badge);
      last = hit.index + hit.length;
    }
    if (last < value.length) {
      frag.appendChild(doc.createTextNode(value.slice(last)));
    }
    textNode.parentNode?.replaceChild(frag, textNode);
  }

  for (const input of Array.from(
    doc.querySelectorAll('input[type="checkbox"]'),
  )) {
    input.removeAttribute("disabled");
  }

  return doc.body.innerHTML;
}

function decorateEventMarkers(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let node = walker.nextNode();
  while (node) {
    textNodes.push(node as Text);
    node = walker.nextNode();
  }

  for (const textNode of textNodes) {
    const value = textNode.nodeValue ?? "";
    if (!EVENT_RE.test(value)) continue;

    const frag = doc.createDocumentFragment();
    let last = 0;
    const re = new RegExp(EVENT_RE.source, "gi");
    let match: RegExpExecArray | null;
    while ((match = re.exec(value))) {
      if (match.index > last) {
        frag.appendChild(doc.createTextNode(value.slice(last, match.index)));
      }
      const parsed = parseEventMatch(match);
      const badge = doc.createElement("span");
      badge.className = "event-badge";
      if (parsed) {
        const when =
          parsed.endTime && parsed.startIso.includes(" ")
            ? `${parsed.startIso}–${parsed.endTime}`
            : parsed.startIso;
        badge.textContent = parsed.title
          ? `Event ${when} · ${parsed.title}`
          : `Event ${when}`;
        badge.title = match[0];
      } else {
        badge.textContent = match[0];
      }
      frag.appendChild(badge);
      last = match.index + match[0].length;
    }
    if (last < value.length) {
      frag.appendChild(doc.createTextNode(value.slice(last)));
    }
    textNode.parentNode?.replaceChild(frag, textNode);
  }

  return doc.body.innerHTML;
}

function decorateFocusMarkers(html: string, startTitle: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let node = walker.nextNode();
  while (node) {
    textNodes.push(node as Text);
    node = walker.nextNode();
  }

  for (const textNode of textNodes) {
    const value = textNode.nodeValue ?? "";
    if (!FOCUS_RE.test(value)) continue;

    const frag = doc.createDocumentFragment();
    let last = 0;
    const re = new RegExp(FOCUS_RE.source, "gi");
    let match: RegExpExecArray | null;
    while ((match = re.exec(value))) {
      if (match.index > last) {
        frag.appendChild(doc.createTextNode(value.slice(last, match.index)));
      }
      const ms = parseFocusMs(match[0]);
      const badge = doc.createElement("button");
      badge.type = "button";
      badge.className = "focus-badge";
      badge.textContent = match[0].replace(/^@/i, "");
      badge.title = startTitle;
      if (ms != null) {
        badge.setAttribute("data-focus-ms", String(ms));
      }
      frag.appendChild(badge);
      last = match.index + match[0].length;
    }
    if (last < value.length) {
      frag.appendChild(doc.createTextNode(value.slice(last)));
    }
    textNode.parentNode?.replaceChild(frag, textNode);
  }

  return doc.body.innerHTML;
}

function notesKey(notes: NoteRef[]): string {
  return notes.map((n) => n.path).join("\0");
}

function MarkdownChunk({
  text,
  notes,
  corpus,
}: {
  text: string;
  notes: NoteRef[];
  corpus?: SearchCorpus | null;
}) {
  const { t } = useTranslation();
  const [html, setHtml] = useState("");
  const notesRef = useRef(notes);
  notesRef.current = notes;
  const corpusRef = useRef(corpus);
  corpusRef.current = corpus;
  const notePaths = notesKey(notes);
  const corpusKey = corpus?.docs.map((d) => d.path).join("\0") ?? "";
  const focusTitle = t("focus.startFocus");
  const txOpen = t("editor.transclusionOpen");
  const txMissing = t("editor.transclusionMissing");
  const txCycle = t("editor.transclusionCycle");
  const txDepth = t("editor.transclusionDepth");

  const chunkRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const raw = await markdownToHtml(text);
      const withMedia = await rewriteLocalImageSrcs(raw);
      const withDue = decorateTaskMarkers(withMedia);
      const withEvents = decorateEventMarkers(withDue);
      const withFocus = decorateFocusMarkers(withEvents, focusTitle);
      const withCallouts = decorateCallouts(withFocus);
      const bodies = corpusRef.current
        ? bodiesFromCorpus(corpusRef.current)
        : new Map<string, string>();
      const withTx = await decorateTransclusions(withCallouts, {
        notes: notesRef.current,
        bodies,
        renderMarkdown: markdownToHtml,
        labels: {
          open: txOpen,
          missing: txMissing,
          cycle: txCycle,
          depth: txDepth,
        },
      });
      const decorated = decorateWikiLinks(withTx, notesRef.current);
      if (!cancelled) {
        setHtml(decorated);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [text, notePaths, corpusKey, focusTitle, txOpen, txMissing, txCycle, txDepth]);

  useEffect(() => {
    const el = chunkRef.current;
    if (!el || !html) return;
    decorateTranscriptTimestamps(el);
    void (async () => {
      await renderMermaidInElement(el);
      markLightboxTargets(el);
    })();
  }, [html]);

  if (!html) return null;
  return (
    <div
      ref={chunkRef}
      className="markdown-chunk"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function LockCard({
  envelope,
}: {
  envelope: LockEnvelope | null;
}) {
  const { t } = useTranslation();
  const [plain, setPlain] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!envelope || isEmptyLockEnvelope(envelope)) {
    return (
      <div className="lock-preview-card">
        <div className="insight-chart-title">{t("lock.title")}</div>
        <p className="muted" style={{ margin: "0.35rem 0 0" }}>
          {t("lock.emptyHint")}
        </p>
      </div>
    );
  }

  if (plain !== null) {
    return (
      <div className="lock-preview-card lock-unlocked">
        <div className="sync-row" style={{ justifyContent: "space-between" }}>
          <div className="insight-chart-title">{t("lock.unlocked")}</div>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setPlain(null)}
          >
            {t("lock.lockAgain")}
          </button>
        </div>
        <pre className="lock-plain">{plain}</pre>
      </div>
    );
  }

  return (
    <div className="lock-preview-card">
      <div className="insight-chart-title">{t("lock.title")}</div>
      <p className="muted" style={{ margin: "0.35rem 0 0.55rem" }}>
        {t("lock.lockedHint")}
      </p>
      {err && <p className="sync-error">{err}</p>}
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy}
        onClick={() => {
          const pass = window.prompt(t("lock.passphrasePrompt"));
          if (!pass) return;
          setBusy(true);
          setErr(null);
          void decryptLockEnvelope(envelope, pass)
            .then((text) => setPlain(text))
            .catch(() => setErr(t("lock.decryptFailed")))
            .finally(() => setBusy(false));
        }}
      >
        {busy ? t("lock.unlocking") : t("lock.unlock")}
      </button>
    </div>
  );
}

export function MarkdownPreview({
  markdown,
  notes = [],
  corpus = null,
  vaultIndex = null,
  tasks = [],
  events = [],
  onToggleTask,
  onOpenNote,
  onCreateWiki,
  onStartFocus,
  onOpenBoard,
  speakHighlight = null,
  onOpenLibrary,
}: Props) {
  const { t } = useTranslation();
  const rootRef = useRef<HTMLDivElement>(null);
  const [lightbox, setLightbox] = useState<{
    slides: LightboxSlide[];
    index: number;
    returnFocus: HTMLElement | null;
  } | null>(null);
  const [deferredMarkdown, setDeferredMarkdown] = useState(markdown);

  const openLightboxFrom = useCallback(
    (target: Element) => {
      const root = rootRef.current;
      if (!root) return;
      markLightboxTargets(root);
      const slides = collectLightboxSlides(root);
      if (slides.length === 0) return;
      const host =
        target.closest("[data-lightbox], .preview-lightbox-target") ?? target;
      setLightbox({
        slides,
        index: slideIndexForTarget(slides, host),
        returnFocus: host instanceof HTMLElement ? host : null,
      });
    },
    [],
  );
  useEffect(() => {
    const id = window.setTimeout(() => setDeferredMarkdown(markdown), 200);
    return () => window.clearTimeout(id);
  }, [markdown]);
  const topSegments = useMemo(
    () => splitCanvasBlocks(deferredMarkdown),
    [deferredMarkdown],
  );

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    for (const el of Array.from(root.querySelectorAll("mark.read-aloud-hl"))) {
      const parent = el.parentNode;
      if (!parent) continue;
      while (el.firstChild) parent.insertBefore(el.firstChild, el);
      parent.removeChild(el);
      parent.normalize();
    }
    const needle = speakHighlight?.text?.trim();
    if (!needle) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      const value = node.nodeValue ?? "";
      const idx = value.indexOf(needle);
      if (idx < 0) {
        node = walker.nextNode();
        continue;
      }
      const textNode = node as Text;
      try {
        const range = document.createRange();
        range.setStart(textNode, idx);
        range.setEnd(textNode, Math.min(idx + needle.length, value.length));
        const mark = document.createElement("mark");
        mark.className = "read-aloud-hl";
        range.surroundContents(mark);
        mark.scrollIntoView({ block: "nearest", inline: "nearest" });
      } catch {
        /* split / nested nodes — skip */
      }
      break;
    }
  }, [speakHighlight, topSegments]);

  const onToggleTaskRef = useRef(onToggleTask);
  const onOpenNoteRef = useRef(onOpenNote);
  const onCreateWikiRef = useRef(onCreateWiki);
  const onStartFocusRef = useRef(onStartFocus);
  onToggleTaskRef.current = onToggleTask;
  onOpenNoteRef.current = onOpenNote;
  onCreateWikiRef.current = onCreateWiki;
  onStartFocusRef.current = onStartFocus;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      const light = target.closest(
        "[data-lightbox], .preview-lightbox-target",
      ) as HTMLElement | null;
      if (light && root.contains(light)) {
        event.preventDefault();
        event.stopPropagation();
        openLightboxFrom(light);
        return;
      }

      const wiki = target.closest(".wiki-link") as HTMLElement | null;
      const openNote = onOpenNoteRef.current;
      if (wiki && root.contains(wiki) && openNote) {
        const path = wiki.getAttribute("data-wiki-path");
        if (path) {
          event.preventDefault();
          event.stopPropagation();
          openNote(path);
          return;
        }
      }

      const missing = target.closest(".wiki-missing") as HTMLElement | null;
      const createWiki = onCreateWikiRef.current;
      if (missing && root.contains(missing) && createWiki) {
        const wikiTarget = missing.getAttribute("data-wiki-target");
        if (wikiTarget) {
          event.preventDefault();
          event.stopPropagation();
          createWiki(wikiTarget);
          return;
        }
      }

      const focusBadge = target.closest(".focus-badge") as HTMLElement | null;
      const startFocus = onStartFocusRef.current;
      if (focusBadge && root.contains(focusBadge) && startFocus) {
        const raw = focusBadge.getAttribute("data-focus-ms");
        const ms = raw ? Number(raw) : NaN;
        if (Number.isFinite(ms) && ms > 0) {
          event.preventDefault();
          event.stopPropagation();
          startFocus(ms);
          return;
        }
      }

      const tsBtn = target.closest(".transcript-ts") as HTMLElement | null;
      if (tsBtn && root.contains(tsBtn)) {
        const raw = tsBtn.getAttribute("data-seek-sec");
        const sec = raw != null ? Number(raw) : NaN;
        if (Number.isFinite(sec) && sec >= 0) {
          event.preventDefault();
          event.stopPropagation();
          const audio = findSeekAudio(tsBtn, root);
          if (audio) seekPreviewAudio(audio, sec);
          return;
        }
      }

      const toggleTask = onToggleTaskRef.current;
      if (!toggleTask) return;
      const checkbox = target.closest(
        'input[type="checkbox"]',
      ) as HTMLInputElement | null;
      if (!checkbox || !root.contains(checkbox)) return;

      event.preventDefault();
      event.stopPropagation();

      const boxes = Array.from(
        root.querySelectorAll('input[type="checkbox"]'),
      );
      const index = boxes.indexOf(checkbox);
      if (index >= 0) toggleTask(index);
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const target = event.target as HTMLElement | null;
      if (!target || !root.contains(target)) return;
      const lightKey = target.closest(
        "[data-lightbox], .preview-lightbox-target",
      );
      if (lightKey) {
        event.preventDefault();
        openLightboxFrom(lightKey);
        return;
      }
      const openNote = onOpenNoteRef.current;
      if (target.classList.contains("wiki-link") && openNote) {
        const path = target.getAttribute("data-wiki-path");
        if (!path) return;
        event.preventDefault();
        openNote(path);
        return;
      }
      const createWiki = onCreateWikiRef.current;
      if (target.classList.contains("wiki-missing") && createWiki) {
        const wikiTarget = target.getAttribute("data-wiki-target");
        if (!wikiTarget) return;
        event.preventDefault();
        createWiki(wikiTarget);
      }
    };

    root.addEventListener("click", onClick);
    root.addEventListener("keydown", onKey);
    return () => {
      root.removeEventListener("click", onClick);
      root.removeEventListener("keydown", onKey);
    };
  }, [topSegments, openLightboxFrom]);

  return (
    <>
    <div ref={rootRef} className="markdown-preview">
      {topSegments.map((top, ti) => {
        if (top.type === "canvas") {
          return (
            <div key={`canvas-${ti}`} className="canvas-preview-card">
              <div>
                <div className="insight-chart-title">{t("canvas.title")}</div>
                <p className="muted" style={{ margin: "0.25rem 0 0" }}>
                  {t("canvas.previewHint")}
                </p>
              </div>
              {onOpenBoard && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={onOpenBoard}
                >
                  {t("canvas.openBoard")}
                </button>
              )}
            </div>
          );
        }
        const lockSegs = splitLockBlocks(top.text);
        return lockSegs.map((lockSeg, li) => {
          if (lockSeg.kind === "lock") {
            return (
              <LockCard
                key={`lock-${ti}-${li}`}
                envelope={lockSeg.envelope}
              />
            );
          }
          const querySegs = splitQueryBlocks(lockSeg.text);
          return querySegs.map((qSeg, qi) => {
            if (qSeg.type === "query") {
              return (
                <QueryBlock
                  key={qSeg.id}
                  query={qSeg.query}
                  corpus={corpus}
                  vaultIndex={vaultIndex}
                  tasks={tasks}
                  events={events}
                  onOpenNote={onOpenNote}
                />
              );
            }
            const cardSegs = splitCardBlocks(qSeg.text);
            return cardSegs.map((cSeg, ci) => {
              if (cSeg.type === "card") {
                return (
                  <CardBlock
                    key={cSeg.id}
                    kind={cSeg.kind}
                    front={cSeg.front}
                    back={cSeg.back}
                    error={cSeg.error}
                  />
                );
              }
              const segments = splitScriptBlocks(cSeg.text);
              return segments.map((seg: PreviewSegment, i) => {
                if (seg.type === "script") {
                  return (
                    <ScriptFrame
                      key={seg.id}
                      kind={seg.kind}
                      code={seg.code}
                      height={seg.height}
                    />
                  );
                }
                return (
                  <MarkdownChunk
                    key={`md-${ti}-${li}-${qi}-${ci}-${i}-${seg.text.length}`}
                    text={seg.text}
                    notes={notes}
                    corpus={corpus}
                  />
                );
              });
            });
          });
        });
      })}
    </div>
    <WikiPeek rootRef={rootRef} corpus={corpus} onOpenNote={onOpenNote} />
    <Lightbox
      open={Boolean(lightbox)}
      slides={lightbox?.slides ?? []}
      index={lightbox?.index ?? 0}
      onIndexChange={(i) =>
        setLightbox((cur) => (cur ? { ...cur, index: i } : cur))
      }
      onClose={() => {
        const focus = lightbox?.returnFocus;
        setLightbox(null);
        window.setTimeout(() => focus?.focus?.(), 0);
      }}
      onReveal={(mediaPath) => {
        void (async () => {
          const vault = await getVaultPath();
          if (!vault) return;
          await revealPath(absVaultPath(vault, mediaPath));
        })();
      }}
      onOpenLibrary={onOpenLibrary}
    />
    </>
  );
}
