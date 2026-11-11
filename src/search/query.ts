export type DueQuery = "overdue" | "soon" | "later" | "none";
export type TaskStateQuery = "open" | "done" | "waiting" | "deferred";
export type ModifiedQuery =
  | { kind: "within"; days: number }
  | { kind: "after" | "before"; dayKey: string };

export type ParsedSearchQuery = {
  /** Unquoted words, joined: matched as one phrase (as before #108). */
  text: string;
  /** First tag (kept for older callers); see `tags`. */
  tag: string | null;
  isTask: boolean;
  isEvent: boolean;
  due: DueQuery | null;
  /** Every tag the note must have (AND). */
  tags: string[];
  /** `"quoted phrases"`: each must appear in the note. */
  phrases: string[];
  /** `-term`: notes containing it are left out. */
  notText: string[];
  /** `-#tag` / `-tag:x`. */
  notTags: string[];
  /** `path:` / `folder:` prefixes (any may match). */
  paths: string[];
  /** `-path:` prefixes. */
  notPaths: string[];
  /** `category:`. */
  category: string | null;
  /** `modified:7d`, `modified:>2026-01-01`, `modified:<2026-01-01`. */
  modified: ModifiedQuery | null;
  /** `is:open|done|waiting|deferred` (implies a task search). */
  taskState: TaskStateQuery | null;
  /** `due:today`, `due:week`, or `due:YYYY-MM-DD` (implies a task search). */
  dueOn: "today" | "week" | string | null;
};

function emptyParsed(): ParsedSearchQuery {
  return {
    text: "",
    tag: null,
    isTask: false,
    isEvent: false,
    due: null,
    tags: [],
    phrases: [],
    notText: [],
    notTags: [],
    paths: [],
    notPaths: [],
    category: null,
    modified: null,
    taskState: null,
    dueOn: null,
  };
}

type Token = { text: string; quoted: boolean; negated: boolean };

/** Split on whitespace, keeping `"quoted phrases"` (optionally `-"negated"`). */
export function tokenize(raw: string): Token[] {
  const out: Token[] = [];
  const re = /(-?)"([^"]*)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    if (m[2] !== undefined) {
      const text = m[2].trim();
      if (text) out.push({ text, quoted: true, negated: m[1] === "-" });
    } else {
      out.push({ text: m[3]!, quoted: false, negated: false });
    }
  }
  return out;
}

/** Split a query on top-level ` OR ` (uppercase, outside quotes). */
export function splitAlternatives(raw: string): string[] {
  const parts: string[] = [];
  let current: string[] = [];
  const re = /-?"[^"]*"|\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    if (m[0] === "OR") {
      parts.push(current.join(" "));
      current = [];
    } else {
      current.push(m[0]);
    }
  }
  parts.push(current.join(" "));
  const kept = parts.map((p) => p.trim()).filter(Boolean);
  return kept.length > 0 ? kept : [""];
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseModified(value: string): ModifiedQuery | null {
  const within = /^(\d{1,4})([dwmy])$/i.exec(value);
  if (within) {
    const n = Number(within[1]);
    const unit = within[2]!.toLowerCase();
    const days = unit === "d" ? n : unit === "w" ? n * 7 : unit === "m" ? n * 30 : n * 365;
    return days > 0 ? { kind: "within", days } : null;
  }
  const cmp = /^([<>])(\d{4}-\d{2}-\d{2})$/.exec(value);
  if (cmp) return { kind: cmp[1] === ">" ? "after" : "before", dayKey: cmp[2]! };
  return null;
}

/**
 * Mini-language (one alternative; see `parseSearchAlternatives` for `OR`):
 * text and `"phrases"`, `#tag` / `tag:x` (several = AND), `-term` / `-#tag` /
 * `-path:x`, `path:` / `folder:`, `category:`, `modified:7d|>date|<date`,
 * `is:task|event|open|done|waiting|deferred`,
 * `due:overdue|soon|later|none|today|week|YYYY-MM-DD`.
 * Anything unrecognised is plain text, as before.
 */
export function parseSearchQuery(raw: string): ParsedSearchQuery {
  const out = emptyParsed();
  const textParts: string[] = [];

  for (const tok of tokenize(raw.trim())) {
    if (tok.quoted) {
      if (tok.negated) out.notText.push(tok.text);
      else out.phrases.push(tok.text);
      continue;
    }
    const word = tok.text;
    const lower = word.toLowerCase();

    if (lower === "is:task") {
      out.isTask = true;
      continue;
    }
    if (lower === "is:event") {
      out.isEvent = true;
      continue;
    }
    if (lower === "is:open" || lower === "is:done" || lower === "is:waiting" || lower === "is:deferred") {
      out.taskState = lower.slice(3) as TaskStateQuery;
      continue;
    }
    if (lower.startsWith("due:")) {
      const v = lower.slice(4);
      if (v === "overdue" || v === "soon" || v === "later" || v === "none") {
        out.due = v;
        continue;
      }
      if (v === "today" || v === "week" || DAY_RE.test(v)) {
        out.dueOn = v;
        continue;
      }
    }
    if (lower.startsWith("tag:") && word.length > 4) {
      out.tags.push(word.slice(4));
      continue;
    }
    if (lower.startsWith("tag:")) {
      // Bare `tag:` keeps its old meaning: an empty tag filter (no-op).
      continue;
    }
    if (word.startsWith("#") && word.length > 1) {
      out.tags.push(word.slice(1));
      continue;
    }
    if ((lower.startsWith("path:") || lower.startsWith("folder:")) && word.includes(":")) {
      const v = word.slice(word.indexOf(":") + 1);
      if (v) {
        out.paths.push(v);
        continue;
      }
    }
    if (lower.startsWith("category:") && word.length > 9) {
      out.category = word.slice(9);
      continue;
    }
    if (lower.startsWith("modified:")) {
      const mod = parseModified(lower.slice(9));
      if (mod) {
        out.modified = mod;
        continue;
      }
    }
    // Negation: `-term`, `-#tag`, `-tag:x`, `-path:x`. A lone `-` or a
    // dash-led word with nothing after it stays plain text.
    if (word.startsWith("-") && word.length > 1 && !/^-+$/.test(word)) {
      const rest = word.slice(1);
      const restLower = rest.toLowerCase();
      if (rest.startsWith("#") && rest.length > 1) out.notTags.push(rest.slice(1));
      else if (restLower.startsWith("tag:") && rest.length > 4) out.notTags.push(rest.slice(4));
      else if (restLower.startsWith("path:") && rest.length > 5) out.notPaths.push(rest.slice(5));
      else if (restLower.startsWith("folder:") && rest.length > 7) out.notPaths.push(rest.slice(7));
      else out.notText.push(rest);
      continue;
    }
    textParts.push(word);
  }

  out.text = textParts.join(" ").trim();
  out.tag = out.tags[0] ?? null;
  return out;
}

export function parseSearchAlternatives(raw: string): ParsedSearchQuery[] {
  return splitAlternatives(raw).map(parseSearchQuery);
}

/** True when a parsed alternative asks for nothing at all. */
export function isEmptyParsed(p: ParsedSearchQuery): boolean {
  return (
    !p.text &&
    p.tags.length === 0 &&
    p.phrases.length === 0 &&
    p.notText.length === 0 &&
    p.notTags.length === 0 &&
    p.paths.length === 0 &&
    p.notPaths.length === 0 &&
    !p.category &&
    !p.modified &&
    !p.isTask &&
    !p.isEvent &&
    !p.due &&
    !p.taskState &&
    !p.dueOn
  );
}

export function isEmptyQuery(raw: string): boolean {
  return parseSearchAlternatives(raw).every(isEmptyParsed);
}
