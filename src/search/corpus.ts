import type { EventItem } from "../events/types";
import { tagKey } from "../meta/frontmatter";
import type { VaultIndex } from "../meta/types";
import { dueUrgency } from "../tasks/parse";
import type { TaskItem } from "../tasks/types";
import { stripLockFencesForIndex } from "../crypto/tmnLock";
import type { NoteEntry } from "../vault/types";
import { parseSearchQuery } from "./query";
import type { QuickOpenHit, SearchCorpus, SearchDoc, SearchHit } from "./types";

export function emptySearchCorpus(): SearchCorpus {
  return { docs: [], byPath: new Map() };
}

export function searchDocFromMarkdown(entry: NoteEntry, markdown: string): SearchDoc {
  return {
    path: entry.path,
    name: entry.name,
    lines: stripLockFencesForIndex(markdown).split("\n"),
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

/** Unified note-body + task/event search with `#tag` / `is:task` / `is:event` / `due:` scopes. */
export function searchUnified(
  corpus: SearchCorpus,
  index: VaultIndex,
  tasks: TaskItem[],
  rawQuery: string,
  limit = 80,
  events: EventItem[] = [],
): SearchHit[] {
  const parsed = parseSearchQuery(rawQuery);
  if (
    !parsed.text &&
    !parsed.tag &&
    !parsed.isTask &&
    !parsed.isEvent &&
    !parsed.due
  ) {
    return [];
  }

  const hits: SearchHit[] = [];
  const wantTag = parsed.tag ? tagKey(parsed.tag) : null;

  const noteMatchesTag = (path: string) => {
    if (!wantTag) return true;
    const note = index.byPath.get(path);
    return Boolean(note?.tagKeys.includes(wantTag));
  };

  if (!parsed.isTask && !parsed.isEvent && parsed.due !== "none") {
    if (parsed.text) {
      for (const hit of searchCorpus(corpus, parsed.text, limit * 2)) {
        if (!noteMatchesTag(hit.path)) continue;
        hits.push(hit);
      }
    } else if (wantTag) {
      for (const note of index.notes) {
        if (!note.tagKeys.includes(wantTag)) continue;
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

  const includeTasks =
    parsed.isTask ||
    parsed.due != null ||
    (!parsed.isEvent && !parsed.text && wantTag != null) ||
    (!parsed.isEvent && Boolean(parsed.text));

  if (includeTasks) {
    for (const task of tasks) {
      if (task.checked) continue;
      const path = task.notePath ?? "";
      if (!path || !noteMatchesTag(path)) continue;

      if (parsed.due === "none" && task.dueIso) continue;
      if (parsed.due && parsed.due !== "none") {
        if (dueUrgency(task.due, undefined, task.dueIso) !== parsed.due)
          continue;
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
        score: parsed.isTask || parsed.due ? 180 : 90,
      });
    }
  }

  const includeEvents =
    parsed.isEvent ||
    (!parsed.isTask && !parsed.due && Boolean(parsed.text)) ||
    (!parsed.isTask && !parsed.due && !parsed.text && wantTag != null);

  if (includeEvents) {
    for (const event of events) {
      const path = event.notePath ?? "";
      if (!path || !noteMatchesTag(path)) continue;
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
