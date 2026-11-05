import { defaultSchema, type Schema } from "hast-util-sanitize";
import rehypeSanitize from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { mediaSrc } from "../vault/api";

export const sanitizeSchema: Schema = {
  ...defaultSchema,
  tagNames: [
    ...(defaultSchema.tagNames ?? []),
    "input",
    "span",
    "audio",
    "source",
  ],
  attributes: {
    ...defaultSchema.attributes,
    input: ["type", "checked", "disabled", "className", "class"],
    span: ["className", "class", "title"],
    li: [...(defaultSchema.attributes?.li ?? []), "className", "class"],
    ul: [...(defaultSchema.attributes?.ul ?? []), "className", "class"],
    audio: [
      "src",
      "controls",
      "preload",
      "className",
      "class",
    ],
    source: ["src", "type"],
    div: [...(defaultSchema.attributes?.div ?? []), "className", "class"],
  },
};

export async function markdownToHtml(markdown: string): Promise<string> {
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
