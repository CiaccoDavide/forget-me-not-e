import type { NoteEntry, NoteSort } from "./types";

export type TreeNode =
  | {
      kind: "folder";
      path: string;
      name: string;
      children: TreeNode[];
    }
  | {
      kind: "note";
      path: string;
      name: string;
      entry: NoteEntry;
    };

function ensureFolder(
  map: Map<string, TreeNode & { kind: "folder" }>,
  folderPath: string,
): TreeNode & { kind: "folder" } {
  let node = map.get(folderPath);
  if (node) return node;
  const name = folderPath.includes("/")
    ? folderPath.slice(folderPath.lastIndexOf("/") + 1)
    : folderPath;
  node = { kind: "folder", path: folderPath, name, children: [] };
  map.set(folderPath, node);
  if (folderPath.includes("/")) {
    const parentPath = folderPath.slice(0, folderPath.lastIndexOf("/"));
    ensureFolder(map, parentPath).children.push(node);
  }
  return node;
}

function noteModified(n: TreeNode & { kind: "note" }): number {
  return n.entry.modifiedMs ?? -1;
}

function sortChildren(nodes: TreeNode[], sort: NoteSort) {
  nodes.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
    if (a.kind === "folder" && b.kind === "folder") {
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    }
    if (a.kind === "note" && b.kind === "note") {
      if (sort === "modified") {
        const diff = noteModified(b) - noteModified(a);
        if (diff !== 0) return diff;
      }
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    }
    return 0;
  });
  for (const n of nodes) {
    if (n.kind === "folder") sortChildren(n.children, sort);
  }
}

/** Build a tree from note paths + explicit empty folders. */
export function buildNoteTree(
  notes: NoteEntry[],
  folders: string[],
  sort: NoteSort = "modified",
): TreeNode[] {
  const folderMap = new Map<string, TreeNode & { kind: "folder" }>();
  const roots: TreeNode[] = [];

  for (const folder of folders) {
    const cleaned = folder.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    if (!cleaned) continue;
    const parts = cleaned.split("/");
    let acc = "";
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part;
      ensureFolder(folderMap, acc);
    }
  }

  for (const entry of notes) {
    const rel = entry.path.replace(/\\/g, "/");
    const slash = rel.lastIndexOf("/");
    const noteNode: TreeNode = {
      kind: "note",
      path: rel,
      name: entry.name,
      entry,
    };
    if (slash < 0) {
      roots.push(noteNode);
      continue;
    }
    const folderPath = rel.slice(0, slash);
    const parts = folderPath.split("/");
    let acc = "";
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part;
      ensureFolder(folderMap, acc);
    }
    ensureFolder(folderMap, folderPath).children.push(noteNode);
  }

  for (const [path, node] of folderMap) {
    if (!path.includes("/")) roots.push(node);
  }

  sortChildren(roots, sort);
  return roots;
}

/** Keep notes that match `keepNote`, plus ancestor folders. */
export function filterTree(
  nodes: TreeNode[],
  keepNote: (note: NoteEntry) => boolean,
): TreeNode[] {
  const out: TreeNode[] = [];
  for (const node of nodes) {
    if (node.kind === "note") {
      if (keepNote(node.entry)) out.push(node);
      continue;
    }
    const children = filterTree(node.children, keepNote);
    if (children.length > 0) {
      out.push({ ...node, children });
    }
  }
  return out;
}

export function collectFolderPaths(nodes: TreeNode[]): string[] {
  const paths: string[] = [];
  const walk = (list: TreeNode[]) => {
    for (const n of list) {
      if (n.kind === "folder") {
        paths.push(n.path);
        walk(n.children);
      }
    }
  };
  walk(nodes);
  return paths;
}

/** Visible rows for an expand-respecting virtualized tree (no vault-root row). */
export type FlatTreeRow =
  | { kind: "folder"; path: string; name: string; depth: number }
  | { kind: "note"; path: string; name: string; depth: number };

export function flattenVisibleTree(
  nodes: TreeNode[],
  expanded: Set<string>,
  depth = 0,
): FlatTreeRow[] {
  const out: FlatTreeRow[] = [];
  for (const node of nodes) {
    if (node.kind === "folder") {
      out.push({
        kind: "folder",
        path: node.path,
        name: node.name,
        depth,
      });
      if (expanded.has(node.path)) {
        out.push(...flattenVisibleTree(node.children, expanded, depth + 1));
      }
      continue;
    }
    out.push({
      kind: "note",
      path: node.path,
      name: node.name,
      depth,
    });
  }
  return out;
}

export function joinFolder(folder: string | null, name: string): string {
  const cleanName = name.replace(/^\/+|\/+$/g, "");
  if (!folder) return cleanName;
  return `${folder.replace(/\/+$/g, "")}/${cleanName}`;
}
