/**
 * Meeting capture note body + Assist action parsing (#118).
 */
import { naturalDateToIso, parseNaturalDate } from "../calendar/nlDate";
import { RECIPE_NOTE_BODY_CAP } from "../assist/recipes";
import type { TranscriptSegment } from "./transcriptTimestamps";
import { segmentsToTranscriptMarkdown } from "./transcriptTimestamps";

export type MeetingActionDraft = {
  id: string;
  text: string;
  dueIso?: string;
  /** Included when writing the note (confirm step). */
  include: boolean;
};

export type MeetingNoteParts = {
  title: string;
  audioPath: string;
  audioLabel: string;
  summary: string | null;
  actions: MeetingActionDraft[];
  transcriptMarkdown: string;
  /** When Assist had no model — show a short notice under Summary. */
  assistUnavailableNote?: string | null;
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** `Meetings/YYYY-MM-DD HHmm Title.md` */
export function meetingNotePath(when: Date, title: string): string {
  const stamp = `${when.getFullYear()}-${pad2(when.getMonth() + 1)}-${pad2(when.getDate())} ${pad2(when.getHours())}${pad2(when.getMinutes())}`;
  const clean = title
    .trim()
    .replace(/[\\/:*?"<>|]/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 80);
  const stem = clean || "Meeting";
  return `Meetings/${stamp} ${stem}.md`;
}

export function defaultMeetingTitle(when = new Date()): string {
  return `Meeting ${when.getFullYear()}-${pad2(when.getMonth() + 1)}-${pad2(when.getDate())} ${pad2(when.getHours())}:${pad2(when.getMinutes())}`;
}

function resolveDue(phrase: string | undefined): string | undefined {
  const raw = phrase?.trim();
  if (!raw) return undefined;
  if (/^\d{4}-\d{2}-\d{2}(?:[ T]\d{1,2}:\d{2})?$/.test(raw)) {
    return raw.replace("T", " ");
  }
  const parsed = parseNaturalDate(raw);
  return parsed ? naturalDateToIso(parsed) : undefined;
}

/** Parse Assist checklist / JSON into confirmable action drafts. */
export function parseMeetingActions(raw: string): MeetingActionDraft[] {
  const text = raw.trim();
  if (!text) return [];

  // Prefer JSON array when present.
  const jsonStart = text.indexOf("[");
  const jsonEnd = text.lastIndexOf("]");
  if (jsonStart >= 0 && jsonEnd > jsonStart) {
    try {
      const data = JSON.parse(text.slice(jsonStart, jsonEnd + 1)) as unknown;
      if (Array.isArray(data)) {
        const out: MeetingActionDraft[] = [];
        let i = 0;
        for (const row of data) {
          if (typeof row === "string") {
            const t = row.trim();
            if (t) {
              out.push({ id: `a${i++}`, text: t, include: true });
            }
            continue;
          }
          if (!row || typeof row !== "object") continue;
          const obj = row as Record<string, unknown>;
          const item =
            typeof obj.text === "string"
              ? obj.text.trim()
              : typeof obj.task === "string"
                ? obj.task.trim()
                : typeof obj.action === "string"
                  ? obj.action.trim()
                  : "";
          if (!item) continue;
          const dueIso = resolveDue(
            typeof obj.dueIso === "string"
              ? obj.dueIso
              : typeof obj.duePhrase === "string"
                ? obj.duePhrase
                : typeof obj.due === "string"
                  ? obj.due
                  : undefined,
          );
          out.push({ id: `a${i++}`, text: item, dueIso, include: true });
        }
        if (out.length) return out;
      }
    } catch {
      /* fall through to checklist */
    }
  }

  const out: MeetingActionDraft[] = [];
  let i = 0;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:[-*]|\d+[.)])\s+(?:\[[ xX]\]\s*)?(.+)$/);
    if (!m) continue;
    let body = m[1]!.trim();
    if (!body) continue;
    let dueIso: string | undefined;
    const dueMatch = body.match(/@due\(([^)]+)\)/i);
    if (dueMatch) {
      dueIso = resolveDue(dueMatch[1]);
      body = body.replace(/@due\([^)]+\)/i, "").trim();
    }
    out.push({ id: `a${i++}`, text: body, dueIso, include: true });
  }
  return out;
}

export function actionDraftsToMarkdown(actions: MeetingActionDraft[]): string {
  const lines: string[] = [];
  for (const a of actions) {
    if (!a.include) continue;
    const text = a.text.trim();
    if (!text) continue;
    const due = a.dueIso?.trim();
    lines.push(due ? `- [ ] ${text} @due(${due})` : `- [ ] ${text}`);
  }
  return lines.join("\n");
}

export function transcriptFromSegments(
  segments: TranscriptSegment[],
): string {
  return segmentsToTranscriptMarkdown(segments);
}

/** Split long transcript for map-reduce Assist passes. */
export function chunkTranscriptForAssist(
  transcript: string,
  cap = RECIPE_NOTE_BODY_CAP,
): string[] {
  const text = transcript.trim();
  if (!text) return [];
  if (text.length <= cap) return [text];

  const parts: string[] = [];
  // Prefer splitting on blank lines (timestamp paragraphs).
  const paras = text.split(/\n{2,}/);
  let buf = "";
  for (const p of paras) {
    const next = buf ? `${buf}\n\n${p}` : p;
    if (next.length > cap && buf) {
      parts.push(buf);
      buf = p;
    } else {
      buf = next;
    }
  }
  if (buf) parts.push(buf);

  // Hard-split any leftover oversized chunk.
  const out: string[] = [];
  for (const part of parts) {
    if (part.length <= cap) {
      out.push(part);
      continue;
    }
    for (let i = 0; i < part.length; i += cap) {
      out.push(part.slice(i, i + cap));
    }
  }
  return out;
}

export function buildMeetingNoteBody(parts: MeetingNoteParts): string {
  const title = parts.title.trim() || "Meeting";
  const lines: string[] = [
    `# ${title}`,
    "",
    `[${parts.audioLabel}](${parts.audioPath})`,
    "",
    "## Summary",
    "",
  ];

  const summary = parts.summary?.trim();
  if (summary) {
    lines.push(summary, "");
  } else if (parts.assistUnavailableNote?.trim()) {
    lines.push(parts.assistUnavailableNote.trim(), "");
  } else {
    lines.push("_No summary yet._", "");
  }

  lines.push("## Action items", "");
  const actionsMd = actionDraftsToMarkdown(parts.actions);
  lines.push(actionsMd || "_None confirmed._", "");

  lines.push("## Transcript", "");
  const tx = parts.transcriptMarkdown.trim();
  if (tx) {
    // Collapsed callout in preview (#118).
    lines.push("> [!note] Transcript");
    for (const block of tx.split(/\n/)) {
      lines.push(`> ${block}`);
    }
    lines.push("");
  } else {
    lines.push("_No transcript._", "");
  }

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

export const MEETING_SUMMARY_SYSTEM =
  "Summarize this meeting transcript for the note author. Preserve the source language. Use short bullets: decisions, open questions, and outcomes. Output only the summary.";

export const MEETING_ACTIONS_SYSTEM = `Extract action items from this meeting transcript.
Reply with ONLY a JSON array (no markdown fences, no commentary):
[{"text":"task in imperative form","duePhrase":"natural date or empty"}]
Rules: one concrete owner-less task per item; duePhrase like "Friday" or "next Monday 3pm" when said, else ""; skip vague wishes. Be concise.`;

export function mergeChunkSummaries(chunks: string[]): string {
  const cleaned = chunks.map((c) => c.trim()).filter(Boolean);
  if (cleaned.length === 0) return "";
  if (cleaned.length === 1) return cleaned[0]!;
  return cleaned.map((c, i) => `### Part ${i + 1}\n${c}`).join("\n\n");
}
