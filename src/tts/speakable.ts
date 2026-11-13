/**
 * Markdown → speakable sentence chunks for Read aloud (#86).
 * Pure: no Tauri, no DOM. Offsets refer to the original markdown string.
 */
import type { Root, Content, PhrasingContent, ListItem, Table } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { parseFrontmatter } from "../meta/frontmatter";
import { normalizeForSpeech } from "./normalizeSpeech";

export type SpeakableChunk = {
  text: string;
  from: number;
  to: number;
  pauseAfterMs: number;
  lang?: string;
};

export type SpeakableLabels = {
  todo: string;
  done: string;
  codeSkipped: string;
  mathSkipped: string;
  image: string;
};

export const DEFAULT_SPEAKABLE_LABELS: SpeakableLabels = {
  todo: "To do",
  done: "Done",
  codeSkipped: "Code block skipped",
  mathSkipped: "Math skipped",
  image: "Image",
};

export type SpeakableOpts = {
  from?: number;
  to?: number;
  readCode?: boolean;
  labels?: Partial<SpeakableLabels>;
  /** BCP-47 for Intl.Segmenter; overridden by frontmatter `lang` when set. */
  lang?: string;
};

const WIKI_RE = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g;
const MATH_BLOCK_RE = /\$\$[\s\S]*?\$\$/g;
// Inline math only when the delimiters hug the content and the closing `$` is
// not followed by a digit, so currency ("$5 and $10") is not mistaken for math.
const MATH_INLINE_RE = /\$(?=\S)[^$\n]*?\S\$(?!\d)|\$(?=\S)[^$\n\s]\$(?!\d)/g;
// Real tags only, so prose like "a < b and c > d" is kept.
const HTML_TAG_RE = /<\/?[a-zA-Z][^>]*>/g;
const HTML_COMMENT_RE = /<!--[\s\S]*?-->/g;
const MAX_CHUNK = 400;

type Draft = {
  text: string;
  from: number;
  to: number;
  pauseAfterMs: number;
};

function labelsOf(opts: SpeakableOpts): SpeakableLabels {
  return { ...DEFAULT_SPEAKABLE_LABELS, ...opts.labels };
}

function bodyStartOffset(markdown: string): number {
  const m = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(markdown);
  return m ? m[0].length : 0;
}

function frontmatterLang(markdown: string): string | undefined {
  const { meta } = parseFrontmatter(markdown);
  const raw = meta.extra?.lang ?? meta.extra?.language;
  if (typeof raw === "string" && raw.trim()) return raw.trim();
  return undefined;
}

function nodeRange(
  node: { position?: { start?: { offset?: number }; end?: { offset?: number } } },
  bodyOffset: number,
): { from: number; to: number } | null {
  const start = node.position?.start?.offset;
  const end = node.position?.end?.offset;
  if (start == null || end == null) return null;
  return { from: start + bodyOffset, to: end + bodyOffset };
}

function speakWiki(text: string): string {
  return text.replace(WIKI_RE, (_m, target: string, alias?: string) => {
    const spoken = (alias ?? target).trim();
    return spoken || target.trim();
  });
}

function stripMathAndComments(text: string, labels: SpeakableLabels): string {
  return text
    .replace(HTML_COMMENT_RE, " ")
    .replace(MATH_BLOCK_RE, ` ${labels.mathSkipped} `)
    .replace(MATH_INLINE_RE, ` ${labels.mathSkipped} `);
}

function phrasing(
  nodes: PhrasingContent[] | undefined,
  labels: SpeakableLabels,
): string {
  if (!nodes?.length) return "";
  let out = "";
  for (const n of nodes) {
    switch (n.type) {
      case "text":
        out += speakWiki(stripMathAndComments(n.value, labels));
        break;
      case "inlineCode":
        out += n.value;
        break;
      case "break":
        out += " ";
        break;
      case "image":
      case "imageReference":
        out += (n as { alt?: string }).alt?.trim() || labels.image;
        break;
      case "link":
      case "linkReference":
        out += phrasing(
          (n as { children?: PhrasingContent[] }).children,
          labels,
        );
        break;
      case "emphasis":
      case "strong":
      case "delete":
        out += phrasing(n.children, labels);
        break;
      case "html":
        if (/^<!--/.test(n.value)) break;
        out += n.value.replace(HTML_TAG_RE, " ");
        break;
      default:
        if ("children" in n && Array.isArray(n.children)) {
          out += phrasing(n.children as PhrasingContent[], labels);
        }
        break;
    }
  }
  return out.replace(/\s+/g, " ").trim();
}

function splitSentences(text: string, lang: string | undefined): string[] {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!trimmed) return [];
  try {
    const Seg = (
      Intl as unknown as {
        Segmenter?: new (
          locale?: string,
          opts?: { granularity: string },
        ) => { segment: (s: string) => Iterable<{ segment: string }> };
      }
    ).Segmenter;
    if (Seg) {
      const seg = new Seg(lang || undefined, { granularity: "sentence" });
      const parts = [...seg.segment(trimmed)]
        .map((p) => p.segment.trim())
        .filter(Boolean);
      if (parts.length) return parts;
    }
  } catch {
    /* fall through */
  }
  return trimmed
    .split(/(?<=[.!?。！？…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function packSentences(
  sentences: string[],
  from: number,
  to: number,
  pauseAfterMs: number,
): Draft[] {
  if (!sentences.length) return [];
  const out: Draft[] = [];
  let buf = "";
  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i]!;
    const next = buf ? `${buf} ${s}` : s;
    if (buf && next.length > MAX_CHUNK) {
      out.push({ text: buf, from, to, pauseAfterMs: 180 });
      buf = s;
    } else {
      buf = next;
    }
  }
  if (buf) out.push({ text: buf, from, to, pauseAfterMs });
  return out;
}

function emitText(
  text: string,
  range: { from: number; to: number },
  pauseAfterMs: number,
  lang: string | undefined,
  drafts: Draft[],
) {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return;
  const sentences = splitSentences(cleaned, lang);
  drafts.push(...packSentences(sentences, range.from, range.to, pauseAfterMs));
}

function walkListItem(
  item: ListItem,
  bodyOffset: number,
  labels: SpeakableLabels,
  lang: string | undefined,
  readCode: boolean,
  drafts: Draft[],
) {
  const range = nodeRange(item, bodyOffset);
  if (!range) return;
  const prefix =
    item.checked === true
      ? `${labels.done}: `
      : item.checked === false
        ? `${labels.todo}: `
        : "";
  const parts: string[] = [];
  for (const child of item.children) {
    if (child.type === "paragraph") {
      parts.push(phrasing(child.children, labels));
    } else {
      walkBlock(child, bodyOffset, labels, lang, readCode, drafts, true);
    }
  }
  const spoken = `${prefix}${parts.filter(Boolean).join(" ")}`.trim();
  if (spoken) emitText(spoken, range, 220, lang, drafts);
}

function walkTable(
  table: Table,
  bodyOffset: number,
  labels: SpeakableLabels,
  lang: string | undefined,
  drafts: Draft[],
) {
  const range = nodeRange(table, bodyOffset);
  if (!range) return;
  const rows = table.children;
  if (!rows.length) return;
  const headers = rows[0]!.children.map((cell) =>
    phrasing(cell.children as PhrasingContent[], labels),
  );
  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r]!.children;
    const bits: string[] = [];
    for (let c = 0; c < cells.length; c++) {
      const head = headers[c]?.trim() || `Column ${c + 1}`;
      const val = phrasing(
        cells[c]!.children as PhrasingContent[],
        labels,
      );
      if (val) bits.push(`${head}: ${val}`);
    }
    if (bits.length) {
      emitText(bits.join(". "), range, 200, lang, drafts);
    }
  }
}

function walkBlock(
  node: Content,
  bodyOffset: number,
  labels: SpeakableLabels,
  lang: string | undefined,
  readCode: boolean,
  drafts: Draft[],
  insideList = false,
) {
  const range = nodeRange(node, bodyOffset);
  switch (node.type) {
    case "heading": {
      if (!range) break;
      const text = phrasing(node.children, labels);
      emitText(text, range, 420, lang, drafts);
      break;
    }
    case "paragraph": {
      if (!range) break;
      const text = phrasing(node.children, labels);
      emitText(text, range, insideList ? 220 : 320, lang, drafts);
      break;
    }
    case "blockquote": {
      for (const child of node.children) {
        walkBlock(child, bodyOffset, labels, lang, readCode, drafts);
      }
      break;
    }
    case "list": {
      for (const item of node.children) {
        walkListItem(item, bodyOffset, labels, lang, readCode, drafts);
      }
      break;
    }
    case "code": {
      if (!range) break;
      if (readCode) {
        emitText(node.value, range, 280, lang, drafts);
      } else {
        drafts.push({
          text: labels.codeSkipped,
          from: range.from,
          to: range.to,
          pauseAfterMs: 280,
        });
      }
      break;
    }
    case "table": {
      walkTable(node, bodyOffset, labels, lang, drafts);
      break;
    }
    case "thematicBreak":
      break;
    case "html": {
      if (!range) break;
      if (/^<!--/.test(node.value)) break;
      const text = node.value.replace(HTML_TAG_RE, " ").trim();
      if (text) emitText(text, range, 280, lang, drafts);
      break;
    }
    case "footnoteDefinition":
    case "definition":
      break;
    default: {
      if ("children" in node && Array.isArray(node.children)) {
        for (const child of node.children as Content[]) {
          walkBlock(child, bodyOffset, labels, lang, readCode, drafts);
        }
      }
      break;
    }
  }
}

function speakableBody(
  markdown: string,
  baseOffset: number,
  labels: SpeakableLabels,
  lang: string | undefined,
  readCode: boolean,
): SpeakableChunk[] {
  const offset = bodyStartOffset(markdown);
  const body = markdown.slice(offset);
  const tree = unified().use(remarkParse).use(remarkGfm).parse(body) as Root;
  const drafts: Draft[] = [];
  for (const child of tree.children) {
    walkBlock(
      child as Content,
      baseOffset + offset,
      labels,
      lang,
      readCode,
      drafts,
    );
  }
  const chunks: SpeakableChunk[] = [];
  for (const d of drafts) {
    const text = normalizeForSpeech(d.text.trim(), lang);
    if (!text) continue;
    const chunk: SpeakableChunk = {
      text,
      from: d.from,
      to: d.to,
      pauseAfterMs: d.pauseAfterMs,
    };
    if (lang) chunk.lang = lang;
    chunks.push(chunk);
  }
  return chunks;
}

/**
 * Convert markdown into speakable chunks. Offsets are into `markdown`.
 * When `from`/`to` are set, only that slice is spoken (selection / from cursor).
 */
export function toSpeakable(
  markdown: string,
  opts: SpeakableOpts = {},
): SpeakableChunk[] {
  const labels = labelsOf(opts);
  const lang = frontmatterLang(markdown) ?? opts.lang;
  const readCode = opts.readCode === true;

  const sliceFrom = opts.from;
  const sliceTo = opts.to;
  if (sliceFrom != null || sliceTo != null) {
    const from = Math.max(0, sliceFrom ?? 0);
    const to = Math.min(markdown.length, sliceTo ?? markdown.length);
    if (from >= to) return [];
    // Speak the selected fragment as its own markdown document; remap offsets.
    // Leading indentation would parse as an indented code block, so skip it.
    const slice = markdown.slice(from, to);
    const lead = slice.length - slice.trimStart().length;
    return speakableBody(slice.slice(lead), from + lead, labels, lang, readCode);
  }

  return speakableBody(markdown, 0, labels, lang, readCode);
}
