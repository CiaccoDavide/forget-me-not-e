const WIKI_RE = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;

/** Captures target, optional heading, optional alias. */
const WIKI_FULL_RE =
  /\[\[([^\]|#]+)(?:#([^\]|]*))?(?:\|([^\]]*))?\]\]/g;

export function parseWikiLinks(body: string): string[] {
  const targets: string[] = [];
  const seen = new Set<string>();
  let match: RegExpExecArray | null;
  const re = new RegExp(WIKI_RE.source, "g");
  while ((match = re.exec(body))) {
    const target = match[1].trim().replace(/\\/g, "/");
    const key = target.toLowerCase();
    if (!target || seen.has(key)) continue;
    seen.add(key);
    targets.push(target);
  }
  return targets;
}

/** Suggested vault-relative path for a missing wiki target. */
export function wikiTargetToPath(target: string): string {
  let cleaned = target.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  cleaned = cleaned.replace(/\.\./g, "").replace(/\/+/g, "/");
  if (!cleaned) cleaned = "Untitled";
  if (!cleaned.toLowerCase().endsWith(".md")) cleaned = `${cleaned}.md`;
  return cleaned;
}

export function resolveWikiTarget(
  target: string,
  notes: { path: string; name: string }[],
): string | null {
  const cleaned = target.replace(/\.md$/i, "").replace(/\\/g, "/");
  const lower = cleaned.toLowerCase();

  const byPath = notes.find(
    (n) =>
      n.path.replace(/\.md$/i, "").toLowerCase() === lower ||
      n.path.toLowerCase() === `${lower}.md`,
  );
  if (byPath) return byPath.path;

  const byStem = notes.find(
    (n) => n.name.toLowerCase() === lower.split("/").pop(),
  );
  return byStem?.path ?? null;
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
      cur.classList?.contains("wiki-missing")
    ) {
      return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

/** Replace `[[wiki]]` text in HTML with styled spans (run after sanitize). */
export function decorateWikiLinks(
  html: string,
  notes: { path: string; name: string }[],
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
    if (isSkippedParent(textNode.parentElement)) continue;

    const frag = doc.createDocumentFragment();
    let last = 0;
    const re = new RegExp(WIKI_FULL_RE.source, "g");
    let match: RegExpExecArray | null;
    let replaced = false;
    while ((match = re.exec(value))) {
      // Leave `![[…]]` for transclusion decorate (or as literal).
      if (match.index > 0 && value[match.index - 1] === "!") {
        continue;
      }
      replaced = true;
      if (match.index > last) {
        frag.appendChild(doc.createTextNode(value.slice(last, match.index)));
      }
      const target = match[1].trim().replace(/\\/g, "/");
      const alias = match[3]?.trim();
      const label = alias || target;
      const resolved = resolveWikiTarget(target, notes);
      const span = doc.createElement("span");
      if (resolved) {
        span.className = "wiki-link";
        span.setAttribute("data-wiki-path", resolved);
        span.setAttribute("role", "link");
        span.setAttribute("tabindex", "0");
        span.title = resolved;
      } else {
        span.className = "wiki-missing";
        span.setAttribute("data-wiki-target", target);
        span.setAttribute("role", "link");
        span.setAttribute("tabindex", "0");
        span.title = `Create note: ${target}`;
      }
      span.textContent = label;
      frag.appendChild(span);
      last = match.index + match[0].length;
    }
    if (!replaced) continue;
    // Include any trailing text and skipped `![[…]]` spans after the last wiki.
    if (last < value.length) {
      frag.appendChild(doc.createTextNode(value.slice(last)));
    }
    textNode.parentNode?.replaceChild(frag, textNode);
  }

  return doc.body.innerHTML;
}
