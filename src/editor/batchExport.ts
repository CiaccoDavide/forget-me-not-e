import { tagKey } from "../meta/frontmatter";
import type { VaultIndex } from "../meta/types";
import { exportNotesHtmlZip } from "../sync/api";
import { localVault } from "../vault/api";
import type { NoteEntry } from "../vault/types";
import { buildStandaloneNoteHtml } from "./exportNote";

export type BatchExportScope =
  | { kind: "folder"; folder: string }
  | { kind: "tag"; tag: string }
  | { kind: "all" };

function noteInFolder(path: string, folder: string): boolean {
  const p = path.replace(/\\/g, "/");
  const f = folder.replace(/\\/g, "/").replace(/\/$/, "");
  if (!f) return !p.includes("/");
  return p === f || p.startsWith(`${f}/`);
}

export function resolveBatchNotes(
  notes: NoteEntry[],
  index: VaultIndex,
  scope: BatchExportScope,
): NoteEntry[] {
  if (scope.kind === "all") return notes.slice();
  if (scope.kind === "folder") {
    return notes.filter((n) => noteInFolder(n.path, scope.folder));
  }
  const key = tagKey(scope.tag);
  return notes.filter((n) => {
    const indexed = index.byPath.get(n.path);
    return indexed?.tagKeys.includes(key) ?? false;
  });
}

function htmlZipName(notePath: string): string {
  const p = notePath.replace(/\\/g, "/");
  return p.toLowerCase().endsWith(".md")
    ? `${p.slice(0, -3)}.html`
    : `${p}.html`;
}

/** Build HTML for each note and zip to `dest`. */
export async function batchExportHtmlZip(
  notes: NoteEntry[],
  dest: string,
): Promise<{ path: string; count: number }> {
  const bodies = new Map<string, string>();
  for (const note of notes) {
    bodies.set(note.path, await localVault.readNote(note.path));
  }
  const noteRefs = notes.map((n) => ({ path: n.path, name: n.name }));
  const entries = [];
  for (const note of notes) {
    const body = bodies.get(note.path) ?? "";
    const html = await buildStandaloneNoteHtml(note.name, body, {
      notes: noteRefs,
      bodies,
    });
    entries.push({ name: htmlZipName(note.path), html });
  }
  const path = await exportNotesHtmlZip(dest, entries);
  return { path, count: entries.length };
}
