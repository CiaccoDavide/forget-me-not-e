import { assistComplete } from "../assist/api";
import { naturalDateToIso, parseNaturalDate } from "../calendar/nlDate";
import { composeEventMarker } from "../events/parse";

export type VoiceStructureProposal = {
  title?: string;
  tags: string[];
  dueIso?: string;
  eventIso?: string;
  eventTitle?: string;
  body?: string;
};

export type VoiceExtractLocaleOpts = {
  uiLocale?: string;
  sttLanguage?: string;
};

/** Short offline-friendly system prompt — JSON only. */
export const STRUCTURED_EXTRACT_SYSTEM = `You extract structured note fields from a voice transcript.
Reply with ONLY a single JSON object (no markdown fences, no commentary) using this shape:
{"title":"string or empty","tags":["tag"],"duePhrase":"natural date or empty","eventPhrase":"natural date or empty","eventTitle":"string or empty","body":"cleaned transcript or empty"}
Rules: keep tags short without #; duePhrase/eventPhrase like "tomorrow 3pm" or ISO if clear; omit unknown fields as "". Be concise.`;

function stripJsonFence(raw: string): string {
  let s = raw.trim();
  if (s.startsWith("```")) {
    s = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  }
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start >= 0 && end > start) s = s.slice(start, end + 1);
  return s.trim();
}

function asString(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function asStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const item of v) {
    const s = asString(item).replace(/^#/, "");
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

function resolveIso(phrase: string): string | undefined {
  const raw = phrase.trim();
  if (!raw) return undefined;
  if (/^\d{4}-\d{2}-\d{2}(?:[ T]\d{1,2}:\d{2})?$/.test(raw)) {
    return raw.replace("T", " ");
  }
  const parsed = parseNaturalDate(raw);
  return parsed ? naturalDateToIso(parsed) : undefined;
}

export function parseVoiceStructureJson(raw: string): VoiceStructureProposal {
  const cleaned = stripJsonFence(raw);
  let data: unknown;
  try {
    data = JSON.parse(cleaned);
  } catch {
    throw new Error("invalid_json");
  }
  if (!data || typeof data !== "object") {
    throw new Error("invalid_json");
  }
  const obj = data as Record<string, unknown>;
  const title = asString(obj.title) || undefined;
  const tags = asStringArray(obj.tags);
  const dueIso =
    resolveIso(asString(obj.dueIso) || asString(obj.duePhrase)) || undefined;
  const eventIso =
    resolveIso(asString(obj.eventIso) || asString(obj.eventPhrase)) ||
    undefined;
  const eventTitle = asString(obj.eventTitle) || undefined;
  const body = asString(obj.body) || undefined;
  return { title, tags, dueIso, eventIso, eventTitle, body };
}

export function proposalToMarkdown(p: VoiceStructureProposal): string {
  const lines: string[] = [];
  const title = p.title?.trim();
  if (title) lines.push(`# ${title}`);
  if (p.tags.length > 0) {
    lines.push(p.tags.map((tag) => `#${tag.replace(/^#/, "")}`).join(" "));
  }
  if (p.dueIso?.trim()) {
    lines.push(`- [ ] ${title || "Task"} @due(${p.dueIso.trim()})`);
  }
  if (p.eventIso?.trim()) {
    lines.push(composeEventMarker(p.eventIso.trim(), p.eventTitle));
  }
  const body = p.body?.trim();
  if (body) {
    if (lines.length) lines.push("");
    lines.push(body);
  }
  return lines.join("\n").trim();
}

export async function extractVoiceStructure(
  transcript: string,
  opts: VoiceExtractLocaleOpts = {},
): Promise<VoiceStructureProposal> {
  const text = transcript.trim();
  if (!text) throw new Error("empty_transcript");

  const localeBits = [
    opts.uiLocale ? `UI locale: ${opts.uiLocale}` : "",
    opts.sttLanguage ? `Speech language: ${opts.sttLanguage}` : "",
  ]
    .filter(Boolean)
    .join(". ");

  const userContent = localeBits
    ? `${localeBits}\n\nTranscript:\n---\n${text}\n---`
    : `Transcript:\n---\n${text}\n---`;

  const result = await assistComplete({
    messages: [{ role: "user", content: userContent }],
    system: STRUCTURED_EXTRACT_SYSTEM,
    maxTokens: 384,
    useWeb: false,
  });

  const reply = result.text?.trim() ?? "";
  if (!reply) throw new Error("empty_reply");
  return parseVoiceStructureJson(reply);
}
