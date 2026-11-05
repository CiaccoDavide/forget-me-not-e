import {
  assembleCorpus,
  emptySearchCorpus,
  searchDocFromMarkdown,
} from "../search/corpus";
import type { SearchCorpus, SearchDoc } from "../search/types";
import { localVault } from "../vault/api";
import type { NoteEntry } from "../vault/types";
import { parseFrontmatter, tagKey } from "./frontmatter";
import type {
  CategoryStat,
  GraphEdge,
  IndexedNote,
  TagStat,
  VaultIndex,
} from "./types";
import { parseWikiLinks, resolveWikiTarget } from "./wiki";

export type VaultData = {
  index: VaultIndex;
  corpus: SearchCorpus;
};

export function emptyVaultIndex(): VaultIndex {
  return {
    notes: [],
    byPath: new Map(),
    tags: [],
    categories: [],
    edges: [],
  };
}

export function indexNote(
  entry: NoteEntry,
  markdown: string,
  allEntries: NoteEntry[],
): IndexedNote {
  const { meta, body } = parseFrontmatter(markdown);
  const wikiTargets = parseWikiLinks(body);
  const wikiPaths = wikiTargets
    .map((t) => resolveWikiTarget(t, allEntries))
    .filter((p): p is string => Boolean(p));

  return {
    path: entry.path,
    name: entry.name,
    tags: meta.tags,
    tagKeys: meta.tags.map(tagKey),
    category: meta.category,
    wikiTargets,
    wikiPaths,
  };
}

export function assembleIndex(indexed: IndexedNote[]): VaultIndex {
  const byPath = new Map(indexed.map((n) => [n.path, n]));
  const tagMap = new Map<string, TagStat>();
  const categoryMap = new Map<string, CategoryStat>();

  for (const note of indexed) {
    for (let i = 0; i < note.tags.length; i += 1) {
      const label = note.tags[i];
      const key = note.tagKeys[i];
      const existing = tagMap.get(key);
      if (existing) existing.count += 1;
      else tagMap.set(key, { key, label, count: 1 });
    }
    const cat = note.category?.trim();
    if (cat) {
      const existing = categoryMap.get(cat.toLowerCase());
      if (existing) existing.count += 1;
      else categoryMap.set(cat.toLowerCase(), { label: cat, count: 1 });
    }
  }

  const edges: GraphEdge[] = [];
  const edgeSeen = new Set<string>();

  const addEdge = (from: string, to: string, kind: GraphEdge["kind"]) => {
    if (from === to) return;
    const a = from < to ? from : to;
    const b = from < to ? to : from;
    const key = `${kind}:${a}|${b}`;
    if (edgeSeen.has(key)) return;
    edgeSeen.add(key);
    edges.push({ from: a, to: b, kind });
  };

  for (const note of indexed) {
    for (const target of note.wikiPaths) {
      addEdge(note.path, target, "wiki");
    }
  }

  // Shared-tag edges: connect notes that share a tag (cap pairs per tag)
  const byTag = new Map<string, string[]>();
  for (const note of indexed) {
    for (const key of note.tagKeys) {
      const list = byTag.get(key) ?? [];
      list.push(note.path);
      byTag.set(key, list);
    }
  }
  for (const paths of byTag.values()) {
    const capped = paths.slice(0, 40);
    for (let i = 0; i < capped.length; i += 1) {
      for (let j = i + 1; j < capped.length; j += 1) {
        addEdge(capped[i], capped[j], "tag");
      }
    }
  }

  const tags = [...tagMap.values()].sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label),
  );
  const categories = [...categoryMap.values()].sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label),
  );

  return { notes: indexed, byPath, tags, categories, edges };
}

export async function buildVaultData(
  entries?: NoteEntry[],
): Promise<VaultData> {
  const list = entries ?? (await localVault.listNotes());
  const indexed: IndexedNote[] = [];
  const docs: SearchDoc[] = [];
  for (const entry of list) {
    try {
      const markdown = await localVault.readNote(entry.path);
      indexed.push(indexNote(entry, markdown, list));
      docs.push(searchDocFromMarkdown(entry, markdown));
    } catch {
      indexed.push({
        path: entry.path,
        name: entry.name,
        tags: [],
        tagKeys: [],
        category: null,
        wikiTargets: [],
        wikiPaths: [],
      });
      docs.push({ path: entry.path, name: entry.name, lines: [] });
    }
  }
  return {
    index: assembleIndex(indexed),
    corpus: assembleCorpus(docs),
  };
}

export async function buildVaultIndex(
  entries?: NoteEntry[],
): Promise<VaultIndex> {
  const data = await buildVaultData(entries);
  return data.index;
}

export { emptySearchCorpus };
