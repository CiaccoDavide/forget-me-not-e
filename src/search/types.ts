export type SearchDoc = {
  path: string;
  name: string;
  lines: string[];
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
};

export type QuickOpenHit = {
  path: string;
  name: string;
  score: number;
};
