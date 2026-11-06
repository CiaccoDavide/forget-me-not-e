import { defaultSchema, type Schema } from "hast-util-sanitize";
import rehypeKatex from "rehype-katex";
import rehypeSanitize from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { mediaSrc } from "../vault/api";
import { promoteMermaidBlocks } from "./mermaidRender";

export const sanitizeSchema: Schema = {
  ...defaultSchema,
  tagNames: [
    ...(defaultSchema.tagNames ?? []),
    "input",
    "span",
    "audio",
    "source",
    "math",
    "semantics",
    "mrow",
    "mi",
    "mo",
    "mn",
    "msup",
    "msub",
    "msubsup",
    "mfrac",
    "msqrt",
    "mroot",
    "mtable",
    "mtr",
    "mtd",
    "mspace",
    "mtext",
    "annotation",
    "annotation-xml",
  ],
  attributes: {
    ...defaultSchema.attributes,
    input: ["type", "checked", "disabled", "className", "class"],
    span: [
      "className",
      "class",
      "title",
      "style",
      "aria-hidden",
      ...(defaultSchema.attributes?.span ?? []),
    ],
    div: [
      ...(defaultSchema.attributes?.div ?? []),
      "className",
      "class",
      "style",
      "dataMermaid",
      "data-mermaid",
    ],
    li: [...(defaultSchema.attributes?.li ?? []), "className", "class"],
    ul: [...(defaultSchema.attributes?.ul ?? []), "className", "class"],
    code: [...(defaultSchema.attributes?.code ?? []), "className", "class"],
    pre: [...(defaultSchema.attributes?.pre ?? []), "className", "class"],
    audio: ["src", "controls", "preload", "className", "class"],
    source: ["src", "type"],
    math: ["xmlns", "display"],
    annotation: ["encoding"],
    "*": [
      ...((defaultSchema.attributes?.["*"] as string[] | undefined) ?? []),
      "className",
      "class",
      "style",
    ],
  },
};

export async function markdownToHtml(markdown: string): Promise<string> {
  if (!markdown.trim()) return "";
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkRehype)
    .use(rehypeKatex, { strict: "ignore" })
    .use(rehypeSanitize, sanitizeSchema)
    .use(rehypeStringify)
    .process(markdown);
  return promoteMermaidBlocks(String(file));
}

const AUDIO_HREF_RE = /\.(wav|mp3|ogg|flac)(?:#.*)?$/i;

export async function rewriteLocalImageSrcs(html: string): Promise<string> {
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

  const anchors = Array.from(doc.querySelectorAll("a[href]"));
  await Promise.all(
    anchors.map(async (a) => {
      const href = a.getAttribute("href");
      if (!href || /^(https?:|data:|asset:|blob:|mailto:)/i.test(href)) return;
      if (!AUDIO_HREF_RE.test(href)) return;
      try {
        const src = await mediaSrc(href);
        const audio = doc.createElement("audio");
        audio.setAttribute("controls", "");
        audio.setAttribute("preload", "metadata");
        audio.setAttribute("src", src);
        audio.className = "preview-audio";
        const wrap = doc.createElement("div");
        wrap.className = "preview-audio-wrap";
        const label = doc.createElement("div");
        label.className = "preview-audio-label muted";
        label.textContent = a.textContent?.trim() || href;
        wrap.appendChild(label);
        wrap.appendChild(audio);
        a.replaceWith(wrap);
      } catch {
        // leave link
      }
    }),
  );

  return doc.body.innerHTML;
}
