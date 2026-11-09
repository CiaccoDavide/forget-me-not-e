import { stripLockFencesForIndex } from "../crypto/tmnLock";
import {
  assembleCorpus,
  emptySearchCorpus,
  searchDocFromMarkdown,
} from "../search/corpus";
import type { SearchCorpus, SearchDoc } from "../search/types";
import { parseEvents } from "../events/parse";
import type { EventItem } from "../events/types";
import { parseTasks } from "../tasks/parse";
import type { TaskItem } from "../tasks/types";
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
import { createWikiResolver, parseWikiLinks, type WikiResolver } from "./wiki";

export type CachedNote = {
  modifiedMs: number;
  indexed: IndexedNote;
  doc: SearchDoc;
  tasks: TaskItem[];
  events: EventItem[];
};

export type VaultCache = Map<string, CachedNote>;

export type VaultData = {
  index: VaultIndex;
  corpus: SearchCorpus;
  tasks: TaskItem[];
  events: EventItem[];
  /** Notes that couldn't be read this pass (left out, retried next time) — #54. */
  readErrors: string[];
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
  allEntries: NoteEntry[] | WikiResolver,
): IndexedNote {
  const resolve =
    typeof allEntries === "function" ? allEntries : createWikiResolver(allEntries);
  const { meta, body } = parseFrontmatter(stripLockFencesForIndex(markdown));
  const wikiTargets = parseWikiLinks(body);
  const wikiPaths = resolveWikiPaths(wikiTargets, resolve);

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

function resolveWikiPaths(targets: string[], resolve: WikiResolver): string[] {
  return targets.map(resolve).filter((p): p is string => Boolean(p));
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

function emptyCached(entry: NoteEntry): CachedNote {
  return {
    modifiedMs: entry.modifiedMs ?? 0,
    indexed: {
      path: entry.path,
      name: entry.name,
      tags: [],
      tagKeys: [],
      category: null,
      wikiTargets: [],
      wikiPaths: [],
    },
    doc: { path: entry.path, name: entry.name, lines: [] },
    tasks: [],
    events: [],
  };
}

export async function patchVaultData(
  list: NoteEntry[],
  cache: VaultCache,
  opts?: {
    forcePaths?: Set<string>;
    contentOverrides?: Map<string, string>;
  },
): Promise<VaultData> {
  const force = opts?.forcePaths;
  const overrides = opts?.contentOverrides;
  const readErrors: string[] = [];
  const live = new Set(list.map((e) => e.path));

  for (const path of [...cache.keys()]) {
    if (!live.has(path)) cache.delete(path);
  }
  // One resolver per refresh instead of scanning the list per link (#45).
  const resolve = createWikiResolver(list);

  // Batch-read everything that needs (re)indexing up front: one IPC call per
  // chunk instead of one per note (#45). Overrides need no read.
  const needsRead = (entry: NoteEntry) => {
    const prev = cache.get(entry.path);
    return (
      !overrides?.has(entry.path) &&
      (Boolean(force?.has(entry.path)) || !prev || prev.modifiedMs !== (entry.modifiedMs ?? 0))
    );
  };
  const prefetched = new Map<string, string | null>();
  const toRead = list.filter(needsRead).map((e) => e.path);
  if (toRead.length > 1 && localVault.readNotes) {
    for (let i = 0; i < toRead.length; i += 200) {
      const chunk = toRead.slice(i, i + 200);
      try {
        const bodies = await localVault.readNotes(chunk);
        chunk.forEach((p, j) => prefetched.set(p, bodies[j] ?? null));
      } catch {
        /* fall back to per-note reads below */
      }
    }
  }
  const readOne = async (path: string): Promise<string> => {
    if (prefetched.has(path)) {
      const body = prefetched.get(path);
      if (body == null) throw new Error(`unreadable: ${path}`);
      return body;
    }
    return localVault.readNote(path);
  };

  for (const entry of list) {
    const mtime = entry.modifiedMs ?? 0;
    const prev = cache.get(entry.path);
    const must =
      Boolean(force?.has(entry.path)) ||
      Boolean(overrides?.has(entry.path)) ||
      !prev ||
      prev.modifiedMs !== mtime;

    if (!must && prev) {
      // Keep cached; still refresh name if renamed in place.
      if (prev.indexed.name !== entry.name) {
        prev.indexed = { ...prev.indexed, name: entry.name };
        prev.doc = { ...prev.doc, name: entry.name };
      }
      continue;
    }

    try {
      const markdown =
        overrides?.get(entry.path) ?? (await readOne(entry.path));
      cache.set(entry.path, {
        modifiedMs: mtime,
        indexed: indexNote(entry, markdown, resolve),
        doc: searchDocFromMarkdown(entry, markdown),
        tasks: parseTasks(markdown, entry.path),
        events: parseEvents(markdown, entry.path),
      });
    } catch {
      // Don't cache the failure: retry on the next refresh, and report it.
      cache.delete(entry.path);
      readErrors.push(entry.path);
    }
  }

  // Wiki resolution depends on the full note list, so re-resolve each note's
  // cached link targets (map lookups) instead of re-parsing every note (#45).
  const indexed: IndexedNote[] = [];
  const docs: SearchDoc[] = [];
  const tasks: TaskItem[] = [];
  const events: EventItem[] = [];
  for (const entry of list) {
    const c = cache.get(entry.path) ?? emptyCached(entry);
    c.indexed = {
      ...c.indexed,
      wikiPaths: resolveWikiPaths(c.indexed.wikiTargets, resolve),
    };
    indexed.push(c.indexed);
    docs.push(c.doc);
    tasks.push(...c.tasks);
    events.push(...(c.events ?? []));
  }

  return {
    index: assembleIndex(indexed),
    corpus: assembleCorpus(docs),
    tasks,
    events,
    readErrors,
  };
}

export async function buildVaultData(
  entries?: NoteEntry[],
  cache?: VaultCache,
): Promise<VaultData> {
  const list = entries ?? (await localVault.listNotes());
  const map = cache ?? new Map();
  return patchVaultData(list, map);
}

export async function buildVaultIndex(
  entries?: NoteEntry[],
): Promise<VaultIndex> {
  const data = await buildVaultData(entries);
  return data.index;
}

export { emptySearchCorpus };
