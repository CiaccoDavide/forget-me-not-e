/** Minimal Keep-a-Changelog section parser for What's New. */

export type ChangelogSection = {
  version: string;
  date: string | null;
  body: string;
};

export type ChangelogGroup = {
  title: string;
  items: string[];
};

/** Split a section body into `### Heading` groups of bullet items. */
export function parseChangelogBody(body: string): ChangelogGroup[] {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const groups: ChangelogGroup[] = [];
  let current: ChangelogGroup | null = null;

  for (const raw of lines) {
    const line = raw.trimEnd();
    const heading = line.match(/^###\s+(.+?)\s*$/);
    if (heading) {
      current = { title: heading[1]!.trim(), items: [] };
      groups.push(current);
      continue;
    }
    const bullet = line.match(/^[-*]\s+(.+)$/);
    if (bullet) {
      if (!current) {
        current = { title: "", items: [] };
        groups.push(current);
      }
      current.items.push(bullet[1]!.trim());
      continue;
    }
    if (!line.trim()) continue;
    if (!current) {
      current = { title: "", items: [] };
      groups.push(current);
    }
    if (current.items.length > 0) {
      const last = current.items.length - 1;
      current.items[last] = `${current.items[last]} ${line.trim()}`;
    } else {
      current.items.push(line.trim());
    }
  }

  return groups.filter((g) => g.items.length > 0);
}

export function parseChangelog(md: string): ChangelogSection[] {
  const sections: ChangelogSection[] = [];
  const re = /^## \[([^\]]+)\](?:\s+[—–-]\s+(\d{4}-\d{2}-\d{2}))?\s*$/gm;
  const matches: { version: string; date: string | null; index: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(md))) {
    matches.push({
      version: m[1]!.trim(),
      date: m[2] ?? null,
      index: m.index,
    });
  }
  for (let i = 0; i < matches.length; i += 1) {
    const cur = matches[i]!;
    const end = matches[i + 1]?.index ?? md.length;
    const raw = md.slice(cur.index, end);
    const firstNl = raw.indexOf("\n");
    const body = (firstNl >= 0 ? raw.slice(firstNl + 1) : "").trim();
    if (cur.version.toLowerCase() === "unreleased") continue;
    sections.push({ version: cur.version, date: cur.date, body });
  }
  return sections;
}

/** Sections newer than `lastSeen` (semver-ish string compare via version tokens). */
export function sectionsSince(
  sections: ChangelogSection[],
  lastSeen: string | null,
  currentVersion: string,
): ChangelogSection[] {
  if (!lastSeen || lastSeen === currentVersion) {
    const cur = sections.find((s) => s.version === currentVersion);
    return cur ? [cur] : sections.slice(0, 1);
  }
  const out: ChangelogSection[] = [];
  for (const s of sections) {
    if (s.version === lastSeen) break;
    out.push(s);
    if (out.length >= 6) break;
  }
  return out.length > 0 ? out : sections.slice(0, 1);
}

export function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, "").split(/[.+-]/).map((x) => parseInt(x, 10) || 0);
  const pb = b.replace(/^v/i, "").split(/[.+-]/).map((x) => parseInt(x, 10) || 0);
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i += 1) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/**
 * What to show at startup (#203). First run (nothing recorded) shows
 * nothing and records the installed version, so brand-new users don't
 * get a changelog; after an upgrade the new releases show until dismissed.
 */
export function whatsNewPlan(
  sections: ChangelogSection[],
  lastSeen: string | null,
  currentVersion: string,
): { sections: ChangelogSection[]; markSeen: string | null } {
  if (!lastSeen) return { sections: [], markSeen: currentVersion };
  if (lastSeen === currentVersion) return { sections: [], markSeen: null };
  return { sections: sectionsSince(sections, lastSeen, currentVersion), markSeen: null };
}

const MOBILE = new Set(["android", "ios"]);
const DESKTOP = new Set(["macos", "windows", "linux"]);

/**
 * Platform tag at the start of a changelog entry ("Android: …",
 * "Desktop: …", "macOS: …", "Phone shell: …"); null when untagged.
 */
function entryPlatforms(item: string): Set<string> | null {
  const m = /^(Android|iOS|Phone[^:]{0,24}|Desktop|macOS|Windows|Linux):\s/.exec(item);
  if (!m) return null;
  const tag = m[1]!;
  if (tag === "Android") return new Set(["android"]);
  if (tag === "iOS") return new Set(["ios"]);
  if (tag.startsWith("Phone")) return MOBILE;
  if (tag === "Desktop") return DESKTOP;
  return new Set([tag.toLowerCase()]);
}

/** Whether a changelog entry applies on `os` (`currentPlatform()`). */
export function entryAppliesTo(item: string, os: string): boolean {
  const platforms = entryPlatforms(item);
  if (!platforms) return true;
  if (!MOBILE.has(os) && !DESKTOP.has(os)) return true; // unknown: show all
  return platforms.has(os);
}

/** Drop entries for other platforms, then groups left empty. */
export function filterGroupsForPlatform(
  groups: ChangelogGroup[],
  os: string,
): ChangelogGroup[] {
  return groups
    .map((g) => ({ ...g, items: g.items.filter((item) => entryAppliesTo(item, os)) }))
    .filter((g) => g.items.length > 0);
}
