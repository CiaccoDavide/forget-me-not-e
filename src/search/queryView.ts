/**
 * `tmn-query` views (#109): optional `key: value` lines before the query pick
 * how results are shown. A fence with no option lines behaves as before.
 */
import type { EventItem } from "../events/types";
import type { VaultIndex } from "../meta/types";
import type { TaskItem } from "../tasks/types";
import { searchUnified } from "./corpus";
import { isEmptyQuery } from "./query";
import type { SearchCorpus, SearchHit } from "./types";

export const QUERY_MAX_ROWS = 80;
const COUNT_SCAN_LIMIT = 5000;

export type QueryViewKind = "list" | "table" | "count" | "tasks";
export type QueryColumn = "title" | "path" | "tags" | "category" | "modified" | "due";
export type QuerySortKey = "modified" | "title" | "due";
export type QueryGroup = "note" | "due" | "tag";

export type QueryOptions = {
  view: QueryViewKind;
  columns: QueryColumn[];
  sort: { key: QuerySortKey; desc: boolean } | null;
  group: QueryGroup | null;
  limit: number;
};

export type QueryOptionError = { key: string; value: string };

const VIEWS: QueryViewKind[] = ["list", "table", "count", "tasks"];
const COLUMNS: QueryColumn[] = ["title", "path", "tags", "category", "modified", "due"];
const SORTS: QuerySortKey[] = ["modified", "title", "due"];
const GROUPS: QueryGroup[] = ["note", "due", "tag"];
const OPTION_RE = /^(view|columns|sort|group|limit):\s*(.*)$/i;

export function defaultQueryOptions(): QueryOptions {
  return { view: "list", columns: ["title", "tags", "modified"], sort: null, group: null, limit: QUERY_MAX_ROWS };
}

/** Split a fence body into leading option lines and the query text. */
export function parseQueryFence(body: string): {
  options: QueryOptions;
  query: string;
  errors: QueryOptionError[];
  /** True when the fence used at least one option line. */
  hasOptions: boolean;
} {
  const options = defaultQueryOptions();
  const errors: QueryOptionError[] = [];
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  let i = 0;
  let hasOptions = false;
  for (; i < lines.length; i += 1) {
    const line = lines[i]!.trim();
    if (!line) continue;
    const m = OPTION_RE.exec(line);
    if (!m) break;
    hasOptions = true;
    const key = m[1]!.toLowerCase();
    const value = m[2]!.trim();
    const lower = value.toLowerCase();
    if (key === "view") {
      if (VIEWS.includes(lower as QueryViewKind)) options.view = lower as QueryViewKind;
      else errors.push({ key, value });
    } else if (key === "columns") {
      const cols = lower.split(/[,\s]+/).filter(Boolean);
      const bad = cols.filter((c) => !COLUMNS.includes(c as QueryColumn));
      if (bad.length > 0 || cols.length === 0) errors.push({ key, value: bad.join(", ") || value });
      else options.columns = [...new Set(cols)] as QueryColumn[];
    } else if (key === "sort") {
      const [k, dir] = lower.split(/\s+/);
      if (SORTS.includes(k as QuerySortKey) && (dir === undefined || dir === "asc" || dir === "desc")) {
        options.sort = { key: k as QuerySortKey, desc: dir === "desc" };
      } else errors.push({ key, value });
    } else if (key === "group") {
      if (GROUPS.includes(lower as QueryGroup)) options.group = lower as QueryGroup;
      else errors.push({ key, value });
    } else if (key === "limit") {
      const n = Number(value);
      if (Number.isInteger(n) && n > 0) options.limit = Math.min(QUERY_MAX_ROWS, n);
      else errors.push({ key, value });
    }
  }
  return { options, query: lines.slice(i).join(" ").trim(), errors, hasOptions };
}

export type QueryRow = {
  hit: SearchHit;
  /** Set when the hit is a checklist task. */
  task: TaskItem | null;
  title: string;
  tags: string[];
  category: string | null;
  modifiedMs: number | null;
  dueIso: string | null;
};

export type QueryBlockData = {
  corpus: SearchCorpus;
  index: VaultIndex;
  tasks: TaskItem[];
  events?: EventItem[];
};

export type QueryBlockResult = {
  options: QueryOptions;
  query: string;
  error: "empty" | null;
  optionErrors: QueryOptionError[];
  rows: QueryRow[];
  /** Total matches before `limit` (capped at the scan limit). */
  total: number;
  capped: boolean;
  groups: Array<{ label: string; rows: QueryRow[] }> | null;
};

function compare(a: QueryRow, b: QueryRow, key: QuerySortKey): number {
  if (key === "title") return a.title.localeCompare(b.title);
  if (key === "modified") {
    // Notes without a time sort last.
    if (a.modifiedMs == null || b.modifiedMs == null) return (a.modifiedMs == null ? 1 : 0) - (b.modifiedMs == null ? 1 : 0);
    return a.modifiedMs - b.modifiedMs;
  }
  if (a.dueIso == null || b.dueIso == null) return (a.dueIso == null ? 1 : 0) - (b.dueIso == null ? 1 : 0);
  return a.dueIso.localeCompare(b.dueIso);
}

export function runQueryBlock(body: string, data: QueryBlockData): QueryBlockResult {
  const { options, query, errors } = parseQueryFence(body);
  const base = { options, query, optionErrors: errors, rows: [], total: 0, capped: false, groups: null };
  if (isEmptyQuery(query)) return { ...base, error: "empty" };

  const wide = options.view === "count" || options.sort != null || options.view === "tasks" || options.view === "table";
  const hits = searchUnified(
    data.corpus,
    data.index,
    data.tasks,
    query,
    wide ? COUNT_SCAN_LIMIT : QUERY_MAX_ROWS,
    data.events ?? [],
  );

  const taskAt = new Map<string, TaskItem>();
  for (const t of data.tasks) if (t.notePath) taskAt.set(`${t.notePath}\0${t.lineIndex}`, t);

  let rows: QueryRow[] = hits.map((hit) => {
    const note = data.index.byPath.get(hit.path);
    const task = taskAt.get(`${hit.path}\0${hit.lineIndex}`) ?? null;
    // A body-line hit and a task hit can share a line: only task-scored hits are tasks.
    const isTask = task != null && hit.name === (task.label || "Untitled task");
    return {
      hit,
      task: isTask ? task : null,
      title: isTask ? task!.label || hit.name : hit.name,
      tags: note?.tags ?? [],
      category: note?.category ?? null,
      modifiedMs: data.corpus.byPath.get(hit.path)?.modifiedMs ?? null,
      dueIso: isTask ? task!.dueIso : null,
    };
  });

  if (options.view === "tasks") rows = rows.filter((r) => r.task != null);
  if (options.view === "table") {
    // One row per note for note hits; tasks keep their own rows.
    const seen = new Set<string>();
    rows = rows.filter((r) => {
      if (r.task) return true;
      if (seen.has(r.hit.path)) return false;
      seen.add(r.hit.path);
      return true;
    });
  }

  if (options.sort) {
    const { key, desc } = options.sort;
    rows = rows
      .map((r, i) => ({ r, i }))
      .sort((a, b) => {
        const c = compare(a.r, b.r, key);
        // Missing values stay last in both directions.
        const missing =
          (key === "modified" && (a.r.modifiedMs == null || b.r.modifiedMs == null)) ||
          (key === "due" && (a.r.dueIso == null || b.r.dueIso == null));
        return (missing ? c : desc ? -c : c) || a.i - b.i;
      })
      .map((x) => x.r);
  }

  const total = rows.length;
  const shown = options.view === "count" ? rows : rows.slice(0, options.limit);
  const capped = options.view !== "count" && total > shown.length;

  let groups: QueryBlockResult["groups"] = null;
  if (options.group && (options.view === "list" || options.view === "tasks")) {
    const map = new Map<string, QueryRow[]>();
    for (const r of shown) {
      const label =
        options.group === "note"
          ? r.hit.path.replace(/\.md$/i, "")
          : options.group === "due"
            ? (r.dueIso?.slice(0, 10) ?? "")
            : (r.tags[0] ?? "");
      const list = map.get(label);
      if (list) list.push(r);
      else map.set(label, [r]);
    }
    groups = [...map.entries()].map(([label, list]) => ({ label, rows: list }));
    if (options.group !== "note") {
      // Dated / tagged groups in order, the "none" group last.
      groups.sort((a, b) => (a.label === "" ? 1 : b.label === "" ? -1 : a.label.localeCompare(b.label)));
    }
  }

  return { options, query, error: null, optionErrors: errors, rows: shown, total, capped, groups };
}

function cell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

function dayOf(ms: number | null): string {
  if (ms == null) return "";
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function columnValue(row: QueryRow, col: QueryColumn): string {
  switch (col) {
    case "title":
      return row.title;
    case "path":
      return row.hit.path;
    case "tags":
      return row.tags.join(", ");
    case "category":
      return row.category ?? "";
    case "modified":
      return dayOf(row.modifiedMs);
    case "due":
      return row.dueIso ?? "";
  }
}

export type QueryExportLabels = {
  none: string;
  noMatches: string;
  capped: (shown: number) => string;
  column: (col: QueryColumn) => string;
  optionError: (e: QueryOptionError) => string;
};

/** Static markdown for a block that uses options (HTML export). */
export function blockToMarkdown(result: QueryBlockResult, labels: QueryExportLabels): string {
  const lines: string[] = [];
  const q = result.query.replace(/\r?\n/g, " ").trim();
  for (const e of result.optionErrors) lines.push(`> ${labels.optionError(e)}`, "");
  if (result.options.view === "count") {
    lines.push(`**${result.total}** — \`${q}\``, "");
    return lines.join("\n");
  }
  lines.push(`**Query:** \`${q}\``, "");
  const item = (r: QueryRow) =>
    result.options.view === "tasks"
      ? `- [${r.task?.checked ? "x" : " "}] ${cell(r.title)}${r.dueIso ? ` · ${r.dueIso}` : ""} — \`${r.hit.path}\``
      : `- ${cell(r.hit.snippet || r.hit.name)} — \`${r.hit.path}${r.hit.lineIndex > 0 ? `:${r.hit.lineIndex + 1}` : ""}\``;
  if (result.rows.length === 0) {
    lines.push(`- _${labels.noMatches}_`);
  } else if (result.options.view === "table") {
    const cols = result.options.columns;
    lines.push(`| ${cols.map((c) => labels.column(c)).join(" | ")} |`);
    lines.push(`| ${cols.map(() => "---").join(" | ")} |`);
    for (const r of result.rows) lines.push(`| ${cols.map((c) => cell(columnValue(r, c))).join(" | ")} |`);
  } else if (result.groups) {
    for (const g of result.groups) {
      lines.push(`**${g.label || labels.none}**`, "");
      for (const r of g.rows) lines.push(item(r));
      lines.push("");
    }
  } else {
    for (const r of result.rows) lines.push(item(r));
  }
  if (result.capped) lines.push("", `_${labels.capped(result.rows.length)}_`);
  lines.push("");
  return lines.join("\n");
}
