import { localVault } from "../vault/api";
import { parseFrontmatter, setFrontmatter, tagKey } from "./frontmatter";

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
