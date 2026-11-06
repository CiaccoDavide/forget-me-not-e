import { invoke } from "@tauri-apps/api/core";
import { isLocalVideoPath } from "../media/videoEmbed";
import { decorateCallouts } from "./callouts";
import { markdownToHtml, rewriteRemoteVideoEmbeds } from "./markdownHtml";
import { renderMermaidInHtml } from "./mermaidRender";
import {
  resolveWikiTarget,
  wikiTargetToPath,
} from "../meta/wiki";
import type { NoteEntry } from "../vault/types";
import {
  resolveBatchNotes,
  type BatchExportScope,
} from "./batchExport";
import type { VaultIndex } from "../meta/types";
import { localVault } from "../vault/api";

const WIKI_FULL_RE =
  /\[\[([^\]|#]+)(?:#([^\]|]*))?(?:\|([^\]]*))?\]\]/g;

const AUDIO_HREF_RE = /\.(wav|mp3|ogg|flac)(?:#.*)?$/i;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function noteHtmlRel(notePath: string): string {
  const p = notePath.replace(/\\/g, "/");
  return p.toLowerCase().endsWith(".md")
    ? `${p.slice(0, -3)}.html`
    : `${p}.html`;
}

/** Relative URL from one site path to another (posix). */
export function relativeUrl(fromPath: string, toPath: string): string {
  const fromParts = fromPath.replace(/\\/g, "/").split("/");
  fromParts.pop();
  const toParts = toPath.replace(/\\/g, "/").split("/");
  let i = 0;
  while (
    i < fromParts.length &&
    i < toParts.length &&
    fromParts[i] === toParts[i]
  ) {
    i += 1;
  }
  const ups = fromParts.length - i;
  const down = toParts.slice(i).join("/");
  const prefix = ups > 0 ? "../".repeat(ups) : "./";
  const joined = `${prefix}${down}`.replace(/^\.\//, "");
  return joined || ".";
}

function normalizeMediaRef(src: string): string | null {
  let s = src.trim().replace(/\\/g, "/");
  if (!s || /^(https?:|data:|asset:|blob:|mailto:)/i.test(s)) return null;
  s = s.replace(/^\.\//, "");
  if (s.startsWith("/")) s = s.slice(1);
  if (!s.toLowerCase().startsWith("media/")) {
    if (s.includes("/")) return s;
    s = `media/${s}`;
  }
  return s;
}

function rewriteWikiToAnchors(
  html: string,
  fromHtmlPath: string,
  notes: NoteEntry[],
): string {
  if (!html.includes("[[")) return html;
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
    if (!value.includes("[[")) continue;
    const parent = textNode.parentElement;
    if (
      parent &&
      (parent.closest("a, code, pre, script") ||
        parent.classList.contains("wiki-link"))
    ) {
      continue;
    }
    const frag = doc.createDocumentFragment();
    let last = 0;
    const re = new RegExp(WIKI_FULL_RE.source, "g");
    let match: RegExpExecArray | null;
    let replaced = false;
    while ((match = re.exec(value))) {
      replaced = true;
      if (match.index > last) {
        frag.appendChild(doc.createTextNode(value.slice(last, match.index)));
      }
      const target = match[1].trim().replace(/\\/g, "/");
      const heading = match[2]?.trim();
      const alias = match[3]?.trim();
      const label = alias || target;
      const resolved = resolveWikiTarget(target, notes);
      const a = doc.createElement("a");
      a.textContent = label;
      if (resolved) {
        let href = relativeUrl(fromHtmlPath, noteHtmlRel(resolved));
        if (heading) href += `#${encodeURIComponent(heading)}`;
        a.setAttribute("href", href);
      } else {
        a.setAttribute("href", relativeUrl(fromHtmlPath, noteHtmlRel(wikiTargetToPath(target))));
        a.className = "wiki-missing";
      }
      frag.appendChild(a);
      last = match.index + match[0].length;
    }
    if (!replaced) continue;
    if (last < value.length) {
      frag.appendChild(doc.createTextNode(value.slice(last)));
    }
    textNode.parentNode?.replaceChild(frag, textNode);
  }
  return doc.body.innerHTML;
}

function rewritePortableMedia(
  html: string,
  fromHtmlPath: string,
  mediaOut: Set<string>,
): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const img of Array.from(doc.querySelectorAll("img[src]"))) {
    const src = img.getAttribute("src");
    if (!src) continue;
    const media = normalizeMediaRef(src);
    if (!media) continue;
    mediaOut.add(media);
    img.setAttribute("src", relativeUrl(fromHtmlPath, media));
  }
  for (const a of Array.from(doc.querySelectorAll("a[href]"))) {
    const href = a.getAttribute("href");
    if (!href || /^(https?:|mailto:|#)/i.test(href)) continue;
    if (
      !AUDIO_HREF_RE.test(href) &&
      !isLocalVideoPath(href) &&
      !normalizeMediaRef(href)?.startsWith("media/")
    ) {
      // markdown link to another .md note
      if (href.toLowerCase().endsWith(".md") || !href.includes("://")) {
        const cleaned = href.replace(/^\.\//, "").replace(/\\/g, "/");
        if (cleaned.toLowerCase().endsWith(".md")) {
          a.setAttribute(
            "href",
            relativeUrl(fromHtmlPath, noteHtmlRel(cleaned)),
          );
        }
      }
      continue;
    }
    const media = normalizeMediaRef(href);
    if (!media) continue;
    mediaOut.add(media);
    if (AUDIO_HREF_RE.test(href)) {
      const audio = doc.createElement("audio");
      audio.setAttribute("controls", "");
      audio.setAttribute("preload", "metadata");
      audio.setAttribute("src", relativeUrl(fromHtmlPath, media));
      a.replaceWith(audio);
    } else if (isLocalVideoPath(href)) {
      const video = doc.createElement("video");
      video.setAttribute("controls", "");
      video.setAttribute("preload", "metadata");
      video.setAttribute("playsinline", "");
      video.setAttribute("src", relativeUrl(fromHtmlPath, media));
      video.className = "preview-video";
      a.replaceWith(video);
    } else {
      a.setAttribute("href", relativeUrl(fromHtmlPath, media));
    }
  }
  // Collect media/ already referenced by rewritten <video src> / <audio src> / <img>
  for (const el of Array.from(
    doc.querySelectorAll("video[src], audio[src], img[src]"),
  )) {
    const src = el.getAttribute("src");
    if (!src) continue;
    const media = normalizeMediaRef(src);
    if (media) mediaOut.add(media);
  }
  return doc.body.innerHTML;
}

const SITE_CSS = `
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
video.preview-video { width: 100%; max-height: 28rem; display: block; background: #000; }
.preview-video-wrap { margin: 0.85rem 0; }
.preview-video-label { font-size: 0.8rem; opacity: 0.7; margin-bottom: 0.35rem; }
.preview-video-frame { position: relative; width: 100%; padding-bottom: 56.25%; height: 0; overflow: hidden; background: #000; }
.preview-video-embed { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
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
.wiki-missing { opacity: 0.7; text-decoration: underline dotted; }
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
.md-mermaid { margin: 1rem 0; overflow: auto; }
nav.site-nav { margin-bottom: 1.5rem; font-size: 0.9rem; }
nav.site-nav a { margin-right: 0.75rem; }
ul.site-index { padding-left: 1.1rem; }
ul.site-index li { margin: 0.35rem 0; }
`;

function wrapPage(title: string, body: string, navHomeRel: string): string {
  const safeTitle = escapeHtml(title || "Note");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${safeTitle}</title>
<style>${SITE_CSS}</style>
</head>
<body>
<nav class="site-nav"><a href="${escapeHtml(navHomeRel)}">Index</a></nav>
<article>
<h1>${safeTitle}</h1>
${body}
</article>
</body>
</html>
`;
}

export type PublishSiteResult = {
  dest: string;
  pageCount: number;
  mediaCount: number;
};

export async function publishStaticSite(opts: {
  notes: NoteEntry[];
  allNotes: NoteEntry[];
  index: VaultIndex;
  scope: BatchExportScope;
  destDir: string;
}): Promise<PublishSiteResult> {
  const selected = resolveBatchNotes(opts.notes, opts.index, opts.scope);
  if (selected.length === 0) {
    throw new Error("No notes to publish");
  }

  const mediaSet = new Set<string>();
  const pages: { path: string; html: string }[] = [];

  for (const note of selected) {
    const htmlPath = noteHtmlRel(note.path);
    const markdown = await localVault.readNote(note.path);
    let body = await markdownToHtml(markdown);
    body = decorateCallouts(body);
    body = await renderMermaidInHtml(body);
    body = rewriteRemoteVideoEmbeds(body);
    body = rewriteWikiToAnchors(body, htmlPath, opts.allNotes);
    body = rewritePortableMedia(body, htmlPath, mediaSet);
    const title = note.name.replace(/\.md$/i, "") || note.path;
    const homeRel = relativeUrl(htmlPath, "index.html");
    pages.push({
      path: htmlPath,
      html: wrapPage(title, body, homeRel),
    });
  }

  const indexItems = selected
    .slice()
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((n) => {
      const href = noteHtmlRel(n.path);
      const label = escapeHtml(n.path.replace(/\.md$/i, ""));
      return `<li><a href="${escapeHtml(href)}">${label}</a></li>`;
    })
    .join("\n");

  const indexHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Vault</title>
<style>${SITE_CSS}</style>
</head>
<body>
<article>
<h1>Vault</h1>
<p>${selected.length} note${selected.length === 1 ? "" : "s"}</p>
<ul class="site-index">
${indexItems}
</ul>
</article>
</body>
</html>
`;

  const media = Array.from(mediaSet).sort();
  await invoke("publish_static_site", {
    dest: opts.destDir,
    pages,
    media,
    indexHtml,
  });

  return {
    dest: opts.destDir,
    pageCount: pages.length,
    mediaCount: media.length,
  };
}
