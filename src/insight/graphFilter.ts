import type { GraphEdge, IndexedNote } from "../meta/types";

export type InsightMapMode =
  | "all"
  | "tag"
  | "folder"
  | "openTasks"
  | "wikiOnly";

export function normalizeInsightMapMode(
  value: string | null | undefined,
): InsightMapMode {
  const v = value?.trim();
  if (
    v === "tag" ||
    v === "folder" ||
    v === "openTasks" ||
    v === "wikiOnly"
  ) {
    return v;
  }
  return "all";
}

function underFolder(path: string, prefix: string): boolean {
  const p = path.replace(/\\/g, "/");
  const f = prefix.replace(/\\/g, "/").replace(/\/+$/, "");
  if (!f) return true;
  return p === f || p.startsWith(`${f}/`);
}

export function filterGraph(input: {
  notes: IndexedNote[];
  edges: GraphEdge[];
  mode: InsightMapMode;
  tagKey?: string | null;
  folderPrefix?: string | null;
  openTaskPaths?: Set<string>;
  maxNodes?: number;
}): { notes: IndexedNote[]; edges: GraphEdge[]; truncated: boolean } {
  const maxNodes = input.maxNodes ?? 200;
  const { mode } = input;

  let notes = input.notes;
  let edges = input.edges;

  if (mode === "tag") {
    const key = input.tagKey?.trim().toLowerCase() ?? "";
    if (key) {
      notes = notes.filter((n) => n.tagKeys.includes(key));
    } else {
      notes = [];
    }
  } else if (mode === "folder") {
    const prefix = input.folderPrefix?.trim() ?? "";
    if (prefix) {
      notes = notes.filter((n) => underFolder(n.path, prefix));
    } else {
      notes = [];
    }
  } else if (mode === "openTasks") {
    const paths = input.openTaskPaths ?? new Set<string>();
    notes = notes.filter((n) => paths.has(n.path));
  } else if (mode === "wikiOnly") {
    edges = edges.filter((e) => e.kind === "wiki");
    const connected = new Set<string>();
    for (const e of edges) {
      connected.add(e.from);
      connected.add(e.to);
    }
    notes = notes.filter((n) => connected.has(n.path));
  }

  if (mode !== "wikiOnly" && mode !== "all") {
    const allow = new Set(notes.map((n) => n.path));
    edges = edges.filter((e) => allow.has(e.from) && allow.has(e.to));
  } else if (mode === "all") {
    // keep all edges; capped below
  }

  const truncated = notes.length > maxNodes;
  if (truncated) {
    notes = notes.slice(0, maxNodes);
  }
  const visible = new Set(notes.map((n) => n.path));
  edges = edges.filter((e) => visible.has(e.from) && visible.has(e.to));

  return { notes, edges, truncated };
}

/** Find notes in the current graph set by name or path (#95). */
export function matchGraphNotes<T extends { path: string; name: string }>(
  notes: readonly T[],
  query: string,
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return notes.filter(
    (n) =>
      n.name.toLowerCase().includes(q) || n.path.toLowerCase().includes(q),
  );
}
