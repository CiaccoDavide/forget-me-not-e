import { invoke } from "@tauri-apps/api/core";
import { pickSavePath } from "../app/pickFile";
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from "docx";
import type {
  BlockContent,
  Content,
  Heading,
  Image,
  ImageReference,
  InlineCode,
  Link,
  List,
  ListItem,
  Nodes,
  Parent,
  PhrasingContent,
  Root,
  Table,
  TableCell,
  Text,
} from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { t } from "../i18n";
import type { EventItem } from "../events/types";
import type { VaultIndex } from "../meta/types";
import type { TransclusionBodies } from "../meta/transclusion";
import { decorateTransclusions } from "../meta/transclusion";
import { expandTmnCardFences } from "../cards/parse";
import type { SearchCorpus } from "../search/types";
import { expandTmnQueryFences } from "../search/tmnQuery";
import type { TaskItem } from "../tasks/types";
import katexCss from "katex/dist/katex.min.css?inline";
import { decorateCallouts } from "./callouts";
import { markdownToHtml, rewriteLocalImageSrcs } from "./markdownHtml";
import { renderMermaidInHtml } from "./mermaidRender";

export type StandaloneHtmlOpts = {
  notes?: { path: string; name: string }[];
  bodies?: TransclusionBodies;
  corpus?: SearchCorpus;
  index?: VaultIndex;
  tasks?: TaskItem[];
  events?: EventItem[];
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function buildStandaloneNoteHtml(
  title: string,
  markdown: string,
  opts?: StandaloneHtmlOpts,
): Promise<string> {
  let source = expandTmnCardFences(markdown);
  if (opts?.corpus && opts.index && opts.tasks) {
    source = expandTmnQueryFences(source, {
      corpus: opts.corpus,
      index: opts.index,
      tasks: opts.tasks,
      events: opts.events,
    });
  }
  const raw = await markdownToHtml(source);
  const withMedia = decorateCallouts(await rewriteLocalImageSrcs(raw));
  let withTx = withMedia;
  if (opts?.notes && opts.bodies) {
    withTx = await decorateTransclusions(withMedia, {
      notes: opts.notes,
      bodies: opts.bodies,
      renderMarkdown: markdownToHtml,
      labels: {
        open: t("editor.transclusionOpen"),
        missing: t("editor.transclusionMissing"),
        cycle: t("editor.transclusionCycle"),
        depth: t("editor.transclusionDepth"),
      },
    });
  }
  const body = await renderMermaidInHtml(withTx);
  const safeTitle = escapeHtml(title || "Note");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${safeTitle}</title>
<style>
${katexCss}
  :root { color-scheme: light dark; }
  body {
    margin: 0 auto;
    max-width: 44rem;
    padding: 2rem 1.25rem 3rem;
    font-family: "Segoe UI", system-ui, sans-serif;
    line-height: 1.65;
    color: #1a1f2a;
    background: #fff;
  }
  @media (prefers-color-scheme: dark) {
    body { color: #e8edf5; background: #0c0e12; }
  }
  img { max-width: 100%; height: auto; }
  pre, code {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.9em;
  }
  pre {
    overflow: auto;
    padding: 0.85rem 1rem;
    border-radius: 8px;
    background: rgba(127, 140, 160, 0.12);
  }
  a { color: #3a6ea5; }
  .md-callout {
    margin: 0.75rem 0;
    padding: 0.65rem 0.85rem;
    border-radius: 6px;
    border-left: 3px solid #3a6ea5;
    background: rgba(58, 110, 165, 0.1);
  }
  .md-callout-tip { border-left-color: #3d9a6a; background: rgba(61, 154, 106, 0.12); }
  .md-callout-warn { border-left-color: #c47a2c; background: rgba(196, 122, 44, 0.12); }
  .md-callout-important { border-left-color: #b84a6a; background: rgba(184, 74, 106, 0.12); }
  .md-callout-label {
    font-size: 0.72rem;
    font-weight: 650;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    margin-bottom: 0.35rem;
    opacity: 0.75;
  }
  .md-transclusion {
    margin: 0.85rem 0;
    padding: 0.55rem 0.75rem 0.65rem;
    border-left: 3px solid #3a6ea5;
    background: rgba(58, 110, 165, 0.08);
    border-radius: 0 6px 6px 0;
  }
  .md-transclusion-title {
    font-size: 0.78rem;
    font-weight: 650;
    margin-bottom: 0.45rem;
    opacity: 0.85;
  }
  .md-transclusion-title .wiki-link {
    color: #3a6ea5;
    text-decoration: underline;
    cursor: pointer;
  }
  .md-transclusion-stub {
    font-size: 0.85rem;
    opacity: 0.7;
    font-style: italic;
  }
  .md-mermaid { margin: 1rem 0; overflow: auto; }
  .md-mermaid svg { max-width: 100%; height: auto; }
  @media print {
    body { max-width: none; padding: 0; background: #fff; color: #000; }
    a { color: inherit; text-decoration: none; }
  }
</style>
</head>
<body>
<article>
<h1>${safeTitle}</h1>
${body}
</article>
</body>
</html>
`;
}

export async function exportNoteAsHtml(
  noteName: string,
  markdown: string,
  opts?: StandaloneHtmlOpts,
): Promise<string | null> {
  const stem = noteName.replace(/\.md$/i, "") || "note";
  const dest = await pickSavePath({
    title: t("editor.exportHtmlTitle"),
    defaultPath: `${stem}.html`,
    filters: [{ name: "HTML", extensions: ["html"] }],
  });
  if (!dest) return null;
  const html = await buildStandaloneNoteHtml(stem, markdown, opts);
  await invoke("write_text_file", { path: dest, contents: html });
  return dest;
}

export async function printNoteAsPdf(
  noteName: string,
  markdown: string,
  opts?: StandaloneHtmlOpts,
): Promise<void> {
  const stem = noteName.replace(/\.md$/i, "") || "note";
  const html = await buildStandaloneNoteHtml(stem, markdown, opts);
  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank", "noopener,noreferrer");
  if (!win) {
    URL.revokeObjectURL(url);
    throw new Error(t("editor.popupBlocked"));
  }
  const cleanup = () => URL.revokeObjectURL(url);
  win.addEventListener("afterprint", () => {
    cleanup();
    win.close();
  });
  win.addEventListener("load", () => {
    try {
      win.focus();
      win.print();
    } catch {
      cleanup();
    }
  });
  window.setTimeout(cleanup, 120_000);
}

type RunMarks = {
  bold?: boolean;
  italics?: boolean;
};

function phrasingPlain(nodes: PhrasingContent[] | undefined): string {
  if (!nodes?.length) return "";
  return nodes.map((n) => mdastPlain(n)).join("");
}

function textRuns(
  nodes: PhrasingContent[] | undefined,
  marks: RunMarks = {},
): TextRun[] {
  if (!nodes?.length) return [];
  const out: TextRun[] = [];
  for (const node of nodes) {
    out.push(...phrasingToRuns(node, marks));
  }
  return out;
}

function phrasingToRuns(node: PhrasingContent, marks: RunMarks): TextRun[] {
  switch (node.type) {
    case "text":
      return [
        new TextRun({
          text: (node as Text).value,
          bold: marks.bold,
          italics: marks.italics,
        }),
      ];
    case "strong":
      return textRuns(node.children, { ...marks, bold: true });
    case "emphasis":
      return textRuns(node.children, { ...marks, italics: true });
    case "delete":
      return [
        new TextRun({
          text: phrasingPlain(node.children),
          bold: marks.bold,
          italics: marks.italics,
          strike: true,
        }),
      ];
    case "inlineCode":
      return [
        new TextRun({
          text: (node as InlineCode).value,
          font: "Courier New",
          size: 18,
          bold: marks.bold,
          italics: marks.italics,
        }),
      ];
    case "link": {
      const link = node as Link;
      const label = phrasingPlain(link.children) || link.url;
      return [
        new TextRun({
          text: `${label} (${link.url})`,
          bold: marks.bold,
          italics: marks.italics,
          color: "3A6EA5",
        }),
      ];
    }
    case "linkReference":
      return textRuns(node.children, marks);
    case "image":
    case "imageReference": {
      const img = node as Image | ImageReference;
      const alt =
        ("alt" in img && img.alt) ||
        ("url" in img && img.url) ||
        "image";
      return [new TextRun({ text: `[${alt}]`, italics: true })];
    }
    case "break":
      return [new TextRun({ break: 1 })];
    case "footnoteReference":
      return [new TextRun({ text: `[${node.identifier}]` })];
    default:
      if ("children" in node && Array.isArray((node as Parent).children)) {
        return textRuns(
          (node as Parent).children as PhrasingContent[],
          marks,
        );
      }
      return [];
  }
}

function mdastPlain(node: Nodes): string {
  if (node.type === "text") return node.value;
  if (node.type === "inlineCode" || node.type === "code") return node.value;
  if (node.type === "break") return "\n";
  if ("children" in node && Array.isArray(node.children)) {
    return node.children.map((c) => mdastPlain(c as Nodes)).join("");
  }
  return "";
}

function headingLevel(
  depth: number,
): (typeof HeadingLevel)[keyof typeof HeadingLevel] {
  switch (depth) {
    case 1:
      return HeadingLevel.HEADING_1;
    case 2:
      return HeadingLevel.HEADING_2;
    case 3:
      return HeadingLevel.HEADING_3;
    case 4:
      return HeadingLevel.HEADING_4;
    case 5:
      return HeadingLevel.HEADING_5;
    default:
      return HeadingLevel.HEADING_6;
  }
}

function cellPlainText(cell: TableCell): string {
  return cell.children.map((c) => mdastPlain(c as Nodes)).join("").trim();
}

function blockToParagraphs(
  node: BlockContent | Content,
  listDepth = 0,
): Paragraph[] {
  switch (node.type) {
    case "heading": {
      const h = node as Heading;
      return [
        new Paragraph({
          heading: headingLevel(h.depth),
          children: textRuns(h.children),
          spacing: { before: 200, after: 120 },
        }),
      ];
    }
    case "paragraph":
      return [
        new Paragraph({
          children: textRuns(node.children),
          spacing: { after: 160 },
        }),
      ];
    case "blockquote": {
      const out: Paragraph[] = [];
      for (const child of node.children) {
        if (child.type === "paragraph") {
          out.push(
            new Paragraph({
              indent: { left: 420 },
              border: {
                left: {
                  style: BorderStyle.SINGLE,
                  size: 12,
                  color: "AAAAAA",
                  space: 8,
                },
              },
              children: textRuns(child.children, { italics: true }),
              spacing: { after: 120 },
            }),
          );
        } else {
          out.push(...blockToParagraphs(child, listDepth));
        }
      }
      return out;
    }
    case "code":
      return node.value.split("\n").map(
        (line) =>
          new Paragraph({
            children: [
              new TextRun({
                text: line || " ",
                font: "Courier New",
                size: 18,
              }),
            ],
            spacing: { after: 40 },
            shading: { type: "clear", fill: "F2F4F7" },
          }),
      );
    case "thematicBreak":
      return [
        new Paragraph({
          border: {
            bottom: {
              style: BorderStyle.SINGLE,
              size: 6,
              color: "CCCCCC",
              space: 1,
            },
          },
          spacing: { before: 200, after: 200 },
          children: [],
        }),
      ];
    case "list":
      return listToParagraphs(node as List, listDepth);
    case "table":
      return tableToParagraphs(node as Table);
    case "html":
      return [
        new Paragraph({
          children: [new TextRun({ text: node.value, italics: true })],
          spacing: { after: 120 },
        }),
      ];
    default:
      if ("children" in node && Array.isArray((node as Parent).children)) {
        const out: Paragraph[] = [];
        for (const child of (node as Parent).children) {
          out.push(...blockToParagraphs(child as BlockContent, listDepth));
        }
        return out;
      }
      return [];
  }
}

function listToParagraphs(list: List, depth: number): Paragraph[] {
  const out: Paragraph[] = [];
  list.children.forEach((item, index) => {
    const bullet = list.ordered ? `${(list.start ?? 1) + index}. ` : "• ";
    out.push(...listItemToParagraphs(item, bullet, depth));
  });
  return out;
}

function listItemToParagraphs(
  item: ListItem,
  bullet: string,
  depth: number,
): Paragraph[] {
  const indent = { left: 360 * (depth + 1) };
  const out: Paragraph[] = [];
  let prefix = bullet;
  for (const child of item.children) {
    if (child.type === "list") {
      out.push(...listToParagraphs(child, depth + 1));
      continue;
    }
    if (child.type === "paragraph") {
      out.push(
        new Paragraph({
          indent,
          spacing: { after: 80 },
          children: [
            ...(prefix ? [new TextRun({ text: prefix })] : []),
            ...textRuns(child.children),
          ],
        }),
      );
      prefix = "";
      continue;
    }
    out.push(
      new Paragraph({
        indent,
        spacing: { after: 80 },
        children: [
          ...(prefix ? [new TextRun({ text: prefix })] : []),
          new TextRun({ text: mdastPlain(child) }),
        ],
      }),
    );
    prefix = "";
  }
  if (out.length === 0) {
    out.push(
      new Paragraph({
        indent,
        children: [new TextRun({ text: bullet.trimEnd() })],
      }),
    );
  }
  return out;
}

function tableToParagraphs(table: Table): Paragraph[] {
  return table.children.map((row, rowIndex) => {
    const cells = row.children.map((c) => cellPlainText(c)).join(" | ");
    return new Paragraph({
      children: [
        new TextRun({
          text: cells,
          bold: rowIndex === 0,
          font: "Courier New",
          size: 18,
        }),
      ],
      spacing: { after: 60 },
    });
  });
}

async function parseMarkdownRoot(markdown: string): Promise<Root> {
  return unified().use(remarkParse).use(remarkGfm).parse(markdown) as Root;
}

function rootToParagraphs(root: Root, title: string): Paragraph[] {
  const children: Paragraph[] = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      alignment: AlignmentType.LEFT,
      spacing: { after: 280 },
      children: [new TextRun({ text: title || "Note", bold: true, size: 36 })],
    }),
  ];
  for (const node of root.children) {
    children.push(...blockToParagraphs(node));
  }
  return children;
}

export async function buildNoteDocx(
  title: string,
  markdown: string,
): Promise<Uint8Array> {
  const root = await parseMarkdownRoot(markdown);
  const paragraphs = rootToParagraphs(root, title);
  const doc = new Document({
    sections: [
      {
        properties: {},
        children: paragraphs.length
          ? paragraphs
          : [new Paragraph({ children: [] })],
      },
    ],
  });
  const blob = await Packer.toBlob(doc);
  return new Uint8Array(await blob.arrayBuffer());
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function exportNoteAsDocx(
  noteName: string,
  markdown: string,
): Promise<string | null> {
  const stem = noteName.replace(/\.md$/i, "") || "note";
  const dest = await pickSavePath({
    title: t("editor.exportDocxTitle"),
    defaultPath: `${stem}.docx`,
    filters: [{ name: "Word", extensions: ["docx"] }],
  });
  if (!dest) return null;
  const bytes = await buildNoteDocx(stem, markdown);
  await invoke("write_binary_file", {
    path: dest,
    contentsBase64: bytesToBase64(bytes),
  });
  return dest;
}
