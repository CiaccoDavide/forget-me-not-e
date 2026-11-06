import { parseHeadings } from "../editor/parseHeadings";
import type { SearchCorpus } from "../search/types";
import { parseFrontmatter } from "./frontmatter";
import { notePathToWikiStem } from "./wikiBacklink";
import { resolveWikiTarget } from "./wiki";

/** Captures `![[target]]`, `![[target#heading]]`, optional `|alias`. */
const BANG_WIKI_RE =
  /!\[\[([^\]|#]+)(?:#([^\]|]*))?(?:\|([^\]]*))?\]\]/g;

const MAX_DEPTH = 3;

export type TransclusionBodies = Map<string, string>;

export type BangWikiHit = {
  target: string;
  heading: string | null;
  alias: string | null;
  index: number;
  length: number;
  raw: string;
};

export type TransclusionLabels = {
  open: string;
  missing: string;
  cycle: string;
  depth: string;
};

const DEFAULT_LABELS: TransclusionLabels = {
  open: "Open note",
  missing: "Create note",
  cycle: "Circular embed skipped",
  depth: "Embed depth limit reached",
};

export function bodiesFromCorpus(corpus: SearchCorpus): TransclusionBodies {
  const map: TransclusionBodies = new Map();
  for (const doc of corpus.docs) {
    map.set(doc.path, doc.lines.join("\n"));
  }
  return map;
}

export function parseBangWikiAll(text: string): BangWikiHit[] {
  const out: BangWikiHit[] = [];
  const re = new RegExp(BANG_WIKI_RE.source, "g");
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    const target = match[1].trim().replace(/\\/g, "/");
    if (!target) continue;
    out.push({
      target,
      heading: match[2]?.trim() || null,
      alias: match[3]?.trim() || null,
      index: match.index,
      length: match[0].length,
      raw: match[0],
    });
  }
  return out;
}

/** True for `![[image.png]]`-style targets we do not treat as notes. */
export function isBinaryBangTarget(target: string): boolean {
  const base = (target.split("/").pop() ?? target).trim();
  if (!/\.[a-z0-9]+$/i.test(base)) return false;
  return !/\.md$/i.test(base);
}

/**
 * Slice markdown from the first matching ATX heading (case-fold) through the
 * line before the next heading with level <= the matched heading.
 */
export function sliceMarkdownByHeading(
  markdown: string,
  heading: string,
): string | null {
  const want = heading.trim().toLowerCase();
  if (!want) return null;
  const headings = parseHeadings(markdown);
  const hit = headings.find((h) => h.text.toLowerCase() === want);
  if (!hit) return null;
  const lines = markdown.split("\n");
  let end = lines.length;
  for (const h of headings) {
    if (h.line <= hit.line) continue;
    if (h.level <= hit.level) {
      end = h.line;
      break;
    }
  }
  return lines.slice(hit.line, end).join("\n").trimEnd();
}

function embedBody(
  rawMarkdown: string,
  heading: string | null,
): string | null {
  const { body } = parseFrontmatter(rawMarkdown);
  if (!heading) return body;
  return sliceMarkdownByHeading(body, heading);
}

function isSkippedParent(el: Element | null): boolean {
  let cur: Element | null = el;
  while (cur) {
    const tag = cur.tagName;
    if (tag === "A" || tag === "CODE" || tag === "PRE" || tag === "SCRIPT") {
      return true;
    }
    if (
      cur.classList?.contains("wiki-link") ||
      cur.classList?.contains("wiki-missing") ||
      cur.classList?.contains("md-transclusion")
    ) {
      return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

function makeStub(
  doc: Document,
  className: string,
  message: string,
): HTMLElement {
  const el = doc.createElement("div");
  el.className = `md-transclusion md-transclusion-stub ${className}`;
  el.textContent = message;
  return el;
}

function makeMissing(
  doc: Document,
  target: string,
  alias: string | null,
  labels: TransclusionLabels,
): HTMLElement {
  const span = doc.createElement("span");
  span.className = "wiki-missing";
  span.setAttribute("data-wiki-target", target);
  span.setAttribute("role", "link");
  span.setAttribute("tabindex", "0");
  span.title = `${labels.missing}: ${target}`;
  span.textContent = alias || `![[${target}]]`;
  return span;
}

async function buildEmbed(
  doc: Document,
  opts: {
    path: string;
    label: string;
    markdown: string;
    notes: { path: string; name: string }[];
    bodies: TransclusionBodies;
    depth: number;
    stack: string[];
    renderMarkdown: (md: string) => Promise<string>;
    labels: TransclusionLabels;
  },
): Promise<HTMLElement> {
  const wrap = doc.createElement("div");
  wrap.className = "md-transclusion";
  wrap.setAttribute("data-wiki-path", opts.path);

  const title = doc.createElement("div");
  title.className = "md-transclusion-title";
  const link = doc.createElement("span");
  link.className = "wiki-link";
  link.setAttribute("data-wiki-path", opts.path);
  link.setAttribute("role", "link");
  link.setAttribute("tabindex", "0");
  link.title = opts.labels.open;
  link.textContent = opts.label;
  title.appendChild(link);
  wrap.appendChild(title);

  const inner = doc.createElement("div");
  inner.className = "md-transclusion-body";
  const rendered = await opts.renderMarkdown(opts.markdown);
  const nested = await decorateTransclusions(rendered, {
    notes: opts.notes,
    bodies: opts.bodies,
    depth: opts.depth + 1,
    stack: [...opts.stack, opts.path],
    renderMarkdown: opts.renderMarkdown,
    labels: opts.labels,
  });
  const fragDoc = new DOMParser().parseFromString(
    `<div class="tx-root">${nested}</div>`,
    "text/html",
  );
  const root = fragDoc.querySelector(".tx-root");
  if (root) {
    while (root.firstChild) {
      inner.appendChild(doc.importNode(root.firstChild, true));
    }
  }
  wrap.appendChild(inner);
  return wrap;
}

/**
 * Replace `![[…]]` in HTML text nodes with nested rendered embeds.
 * Run after `markdownToHtml`, before `decorateWikiLinks`.
 */
export async function decorateTransclusions(
  html: string,
  opts: {
    notes: { path: string; name: string }[];
    bodies: TransclusionBodies;
    depth?: number;
    stack?: string[];
    renderMarkdown: (md: string) => Promise<string>;
    labels?: Partial<TransclusionLabels>;
  },
): Promise<string> {
  if (!html.includes("![[")) return html;

  const depth = opts.depth ?? 0;
  const stack = opts.stack ?? [];
  const labels: TransclusionLabels = { ...DEFAULT_LABELS, ...opts.labels };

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
    if (!value.includes("![[")) continue;
    if (isSkippedParent(textNode.parentElement)) continue;

    const hits = parseBangWikiAll(value);
    if (hits.length === 0) continue;

    const frag = doc.createDocumentFragment();
    let last = 0;

    for (const hit of hits) {
      if (hit.index > last) {
        frag.appendChild(doc.createTextNode(value.slice(last, hit.index)));
      }

      if (isBinaryBangTarget(hit.target)) {
        frag.appendChild(
          doc.createTextNode(value.slice(hit.index, hit.index + hit.length)),
        );
        last = hit.index + hit.length;
        continue;
      }

      const resolved = resolveWikiTarget(hit.target, opts.notes);
      if (!resolved) {
        frag.appendChild(
          makeMissing(doc, hit.target, hit.alias, labels),
        );
        last = hit.index + hit.length;
        continue;
      }

      if (depth >= MAX_DEPTH) {
        frag.appendChild(makeStub(doc, "md-transclusion-depth", labels.depth));
        last = hit.index + hit.length;
        continue;
      }

      if (stack.includes(resolved)) {
        frag.appendChild(makeStub(doc, "md-transclusion-cycle", labels.cycle));
        last = hit.index + hit.length;
        continue;
      }

      const raw = opts.bodies.get(resolved);
      if (raw == null) {
        frag.appendChild(
          makeMissing(doc, hit.target, hit.alias, labels),
        );
        last = hit.index + hit.length;
        continue;
      }

      const sliced = embedBody(raw, hit.heading);
      if (sliced == null) {
        frag.appendChild(
          makeMissing(doc, hit.target, hit.alias, labels),
        );
        last = hit.index + hit.length;
        continue;
      }

      const label =
        hit.alias ||
        (hit.heading
          ? `${notePathToWikiStem(resolved)} › ${hit.heading}`
          : notePathToWikiStem(resolved));

      const embed = await buildEmbed(doc, {
        path: resolved,
        label,
        markdown: sliced,
        notes: opts.notes,
        bodies: opts.bodies,
        depth,
        stack,
        renderMarkdown: opts.renderMarkdown,
        labels,
      });
      frag.appendChild(embed);
      last = hit.index + hit.length;
    }

    if (last < value.length) {
      frag.appendChild(doc.createTextNode(value.slice(last)));
    }
    textNode.parentNode?.replaceChild(frag, textNode);
  }

  return doc.body.innerHTML;
}
