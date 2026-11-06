/** Live `tmn-query` fence: split for preview + expand to static markdown for export. */

import type { EventItem } from "../events/types";
import type { VaultIndex } from "../meta/types";
import type { TaskItem } from "../tasks/types";
import { searchUnified } from "./corpus";
import { parseSearchQuery } from "./query";
import type { SearchCorpus, SearchHit } from "./types";

export const TMN_QUERY_LIMIT = 80;

export type QueryMarkdownSegment = {
  type: "markdown";
  text: string;
};

export type QueryFenceSegment = {
  type: "query";
  query: string;
  id: string;
};

export type QueryPreviewSegment = QueryMarkdownSegment | QueryFenceSegment;

const FENCE_RE = /^```tmn-query[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm;

export function isEmptySearchQuery(raw: string): boolean {
  const parsed = parseSearchQuery(raw);
  return (
    !parsed.text &&
    !parsed.tag &&
    !parsed.isTask &&
    !parsed.isEvent &&
    !parsed.due
  );
}

export function splitQueryBlocks(markdown: string): QueryPreviewSegment[] {
  const segments: QueryPreviewSegment[] = [];
  let last = 0;
  let queryIndex = 0;
  const re = new RegExp(FENCE_RE.source, "gm");
  let match: RegExpExecArray | null;

  while ((match = re.exec(markdown))) {
    if (match.index > last) {
      segments.push({
        type: "markdown",
        text: markdown.slice(last, match.index),
      });
    }
    segments.push({
      type: "query",
      query: (match[1] ?? "").trim(),
      id: `tmn-query-${queryIndex}`,
    });
    queryIndex += 1;
    last = match.index + match[0].length;
  }

  if (last < markdown.length) {
    segments.push({ type: "markdown", text: markdown.slice(last) });
  }

  if (segments.length === 0) {
    segments.push({ type: "markdown", text: markdown });
  }

  return segments;
}

export type TmnQueryExpandOpts = {
  corpus: SearchCorpus;
  index: VaultIndex;
  tasks: TaskItem[];
  events?: EventItem[];
  limit?: number;
};

export function runTmnQuery(
  rawQuery: string,
  opts: TmnQueryExpandOpts,
): { hits: SearchHit[]; capped: boolean; error: "empty" | null } {
  if (isEmptySearchQuery(rawQuery)) {
    return { hits: [], capped: false, error: "empty" };
  }
  const limit = opts.limit ?? TMN_QUERY_LIMIT;
  const hits = searchUnified(
    opts.corpus,
    opts.index,
    opts.tasks,
    rawQuery,
    limit,
    opts.events ?? [],
  );
  return {
    hits,
    capped: hits.length >= limit,
    error: null,
  };
}

function escapeMdListItem(text: string): string {
  return text.replace(/\r?\n/g, " ").trim();
}

/** Render search hits as a static markdown bullet list (for HTML export). */
export function hitsToMarkdownList(
  query: string,
  hits: SearchHit[],
  capped: boolean,
): string {
  const lines: string[] = [];
  lines.push(`**Query:** \`${escapeMdListItem(query) || "(empty)"}\``);
  lines.push("");
  if (hits.length === 0) {
    lines.push("- _(no matches)_");
  } else {
    for (const hit of hits) {
      const title = escapeMdListItem(hit.snippet || hit.name);
      const path = hit.path.replace(/\\/g, "/");
      const line =
        hit.lineIndex > 0
          ? `- ${title} — \`${path}:${hit.lineIndex + 1}\``
          : `- ${title} — \`${path}\``;
      lines.push(line);
    }
  }
  if (capped) {
    lines.push("");
    lines.push(`_Showing first ${TMN_QUERY_LIMIT} results._`);
  }
  lines.push("");
  return lines.join("\n");
}

/** Replace every `` ```tmn-query `` fence with a static markdown list. */
export function expandTmnQueryFences(
  markdown: string,
  opts: TmnQueryExpandOpts,
): string {
  const re = new RegExp(FENCE_RE.source, "gm");
  return markdown.replace(re, (_full, body: string) => {
    const query = (body ?? "").trim();
    const { hits, capped, error } = runTmnQuery(query, opts);
    if (error === "empty") {
      return ["", "**Query:** _(invalid / empty)_", "", "- _(enter a search query)_", ""].join(
        "\n",
      );
    }
    return `\n${hitsToMarkdownList(query, hits, capped)}`;
  });
}
