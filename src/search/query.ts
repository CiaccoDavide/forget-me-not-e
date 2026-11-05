export type DueQuery = "overdue" | "soon" | "later" | "none";

export type ParsedSearchQuery = {
  text: string;
  tag: string | null;
  isTask: boolean;
  due: DueQuery | null;
};

/**
 * Mini-language: `#tag` / `tag:x`, `is:task`, `due:overdue|soon|later|none`,
 * remaining tokens = body/label text (AND).
 */
export function parseSearchQuery(raw: string): ParsedSearchQuery {
  const tokens = raw.trim().split(/\s+/).filter(Boolean);
  let tag: string | null = null;
  let isTask = false;
  let due: DueQuery | null = null;
  const textParts: string[] = [];

  for (const tok of tokens) {
    const lower = tok.toLowerCase();
    if (lower === "is:task") {
      isTask = true;
      continue;
    }
    if (lower.startsWith("due:")) {
      const v = lower.slice(4) as DueQuery;
      if (v === "overdue" || v === "soon" || v === "later" || v === "none") {
        due = v;
        continue;
      }
    }
    if (lower.startsWith("tag:")) {
      tag = tok.slice(4);
      continue;
    }
    if (tok.startsWith("#") && tok.length > 1) {
      tag = tok.slice(1);
      continue;
    }
    textParts.push(tok);
  }

  return {
    text: textParts.join(" ").trim(),
    tag,
    isTask,
    due,
  };
}
