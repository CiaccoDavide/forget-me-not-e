import { localVault } from "../vault/api";
import { parseFrontmatter, setFrontmatter, tagKey } from "./frontmatter";

/** Pure frontmatter patch for bulk note tagging (#124). Returns null if unchanged. */
export function patchNoteTags(
  markdown: string,
  op:
    | { kind: "add"; tag: string }
    | { kind: "remove"; tag: string }
    | { kind: "category"; category: string | null },
): string | null {
  const { meta } = parseFrontmatter(markdown);
  if (op.kind === "category") {
    const next = setFrontmatter(markdown, { category: op.category });
    return next === markdown ? null : next;
  }
  const want = tagKey(op.tag);
  if (!want && op.kind === "add") return null;
  if (op.kind === "add") {
    if (meta.tags.some((t) => tagKey(t) === want)) return null;
    const label = op.tag.trim();
    if (!label) return null;
    return setFrontmatter(markdown, { tags: [...meta.tags, label] });
  }
  if (!meta.tags.some((t) => tagKey(t) === want)) return null;
  return setFrontmatter(markdown, {
    tags: meta.tags.filter((t) => tagKey(t) !== want),
  });
}

export type BulkNoteOpFailure = { path: string; error: string };

export type BulkTagResult = {
  changed: string[];
  failures: BulkNoteOpFailure[];
  /** Previous markdown for undo. */
  previous: Map<string, string>;
};

async function applyTagOpToPaths(
  paths: readonly string[],
  op:
    | { kind: "add"; tag: string }
    | { kind: "remove"; tag: string }
    | { kind: "category"; category: string | null },
): Promise<BulkTagResult> {
  const changed: string[] = [];
  const failures: BulkNoteOpFailure[] = [];
  const previous = new Map<string, string>();
  for (const path of paths) {
    try {
      const markdown = await localVault.readNote(path);
      const next = patchNoteTags(markdown, op);
      if (!next) continue;
      await localVault.writeNote(path, next);
      previous.set(path, markdown);
      changed.push(path);
    } catch (err) {
      failures.push({
        path,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return { changed, failures, previous };
}

export function addTagToNotes(
  paths: readonly string[],
  tag: string,
): Promise<BulkTagResult> {
  return applyTagOpToPaths(paths, { kind: "add", tag });
}

export function removeTagFromNotes(
  paths: readonly string[],
  tag: string,
): Promise<BulkTagResult> {
  return applyTagOpToPaths(paths, { kind: "remove", tag });
}

export function setCategoryOnNotes(
  paths: readonly string[],
  category: string | null,
): Promise<BulkTagResult> {
  return applyTagOpToPaths(paths, { kind: "category", category });
}

export async function renameTagAcrossVault(
  fromLabel: string,
  toLabel: string,
): Promise<number> {
  const from = tagKey(fromLabel);
  const to = toLabel.trim();
  if (!from || !to) return 0;

  const notes = await localVault.listNotes();
  let changed = 0;

  for (const note of notes) {
    const markdown = await localVault.readNote(note.path);
    const { meta } = parseFrontmatter(markdown);
    if (!meta.tags.some((t) => tagKey(t) === from)) continue;

    const nextTags = meta.tags
      .map((t) => (tagKey(t) === from ? to : t))
      .filter((t, i, arr) => tagKey(t) && arr.findIndex((x) => tagKey(x) === tagKey(t)) === i);

    const next = setFrontmatter(markdown, { tags: nextTags });
    if (next !== markdown) {
      await localVault.writeNote(note.path, next);
      changed += 1;
    }
  }

  return changed;
}

export async function mergeTagAcrossVault(
  fromLabel: string,
  intoLabel: string,
): Promise<number> {
  const from = tagKey(fromLabel);
  const into = intoLabel.trim();
  if (!from || !into || from === tagKey(into)) return 0;

  const notes = await localVault.listNotes();
  let changed = 0;

  for (const note of notes) {
    const markdown = await localVault.readNote(note.path);
    const { meta } = parseFrontmatter(markdown);
    if (!meta.tags.some((t) => tagKey(t) === from)) continue;

    const nextTags = meta.tags
      .filter((t) => tagKey(t) !== from)
      .concat(into)
      .filter((t, i, arr) => arr.findIndex((x) => tagKey(x) === tagKey(t)) === i);

    const next = setFrontmatter(markdown, { tags: nextTags });
    if (next !== markdown) {
      await localVault.writeNote(note.path, next);
      changed += 1;
    }
  }

  return changed;
}
