/** Turn fenced mermaid code blocks into `.md-mermaid` hosts; render SVG with mermaid. */

export function promoteMermaidBlocks(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const code of Array.from(
    doc.querySelectorAll("pre > code.language-mermaid"),
  )) {
    const pre = code.parentElement;
    if (!pre) continue;
    const source = code.textContent ?? "";
    const wrap = doc.createElement("div");
    wrap.className = "md-mermaid";
    wrap.setAttribute("data-mermaid", source);
    const fallback = doc.createElement("pre");
    fallback.className = "md-mermaid-source";
    fallback.textContent = source;
    wrap.appendChild(fallback);
    pre.replaceWith(wrap);
  }
  return doc.body.innerHTML;
}

let mermaidId = 0;

/** Render `.md-mermaid` nodes inside a root element (preview). */
export async function renderMermaidInElement(
  root: HTMLElement,
): Promise<void> {
  const nodes = Array.from(root.querySelectorAll(".md-mermaid"));
  if (nodes.length === 0) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    // Still render static SVG; mermaid itself is not animated by default.
  }
  try {
    const mermaid = (await import("mermaid")).default;
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "neutral",
    });
    for (const node of nodes) {
      if (node.querySelector("svg")) continue;
      const source =
        node.getAttribute("data-mermaid") ??
        node.querySelector(".md-mermaid-source")?.textContent ??
        "";
      if (!source.trim()) continue;
      const id = `tmn-mmd-${++mermaidId}`;
      try {
        const { svg } = await mermaid.render(id, source);
        node.innerHTML = svg;
      } catch {
        // leave source pre visible
      }
    }
  } catch {
    // mermaid failed to load
  }
}

/** Replace mermaid hosts in an HTML string with inline SVG (for export). */
export async function renderMermaidInHtml(html: string): Promise<string> {
  const promoted = promoteMermaidBlocks(html);
  const doc = new DOMParser().parseFromString(promoted, "text/html");
  const nodes = Array.from(doc.querySelectorAll(".md-mermaid"));
  if (nodes.length === 0) return promoted;
  try {
    const mermaid = (await import("mermaid")).default;
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "neutral",
    });
    for (const node of nodes) {
      const source =
        node.getAttribute("data-mermaid") ??
        node.querySelector(".md-mermaid-source")?.textContent ??
        "";
      if (!source.trim()) continue;
      const id = `tmn-mmd-export-${++mermaidId}`;
      try {
        const { svg } = await mermaid.render(id, source);
        const holder = doc.createElement("div");
        holder.className = "md-mermaid";
        holder.innerHTML = svg;
        node.replaceWith(holder);
      } catch {
        // keep source
      }
    }
  } catch {
    return promoted;
  }
  return doc.body.innerHTML;
}
