import type { EventItem } from "../events/types";
import { tagKey } from "../meta/frontmatter";
import type { VaultIndex } from "../meta/types";
import { dueUrgency } from "../tasks/parse";
import type { TaskItem } from "../tasks/types";
import { stripLockFencesForIndex } from "../crypto/tmnLock";
import type { NoteEntry } from "../vault/types";
import {
  isEmptyParsed,
  parseSearchAlternatives,
  type ParsedSearchQuery,
} from "./query";
import type { QuickOpenHit, SearchCorpus, SearchDoc, SearchHit } from "./types";

export function emptySearchCorpus(): SearchCorpus {
  return { docs: [], byPath: new Map() };
}

export function searchDocFromMarkdown(entry: NoteEntry, markdown: string): SearchDoc {
  return {
    path: entry.path,
    name: entry.name,
    lines: stripLockFencesForIndex(markdown).split("\n"),
    modifiedMs: entry.modifiedMs ?? null,
  };
}

export function assembleCorpus(docs: SearchDoc[]): SearchCorpus {
  return {
    docs,
    byPath: new Map(docs.map((d) => [d.path, d])),
  };
}

function snippetAround(line: string, query: string, max = 96): string {
  const lower = line.toLowerCase();
  const q = query.toLowerCase();
  const at = lower.indexOf(q);
  if (at < 0) {
    return line.length > max ? `${line.slice(0, max - 1)}…` : line;
  }
  const pad = Math.max(0, Math.floor((max - q.length) / 2));
  const start = Math.max(0, at - pad);
  const end = Math.min(line.length, at + q.length + pad);
  let snip = line.slice(start, end);
  if (start > 0) snip = `…${snip}`;
  if (end < line.length) snip = `${snip}…`;
  return snip;
}

/** Case-insensitive substring search over body lines, name, and path. */
export function searchCorpus(
  corpus: SearchCorpus,
  query: string,
  limit = 80,
): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const hits: SearchHit[] = [];
  for (const doc of corpus.docs) {
    const nameHit = doc.name.toLowerCase().includes(q);
    const pathHit = doc.path.toLowerCase().includes(q);
    if (nameHit || pathHit) {
      hits.push({
        path: doc.path,
        name: doc.name,
        lineIndex: 0,
        snippet: nameHit ? doc.name : doc.path,
        score: nameHit ? 200 : 150,
      });
    }
    for (let i = 0; i < doc.lines.length; i += 1) {
      const line = doc.lines[i];
      if (!line.toLowerCase().includes(q)) continue;
      hits.push({
        path: doc.path,
        name: doc.name,
        lineIndex: i,
        snippet: snippetAround(line, q),
        score: 100,
      });
      if (hits.length >= limit * 2) break;
    }
    if (hits.length >= limit * 2) break;
  }

  hits.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path) || a.lineIndex - b.lineIndex);
  return hits.slice(0, limit);
}

export type SearchContext = {
  /** Modification times for notes whose corpus doc has none (path → ms). */
  modifiedMs?: ReadonlyMap<string, number>;
  /** Clock override for tests. */
  now?: number;
};

const DAY_MS = 86_400_000;

function localDayKey(ms: number): string {
  const d = new Date(ms);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function dayKeyToMs(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y!, m! - 1, d!).getTime();
}

/** One alternative of the query (no `OR`). */
function searchOne(
  corpus: SearchCorpus,
  index: VaultIndex,
  tasks: TaskItem[],
  parsed: ParsedSearchQuery,
  limit: number,
  events: EventItem[],
  ctx: SearchContext,
): SearchHit[] {
  const hits: SearchHit[] = [];
  const now = ctx.now ?? Date.now();
  const wantTags = parsed.tags.map(tagKey).filter(Boolean);
  const banTags = parsed.notTags.map(tagKey).filter(Boolean);
  const wantPaths = parsed.paths.map((p) => p.replace(/\\/g, "/").toLowerCase());
  const banPaths = parsed.notPaths.map((p) => p.replace(/\\/g, "/").toLowerCase());
  const wantCategory = parsed.category?.toLowerCase() ?? null;
  const phrases = parsed.phrases.map((p) => p.toLowerCase());
  const banText = parsed.notText.map((p) => p.toLowerCase());
  /** Filters that select notes on their own (like a tag did before #108). */
  const noteScoped =
    wantTags.length > 0 ||
    wantPaths.length > 0 ||
    wantCategory != null ||
    parsed.modified != null ||
    banTags.length > 0 ||
    banPaths.length > 0 ||
    banText.length > 0;
  const hasText = Boolean(parsed.text) || phrases.length > 0;

  const haystacks = new Map<string, string>();
  const haystack = (path: string): string => {
    let h = haystacks.get(path);
    if (h == null) {
      const doc = corpus.byPath.get(path);
      h = doc ? `${doc.name}\n${doc.path}\n${doc.lines.join("\n")}`.toLowerCase() : path.toLowerCase();
      haystacks.set(path, h);
    }
    return h;
  };

  const verdicts = new Map<string, boolean>();
  const noteOk = (path: string): boolean => {
    const cached = verdicts.get(path);
    if (cached != null) return cached;
    const verdict = ((): boolean => {
      const lower = path.toLowerCase();
      if (wantPaths.length > 0 && !wantPaths.some((p) => lower.startsWith(p))) return false;
      if (banPaths.some((p) => lower.startsWith(p))) return false;
      const note = index.byPath.get(path);
      if (wantTags.length > 0 && !wantTags.every((t) => note?.tagKeys.includes(t))) return false;
      if (banTags.some((t) => note?.tagKeys.includes(t))) return false;
      if (wantCategory != null && (note?.category ?? "").toLowerCase() !== wantCategory) return false;
      if (parsed.modified) {
        const at = corpus.byPath.get(path)?.modifiedMs ?? ctx.modifiedMs?.get(path);
        if (at == null) return false;
        const m = parsed.modified;
        if (m.kind === "within" && at < now - m.days * DAY_MS) return false;
        if (m.kind === "after" && at < dayKeyToMs(m.dayKey) + DAY_MS) return false;
        if (m.kind === "before" && at >= dayKeyToMs(m.dayKey)) return false;
      }
      if (phrases.length > 0 || banText.length > 0) {
        const h = haystack(path);
        if (!phrases.every((p) => h.includes(p))) return false;
        if (banText.some((p) => h.includes(p))) return false;
      }
      return true;
    })();
    verdicts.set(path, verdict);
    return verdict;
  };

  const taskOnly =
    parsed.isTask || parsed.due != null || parsed.taskState != null || parsed.dueOn != null;

  // Note hits keep their pre-#108 rule: shown unless the query is explicitly
  // about tasks or events (`due:overdue report` still lists matching notes).
  const includeNotes =
    !parsed.isTask &&
    !parsed.isEvent &&
    parsed.due !== "none" &&
    parsed.taskState == null &&
    parsed.dueOn == null;

  if (includeNotes) {
    if (hasText) {
      // Unquoted words stay one phrase; otherwise show where the first
      // quoted phrase occurs (the others only have to be in the note).
      const needle = parsed.text || parsed.phrases[0]!;
      for (const hit of searchCorpus(corpus, needle, limit * 2)) {
        if (!noteOk(hit.path)) continue;
        hits.push(hit);
      }
    } else if (noteScoped) {
      for (const note of index.notes) {
        if (!noteOk(note.path)) continue;
        hits.push({
          path: note.path,
          name: note.name,
          lineIndex: 0,
          snippet: note.tags.join(", ") || note.path,
          score: 120,
        });
      }
    }
  }

  const includeTasks = taskOnly || (!parsed.isEvent && (hasText || noteScoped));

  if (includeTasks) {
    const todayKey = localDayKey(now);
    const weekEndKey = localDayKey(now + 7 * DAY_MS);
    for (const task of tasks) {
      const wantDone = parsed.taskState === "done";
      if (task.checked !== wantDone) continue;
      if (parsed.taskState === "waiting" && !task.waitingFor) continue;
      if (parsed.taskState === "deferred" && !task.deferIso) continue;
      const path = task.notePath ?? "";
      if (!path || !noteOk(path)) continue;

      if (parsed.due === "none" && task.dueIso) continue;
      if (parsed.due && parsed.due !== "none") {
        if (dueUrgency(task.due, ctx.now != null ? new Date(ctx.now) : undefined, task.dueIso) !== parsed.due)
          continue;
      }
      if (parsed.dueOn) {
        const day = task.dueIso?.slice(0, 10);
        if (!day) continue;
        if (parsed.dueOn === "today" && day !== todayKey) continue;
        if (parsed.dueOn === "week" && (day < todayKey || day > weekEndKey)) continue;
        if (parsed.dueOn !== "today" && parsed.dueOn !== "week" && day !== parsed.dueOn) continue;
      }

      if (parsed.text) {
        const hay = `${task.label} ${path}`.toLowerCase();
        if (!hay.includes(parsed.text.toLowerCase())) continue;
      }

      hits.push({
        path,
        name: task.label || "Untitled task",
        lineIndex: task.lineIndex,
        snippet: task.dueIso
          ? `${task.label} · ${task.dueIso}`
          : task.label || path,
        score: taskOnly ? 180 : 90,
      });
    }
  }

  const includeEvents = parsed.isEvent || (!taskOnly && (hasText || noteScoped));

  if (includeEvents) {
    for (const event of events) {
      const path = event.notePath ?? "";
      if (!path || !noteOk(path)) continue;
      if (parsed.text) {
        const hay = `${event.title} ${event.startIso} ${path}`.toLowerCase();
        if (!hay.includes(parsed.text.toLowerCase())) continue;
      }
      const label = event.title || "Untitled event";
      hits.push({
        path,
        name: label,
        lineIndex: event.lineIndex,
        snippet: `${label} · ${event.startIso}`,
        score: parsed.isEvent ? 185 : 88,
      });
    }
  }

  return hits;
}

/**
 * Unified note-body + task/event search. See `parseSearchQuery` for the
 * Search language; alternatives joined by `OR` are merged.
 */
export function searchUnified(
  corpus: SearchCorpus,
  index: VaultIndex,
  tasks: TaskItem[],
  rawQuery: string,
  limit = 80,
  events: EventItem[] = [],
  ctx: SearchContext = {},
): SearchHit[] {
  const alternatives = parseSearchAlternatives(rawQuery).filter((p) => !isEmptyParsed(p));
  if (alternatives.length === 0) return [];

  let hits: SearchHit[];
  if (alternatives.length === 1) {
    hits = searchOne(corpus, index, tasks, alternatives[0]!, limit, events, ctx);
  } else {
    // Same line found by several alternatives: keep the best-scored one.
    const best = new Map<string, SearchHit>();
    for (const parsed of alternatives) {
      for (const hit of searchOne(corpus, index, tasks, parsed, limit, events, ctx)) {
        const key = `${hit.path}\0${hit.lineIndex}\0${hit.name}`;
        const prev = best.get(key);
        if (!prev || hit.score > prev.score) best.set(key, hit);
      }
    }
    hits = [...best.values()];
  }

  hits.sort(
    (a, b) =>
      b.score - a.score ||
      a.path.localeCompare(b.path) ||
      a.lineIndex - b.lineIndex,
  );
  return hits.slice(0, limit);
}

function fuzzyScore(haystack: string, query: string): number {
  const h = haystack.toLowerCase();
  const q = query.toLowerCase();
  if (!q) return 1;
  if (h === q) return 1000;
  if (h.startsWith(q)) return 800 - (h.length - q.length);
  const idx = h.indexOf(q);
  if (idx >= 0) return 600 - idx;

  let qi = 0;
  let score = 200;
  let last = -1;
  for (let i = 0; i < h.length && qi < q.length; i += 1) {
    if (h[i] !== q[qi]) continue;
    if (last >= 0 && i === last + 1) score += 8;
    else score += 2;
    last = i;
    qi += 1;
  }
  if (qi < q.length) return 0;
  return score - (h.length - q.length);
}

/** Fuzzy rank notes by name + path (no body). */
export function fuzzyQuickOpen(
  notes: NoteEntry[],
  query: string,
  limit = 40,
): QuickOpenHit[] {
  const q = query.trim();
  if (!q) {
    return notes.slice(0, limit).map((n) => ({
      path: n.path,
      name: n.name,
      score: 1,
    }));
  }

  const hits: QuickOpenHit[] = [];
  for (const n of notes) {
    const score = Math.max(fuzzyScore(n.name, q), fuzzyScore(n.path, q));
    if (score <= 0) continue;
    hits.push({ path: n.path, name: n.name, score });
  }
  hits.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return hits.slice(0, limit);
}
