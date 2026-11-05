import type { IndexedNote } from "./types";

function normPath(path: string): string {
  return path.replace(/\\/g, "/").toLowerCase();
}

/** Notes that link to `notePath` via resolved `[[wiki]]` targets. */
export function backlinksFor(
  notePath: string,
  notes: IndexedNote[],
): IndexedNote[] {
  const target = normPath(notePath);
  return notes
    .filter((n) => normPath(n.path) !== target)
    .filter((n) => n.wikiPaths.some((p) => normPath(p) === target))
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name));
}
