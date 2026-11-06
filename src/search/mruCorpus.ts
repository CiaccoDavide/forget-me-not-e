import { listNotesAt, readNoteAt } from "../vault/api";
import { assembleCorpus, searchDocFromMarkdown } from "./corpus";
import type { SearchCorpus } from "./types";

const MAX_MRU = 5;
const MAX_NOTES_PER_VAULT = 400;

function vaultLabel(absPath: string): string {
  const parts = absPath.replace(/\\/g, "/").split("/").filter(Boolean);
  return parts[parts.length - 1] || absPath;
}

/** Build search corpora for recent vaults (excluding the open vault). */
export async function buildMruCorpora(
  recentVaults: string[],
  currentVault: string,
): Promise<{ vaultPath: string; label: string; corpus: SearchCorpus }[]> {
  const current = currentVault.replace(/\\/g, "/").replace(/\/$/, "");
  const roots = recentVaults
    .map((p) => p.replace(/\\/g, "/").replace(/\/$/, ""))
    .filter((p) => p && p !== current)
    .slice(0, MAX_MRU);

  const out: { vaultPath: string; label: string; corpus: SearchCorpus }[] = [];
  for (const root of roots) {
    try {
      const notes = (await listNotesAt(root)).slice(0, MAX_NOTES_PER_VAULT);
      const docs = [];
      for (const note of notes) {
        try {
          const md = await readNoteAt(root, note.path);
          docs.push(searchDocFromMarkdown(note, md));
        } catch {
          // skip unreadable
        }
      }
      out.push({
        vaultPath: root,
        label: vaultLabel(root),
        corpus: assembleCorpus(docs),
      });
    } catch {
      // skip missing vaults
    }
  }
  return out;
}
