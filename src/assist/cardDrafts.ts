/**
 * Flashcard drafts from Assist (#112): turn a model reply into validated
 * cards, and append the ones the user keeps to the note. Pure.
 */
import { parseCardBody } from "../cards/parse";
import { parseHeadings } from "../editor/parseHeadings";

export const CARD_DRAFT_MAX = 8;
const FRONT_MAX = 300;
const BACK_MAX = 600;

export const CARD_DRAFT_PROMPT = [
  `Write up to ${CARD_DRAFT_MAX} flashcards (a question and its answer) covering the most important facts in the text below.`,
  "Use only information from the text. Keep questions specific and answers short.",
  "Output ONLY fenced blocks in exactly this form, one per card, and nothing else:",
  "```tmn-card",
  "Question",
  "---",
  "Answer",
  "```",
].join("\n");

export type CardDraft = { front: string; back: string };

function normalizeFront(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[\s?.!:;,]+$/g, "")
    .trim();
}

/**
 * Cards found in a reply. Accepts `tmn-card` fences (also untagged or
 * differently tagged fences holding `Front --- Back`), and as a fallback
 * `Q:` / `A:` line pairs. Malformed cards, duplicates and fronts the note
 * already has are dropped.
 */
export function parseCardDrafts(
  reply: string,
  existingFronts: readonly string[] = [],
  max = CARD_DRAFT_MAX,
): CardDraft[] {
  const text = reply.replace(/\r\n/g, "\n");
  const candidates: CardDraft[] = [];

  const fenceRe = /^```[\w-]*[ \t]*\n([\s\S]*?)^```[ \t]*$/gm;
  let m: RegExpExecArray | null;
  while ((m = fenceRe.exec(text))) {
    const parsed = parseCardBody(m[1] ?? "");
    if (parsed) candidates.push(parsed);
  }

  if (candidates.length === 0) {
    const qaRe = /^\s*(?:\d+[.)]\s*)?(?:Q|Question)\s*[:.]\s*(.+)\n\s*(?:A|Answer)\s*[:.]\s*(.+)$/gim;
    while ((m = qaRe.exec(text))) candidates.push({ front: m[1]!.trim(), back: m[2]!.trim() });
  }

  const seen = new Set(existingFronts.map(normalizeFront));
  const out: CardDraft[] = [];
  for (const c of candidates) {
    const front = c.front.trim();
    const back = c.back.trim();
    if (!front || !back || front.length > FRONT_MAX || back.length > BACK_MAX) continue;
    // A fence that still holds the template words is not a card.
    if (/^question$/i.test(front) && /^answer$/i.test(back)) continue;
    const key = normalizeFront(front);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ front, back });
    if (out.length >= max) break;
  }
  return out;
}

/** A draft as edited in the picker is still a usable card. */
export function isUsableDraft(card: CardDraft): boolean {
  const front = card.front.trim();
  const back = card.back.trim();
  // A lone `---` line inside either side would split the fence wrongly.
  const clean = (s: string) => !s.split("\n").some((l) => l.trim() === "---") && !s.includes("```");
  return Boolean(front && back && clean(front) && clean(back));
}

function fenceOf(card: CardDraft): string {
  return ["```tmn-card", card.front.trim(), "---", card.back.trim(), "```"].join("\n");
}

/**
 * Append cards under the note's `## <heading>` section (created at the end
 * of the note when missing). Existing text is never altered.
 */
export function appendCardsToNote(doc: string, cards: readonly CardDraft[], heading: string): string {
  const usable = cards.filter(isUsableDraft);
  if (usable.length === 0) return doc;
  const block = usable.map(fenceOf).join("\n\n");
  const headings = parseHeadings(doc);
  const want = heading.trim().toLowerCase();
  const hit = headings.find((h) => h.level <= 2 && h.text.trim().toLowerCase() === want);
  const lines = doc.split("\n");

  if (!hit) {
    const base = doc.replace(/\s+$/, "");
    return `${base}${base ? "\n\n" : ""}## ${heading.trim()}\n\n${block}\n`;
  }

  // End of the section: the next heading of the same or a higher level.
  let end = lines.length;
  for (const h of headings) {
    if (h.line > hit.line && h.level <= hit.level) {
      end = h.line;
      break;
    }
  }
  let insertAt = end;
  while (insertAt > hit.line + 1 && lines[insertAt - 1]!.trim() === "") insertAt -= 1;
  const before = lines.slice(0, insertAt);
  const after = lines.slice(end);
  const tail = after.length > 0 ? ["", ...after] : [""];
  return [...before, "", ...block.split("\n"), ...tail].join("\n");
}
