export type NoteMeta = {
  tags: string[];
  category: string | null;
  /** Other frontmatter keys preserved on write. */
  extra: Record<string, unknown>;
};

export type IndexedNote = {
  path: string;
  name: string;
  tags: string[];
  /** lowercase → display casing */
  tagKeys: string[];
  category: string | null;
  wikiTargets: string[];
  wikiPaths: string[];
};

export type TagStat = {
  key: string;
  label: string;
  count: number;
};

export type CategoryStat = {
  label: string;
  count: number;
};

export type GraphEdge = {
  from: string;
  to: string;
  kind: "tag" | "wiki";
};

export type VaultIndex = {
  notes: IndexedNote[];
  byPath: Map<string, IndexedNote>;
  tags: TagStat[];
  categories: CategoryStat[];
  edges: GraphEdge[];
};
