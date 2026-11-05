const WIKI_RE = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;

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
