export type SearchDoc = {
  path: string;
  name: string;
  lines: string[];
  /** File modification time, for `modified:` in the Search language. */
  modifiedMs?: number | null;
};

export type SearchCorpus = {
  docs: SearchDoc[];
  byPath: Map<string, SearchDoc>;
};

export type SearchHit = {
  path: string;
  name: string;
  lineIndex: number;
  snippet: string;
  score: number;
  /** Absolute vault root when hit is from an MRU vault other than the open one. */
  vaultPath?: string;
  vaultLabel?: string;
};

export type QuickOpenHit = {
  path: string;
  name: string;
  score: number;
};
