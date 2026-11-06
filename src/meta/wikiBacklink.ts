/** Helpers for appending reciprocal [[wiki]] backlinks. */

export function notePathToWikiStem(path: string): string {
  const base = path.replace(/\\/g, "/").split("/").pop() ?? path;
  return base.replace(/\.md$/i, "") || "Untitled";
}

/** True if body already has a wiki pointing at stem (case-fold; ignores heading/alias). */
export function hasWikiLink(body: string, stem: string): boolean {
  const want = stem.trim().replace(/\\/g, "/").replace(/\.md$/i, "").toLowerCase();
  if (!want) return false;
  const re = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    const target = m[1].trim().replace(/\\/g, "/").replace(/\.md$/i, "").toLowerCase();
    if (target === want) return true;
    // path-style wiki: Projects/Foo vs Foo
    if (target.split("/").pop() === want) return true;
  }
  return false;
}

/**
 * Append `[[stem]]` under `## Links` (create section if needed).
 * Returns body unchanged if the link already exists.
 */
export function appendBacklink(body: string, stem: string): string {
  const cleaned = stem.trim().replace(/\\/g, "/").replace(/\.md$/i, "");
  if (!cleaned) return body;
  if (hasWikiLink(body, cleaned)) return body;

  const linkLine = `[[${cleaned}]]`;
  const headingRe = /^##\s+Links\s*$/im;
  const match = body.match(headingRe);
  if (match && match.index != null) {
    const afterHeading = match.index + match[0].length;
    const rest = body.slice(afterHeading);
    const nextHeading = rest.search(/\n##\s+/);
    const sectionEnd = nextHeading >= 0 ? afterHeading + nextHeading : body.length;
    const before = body.slice(0, sectionEnd).replace(/\s*$/, "");
    const after = body.slice(sectionEnd);
    const mid = `${before}\n\n${linkLine}\n`;
    return after ? `${mid}${after.startsWith("\n") ? after : `\n${after}`}` : mid;
  }

  const base = body.replace(/\s*$/, "");
  if (!base.trim()) {
    return `# Untitled\n\n## Links\n\n${linkLine}\n`;
  }
  return `${base}\n\n## Links\n\n${linkLine}\n`;
}
