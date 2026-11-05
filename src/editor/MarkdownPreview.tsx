import { defaultSchema, type Schema } from "hast-util-sanitize";
import { useEffect, useMemo, useRef, useState } from "react";
import rehypeSanitize from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { ScriptFrame, splitScriptBlocks } from "../scripts";
import type { PreviewSegment } from "../scripts";
import {
  DUE_RE,
  dueUrgency,
  formatDueLabel,
  parseDueDate,
} from "../tasks/parse";
import { mediaSrc } from "../vault/api";

type Props = {
  markdown: string;
  onToggleTask?: (taskIndex: number) => void;
};

const sanitizeSchema: Schema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), "input", "span"],
  attributes: {
    ...defaultSchema.attributes,
    input: ["type", "checked", "disabled", "className", "class"],
    span: ["className", "class", "title"],
    li: [...(defaultSchema.attributes?.li ?? []), "className", "class"],
    ul: [...(defaultSchema.attributes?.ul ?? []), "className", "class"],
  },
};

async function renderMarkdown(markdown: string): Promise<string> {
  if (!markdown.trim()) return "";
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype)
    .use(rehypeSanitize, sanitizeSchema)
    .use(rehypeStringify)
    .process(markdown);
  return String(file);
}

async function rewriteImageSrcs(html: string): Promise<string> {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const images = Array.from(doc.querySelectorAll("img"));
  await Promise.all(
    images.map(async (img) => {
      const src = img.getAttribute("src");
      if (!src || /^(https?:|data:|asset:|blob:)/i.test(src)) return;
      try {
        img.setAttribute("src", await mediaSrc(src));
      } catch {
        // leave broken path visible
      }
    }),
  );
  return doc.body.innerHTML;
}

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
      const urgency = dueUrgency(due);
      const badge = doc.createElement("span");
      badge.className = `due-badge${urgency ? ` due-${urgency}` : ""}`;
      badge.textContent = formatDueLabel(iso, urgency);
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
  onReady,
}: {
  text: string;
  onReady?: () => void;
}) {
  const [html, setHtml] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const raw = await renderMarkdown(text);
      const withMedia = await rewriteImageSrcs(raw);
      const decorated = decorateDueMarkers(withMedia);
      if (!cancelled) {
        setHtml(decorated);
        onReady?.();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [text, onReady]);

  if (!html) return null;
  return (
    <div
      className="markdown-chunk"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export function MarkdownPreview({ markdown, onToggleTask }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const segments = useMemo(() => splitScriptBlocks(markdown), [markdown]);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !onToggleTask) return;

    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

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

    root.addEventListener("click", onClick);
    return () => root.removeEventListener("click", onClick);
  }, [onToggleTask, tick, segments]);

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
            onReady={() => setTick((n) => n + 1)}
          />
        );
      })}
    </div>
  );
}
