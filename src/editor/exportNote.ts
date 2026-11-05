import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { markdownToHtml, rewriteLocalImageSrcs } from "./markdownHtml";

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
): Promise<string> {
  const body = await rewriteLocalImageSrcs(await markdownToHtml(markdown));
  const safeTitle = escapeHtml(title || "Note");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${safeTitle}</title>
<style>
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
): Promise<string | null> {
  const stem = noteName.replace(/\.md$/i, "") || "note";
  const dest = await save({
    title: "Export note as HTML",
    defaultPath: `${stem}.html`,
    filters: [{ name: "HTML", extensions: ["html"] }],
  });
  if (!dest) return null;
  const html = await buildStandaloneNoteHtml(stem, markdown);
  await invoke("write_text_file", { path: dest, contents: html });
  return dest;
}

export async function printNoteAsPdf(
  noteName: string,
  markdown: string,
): Promise<void> {
  const stem = noteName.replace(/\.md$/i, "") || "note";
  const html = await buildStandaloneNoteHtml(stem, markdown);
  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank", "noopener,noreferrer");
  if (!win) {
    URL.revokeObjectURL(url);
    throw new Error("Popup blocked — allow popups to print / save as PDF.");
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
  // Fallback revoke if afterprint never fires
  window.setTimeout(cleanup, 120_000);
}
