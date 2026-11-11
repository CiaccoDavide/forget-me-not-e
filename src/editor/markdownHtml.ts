import { defaultSchema, type Schema } from "hast-util-sanitize";
import rehypeKatex from "rehype-katex";
import rehypeSanitize from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { parseImageAltWidth } from "../media/embed";
import { isLocalVideoPath, remoteVideoEmbed } from "../media/videoEmbed";
import { mediaSrc } from "../vault/api";
import { promoteMermaidBlocks } from "./mermaidRender";

export const sanitizeSchema: Schema = {
  ...defaultSchema,
  tagNames: [
    ...(defaultSchema.tagNames ?? []),
    "input",
    "span",
    "audio",
    "video",
    "source",
    "iframe",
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
    video: [
      "src",
      "controls",
      "preload",
      "className",
      "class",
      "playsinline",
    ],
    source: ["src", "type"],
    iframe: [
      "src",
      "className",
      "class",
      "title",
      "allow",
      "allowfullscreen",
      "loading",
      "referrerpolicy",
      "frameborder",
      "width",
      "height",
    ],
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

function appendRemoteEmbed(
  doc: Document,
  a: HTMLAnchorElement,
  href: string,
): boolean {
  const embed = remoteVideoEmbed(href);
  if (!embed) return false;
  const wrap = doc.createElement("div");
  wrap.className = "preview-video-wrap";
  const label = doc.createElement("div");
  label.className = "preview-video-label muted";
  label.textContent = a.textContent?.trim() || embed.title;
  const frameWrap = doc.createElement("div");
  frameWrap.className = "preview-video-frame";
  const iframe = doc.createElement("iframe");
  iframe.className = "preview-video-embed";
  iframe.setAttribute("src", embed.embedUrl);
  iframe.setAttribute("title", embed.title);
  iframe.setAttribute("loading", "lazy");
  iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
  iframe.setAttribute(
    "allow",
    "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen",
  );
  iframe.setAttribute("allowfullscreen", "");
  iframe.setAttribute("frameborder", "0");
  frameWrap.appendChild(iframe);
  wrap.appendChild(label);
  wrap.appendChild(frameWrap);
  a.replaceWith(wrap);
  return true;
}

/** Upgrade remote YouTube/Vimeo/Loom links to iframes (no Tauri / local files). */
export function rewriteRemoteVideoEmbeds(html: string): string {
  if (!html.trim()) return html;
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const a of Array.from(doc.querySelectorAll("a[href]"))) {
    const href = a.getAttribute("href");
    if (!href || !/^https?:\/\//i.test(href)) continue;
    appendRemoteEmbed(doc, a as HTMLAnchorElement, href);
  }
  return doc.body.innerHTML;
}

/** Apply `![alt|width](…)` max-width; strip the hint from visible alt (#125). */
export function applyImageAltWidthHints(doc: Document): void {
  for (const img of Array.from(doc.querySelectorAll("img"))) {
    const { alt, widthPx } = parseImageAltWidth(img.getAttribute("alt"));
    img.setAttribute("alt", alt);
    if (widthPx != null) {
      const prev = img.getAttribute("style") ?? "";
      const cleaned = prev.replace(/max-width\s*:\s*[^;]+;?/gi, "").trim();
      img.setAttribute(
        "style",
        `${cleaned}${cleaned && !cleaned.endsWith(";") ? ";" : ""}max-width:${widthPx}px;height:auto`,
      );
    }
  }
}

/** Mark images and Mermaid hosts as keyboard-activatable lightbox targets (#125). */
export function markLightboxTargets(root: ParentNode): void {
  for (const img of Array.from(root.querySelectorAll("img"))) {
    img.classList.add("preview-lightbox-target");
    img.setAttribute("tabindex", "0");
    img.setAttribute("role", "button");
    img.setAttribute("data-lightbox", "image");
  }
  for (const host of Array.from(root.querySelectorAll(".md-mermaid"))) {
    host.classList.add("preview-lightbox-target");
    host.setAttribute("tabindex", "0");
    host.setAttribute("role", "button");
    host.setAttribute("data-lightbox", "mermaid");
    if (!host.getAttribute("aria-label")) {
      host.setAttribute("aria-label", "Diagram");
    }
  }
}

export async function rewriteLocalImageSrcs(html: string): Promise<string> {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const images = Array.from(doc.querySelectorAll("img"));
  await Promise.all(
    images.map(async (img) => {
      const src = img.getAttribute("src");
      if (!src || /^(https?:|data:|asset:|blob:)/i.test(src)) return;
      img.setAttribute("data-media-path", src);
      try {
        img.setAttribute("src", await mediaSrc(src));
      } catch {
        // leave broken path visible
      }
    }),
  );
  applyImageAltWidthHints(doc);

  const anchors = Array.from(doc.querySelectorAll("a[href]"));
  await Promise.all(
    anchors.map(async (a) => {
      const href = a.getAttribute("href");
      if (!href) return;

      if (/^https?:\/\//i.test(href)) {
        appendRemoteEmbed(doc, a as HTMLAnchorElement, href);
        return;
      }
      if (/^(data:|asset:|blob:|mailto:)/i.test(href)) return;

      if (AUDIO_HREF_RE.test(href)) {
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
        return;
      }

      if (isLocalVideoPath(href)) {
        try {
          const src = await mediaSrc(href);
          const video = doc.createElement("video");
          video.setAttribute("controls", "");
          video.setAttribute("preload", "metadata");
          video.setAttribute("playsinline", "");
          video.setAttribute("src", src);
          video.className = "preview-video";
          const wrap = doc.createElement("div");
          wrap.className = "preview-video-wrap";
          const label = doc.createElement("div");
          label.className = "preview-video-label muted";
          label.textContent = a.textContent?.trim() || href;
          wrap.appendChild(label);
          wrap.appendChild(video);
          a.replaceWith(wrap);
        } catch {
          // leave link
        }
      }
    }),
  );

  return doc.body.innerHTML;
}
