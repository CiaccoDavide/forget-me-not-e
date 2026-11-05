import { useEffect, useMemo, useRef, useState } from "react";
import { decorateWikiLinks } from "../meta/wiki";
import { ScriptFrame, splitScriptBlocks } from "../scripts";
import type { PreviewSegment } from "../scripts";
import {
  DUE_RE,
  dueUrgency,
  formatDueLabel,
  parseDueDate,
} from "../tasks/parse";
import { markdownToHtml, rewriteLocalImageSrcs } from "./markdownHtml";

type NoteRef = { path: string; name: string };

type Props = {
  markdown: string;
  notes?: NoteRef[];
  onToggleTask?: (taskIndex: number) => void;
  onOpenNote?: (path: string) => void;
};

function decorateDueMarkers(html: string): string {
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
    if (!DUE_RE.test(value)) continue;

    const frag = doc.createDocumentFragment();
    let last = 0;
    const re = new RegExp(DUE_RE.source, "gi");
    let match: RegExpExecArray | null;
    while ((match = re.exec(value))) {
      if (match.index > last) {
        frag.appendChild(doc.createTextNode(value.slice(last, match.index)));
      }
      const iso = match[1];
      const due = parseDueDate(`@due(${iso})`);
      const urgency = dueUrgency(due, undefined, iso);
      const badge = doc.createElement("span");
      badge.className = `due-badge${urgency ? ` due-${urgency}` : ""}`;
      badge.textContent = formatDueLabel(iso.replace("T", " "), urgency);
      badge.title = `@due(${iso})`;
      frag.appendChild(badge);
      last = match.index + match[0].length;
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

function MarkdownChunk({
  text,
  notes,
  onReady,
}: {
  text: string;
  notes: NoteRef[];
  onReady?: () => void;
}) {
  const [html, setHtml] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const raw = await markdownToHtml(text);
      const withMedia = await rewriteLocalImageSrcs(raw);
      const withDue = decorateDueMarkers(withMedia);
      const decorated = decorateWikiLinks(withDue, notes);
      if (!cancelled) {
        setHtml(decorated);
        onReady?.();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [text, notes, onReady]);

  if (!html) return null;
  return (
    <div
      className="markdown-chunk"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export function MarkdownPreview({
  markdown,
  notes = [],
  onToggleTask,
  onOpenNote,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [deferredMarkdown, setDeferredMarkdown] = useState(markdown);
  useEffect(() => {
    const id = window.setTimeout(() => setDeferredMarkdown(markdown), 200);
    return () => window.clearTimeout(id);
  }, [markdown]);
  const segments = useMemo(
    () => splitScriptBlocks(deferredMarkdown),
    [deferredMarkdown],
  );
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      const wiki = target.closest(".wiki-link") as HTMLElement | null;
      if (wiki && root.contains(wiki) && onOpenNote) {
        const path = wiki.getAttribute("data-wiki-path");
        if (path) {
          event.preventDefault();
          event.stopPropagation();
          onOpenNote(path);
          return;
        }
      }

      if (!onToggleTask) return;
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
      if (index >= 0) onToggleTask(index);
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const target = event.target as HTMLElement | null;
      if (!target?.classList.contains("wiki-link") || !onOpenNote) return;
      const path = target.getAttribute("data-wiki-path");
      if (!path || !root.contains(target)) return;
      event.preventDefault();
      onOpenNote(path);
    };

    root.addEventListener("click", onClick);
    root.addEventListener("keydown", onKey);
    return () => {
      root.removeEventListener("click", onClick);
      root.removeEventListener("keydown", onKey);
    };
  }, [onToggleTask, onOpenNote, tick, segments]);

  return (
    <div ref={rootRef} className="markdown-preview">
      {segments.map((seg: PreviewSegment, i) => {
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
            key={`md-${i}-${seg.text.length}`}
            text={seg.text}
            notes={notes}
            onReady={() => setTick((n) => n + 1)}
          />
        );
      })}
    </div>
  );
}
