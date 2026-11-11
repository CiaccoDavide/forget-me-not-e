/** `tmn-card` fence: front --- back. */

export type CardMarkdownSegment = {
  type: "markdown";
  text: string;
};

export type CardKind = "basic" | "cloze" | "reverse";

export type CardFenceSegment = {
  type: "card";
  /** How the fence was written (#111). */
  kind: CardKind;
  front: string;
  back: string;
  raw: string;
  /** Preview key only (fence order in this note). */
  id: string;
  error: string | null;
};

export type CardPreviewSegment = CardMarkdownSegment | CardFenceSegment;

export type CardDef = {
  /** Stable id: note + variant + front, not the fence position (#111). */
  id: string;
  /** Id this card had before #111, when it could have had one. */
  legacyId: string | null;
  notePath: string;
  fenceIndex: number;
  /** "" basic, "r" reversed copy, "c0", "c1"… cloze deletions. */
  variant: string;
  front: string;
  back: string;
};

const FENCE_RE = /^```tmn-card[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm;

/** FNV-1a 32-bit → 8 hex chars (stable sync id, no crypto dep). */
export function shortHash(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function cardId(
  notePath: string,
  fenceIndex: number,
  front: string,
): string {
  return shortHash(`${notePath}\0${fenceIndex}\0${front}`);
}

export function parseCardBody(
  raw: string,
): { front: string; back: string } | null {
  const text = raw.replace(/\r\n/g, "\n");
  const lines = text.split("\n");
  let sep = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i]!.trim() === "---") {
      sep = i;
      break;
    }
  }
  if (sep < 0) return null;
  const front = lines.slice(0, sep).join("\n").trim();
  const back = lines.slice(sep + 1).join("\n").trim();
  if (!front) return null;
  return { front, back };
}

export type ParsedCard = { front: string; back: string; variant: string };
export type ParsedFence = { kind: CardKind; cards: ParsedCard[] };

const REVERSE_RE = /^\s*reverse:\s*(true|yes)\s*$/i;
const CLOZE_RE = /\{\{([^{}]+?)\}\}/g;

/**
 * One fence can hold several cards (#111):
 * - `Front` / `---` / `Back` → one card; with a first line `reverse: true`,
 *   a second card asking Back → Front.
 * - no `---` but `{{answer}}` or `{{answer::hint}}` → one card per deletion.
 */
export function parseCardFence(raw: string): ParsedFence | null {
  let text = raw.replace(/\r\n/g, "\n");
  let reverse = false;
  const firstBreak = text.indexOf("\n");
  const firstLine = firstBreak < 0 ? text : text.slice(0, firstBreak);
  if (REVERSE_RE.test(firstLine)) {
    reverse = true;
    text = firstBreak < 0 ? "" : text.slice(firstBreak + 1);
  }

  const basic = parseCardBody(text);
  if (basic) {
    const cards: ParsedCard[] = [{ ...basic, variant: "" }];
    if (reverse && basic.back) cards.push({ front: basic.back, back: basic.front, variant: "r" });
    return { kind: cards.length > 1 ? "reverse" : "basic", cards };
  }

  const body = text.trim();
  const deletions = [...body.matchAll(CLOZE_RE)];
  if (deletions.length === 0) return null;
  const answer = (inner: string) => inner.split("::")[0]!.trim();
  const full = body.replace(CLOZE_RE, (_m, inner: string) => answer(inner));
  const cards = deletions.map((_d, i) => {
    let n = -1;
    const front = body.replace(CLOZE_RE, (_m, inner: string) => {
      n += 1;
      if (n !== i) return answer(inner);
      const hint = inner.split("::")[1]?.trim();
      return hint ? `[${hint}]` : "[…]";
    });
    return { front, back: full, variant: `c${i}` };
  });
  return { kind: "cloze", cards };
}

/** Id from before #111 (depends on the fence position). */
export function legacyCardId(notePath: string, fenceIndex: number, front: string): string {
  return cardId(notePath, fenceIndex, front);
}

/** Position-independent id; `occurrence` separates identical fronts in a note. */
export function stableCardId(
  notePath: string,
  variant: string,
  front: string,
  occurrence: number,
): string {
  return shortHash(`${notePath}\0${variant}\0${front}\0${occurrence}`);
}

export function cardFenceStub(): string {
  return ["```tmn-card", "Front", "---", "Back", "```", ""].join("\n");
}

export function splitCardBlocks(markdown: string): CardPreviewSegment[] {
  const segments: CardPreviewSegment[] = [];
  let last = 0;
  let cardIndex = 0;
  const re = new RegExp(FENCE_RE.source, "gm");
  let match: RegExpExecArray | null;

  while ((match = re.exec(markdown))) {
    if (match.index > last) {
      segments.push({
        type: "markdown",
        text: markdown.slice(last, match.index),
      });
    }
    const raw = match[1] ?? "";
    const fence = parseCardFence(raw);
    // Preview shows a cloze with every gap hidden; other kinds show the first card.
    const parsed = fence
      ? fence.kind === "cloze"
        ? {
            front: raw
              .replace(/\r\n/g, "\n")
              .trim()
              .replace(CLOZE_RE, (_m, inner: string) => {
                const hint = inner.split("::")[1]?.trim();
                return hint ? `[${hint}]` : "[…]";
              }),
            back: fence.cards[0]!.back,
          }
        : fence.cards[0]!
      : null;
    segments.push({
      type: "card",
      kind: fence?.kind ?? "basic",
      front: parsed?.front ?? "",
      back: parsed?.back ?? "",
      raw,
      id: `tmn-card-${cardIndex}`,
      error: parsed ? null : "invalid",
    });
    cardIndex += 1;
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

export function collectCardsFromDocs(
  docs: { path: string; body: string }[],
): CardDef[] {
  const out: CardDef[] = [];
  for (const doc of docs) {
    const re = new RegExp(FENCE_RE.source, "gm");
    let match: RegExpExecArray | null;
    let fenceIndex = 0;
    const seen = new Map<string, number>();
    while ((match = re.exec(doc.body))) {
      const fence = parseCardFence(match[1] ?? "");
      for (const card of fence?.cards ?? []) {
        const key = `${card.variant}\0${card.front}`;
        const occurrence = seen.get(key) ?? 0;
        seen.set(key, occurrence + 1);
        out.push({
          id: stableCardId(doc.path, card.variant, card.front, occurrence),
          legacyId: card.variant === "" ? legacyCardId(doc.path, fenceIndex, card.front) : null,
          notePath: doc.path,
          fenceIndex,
          variant: card.variant,
          front: card.front,
          back: card.back,
        });
      }
      fenceIndex += 1;
    }
  }
  return out;
}

/** Replace fences with static Front/Back markdown for HTML export. */
export function expandTmnCardFences(markdown: string): string {
  const re = new RegExp(FENCE_RE.source, "gm");
  return markdown.replace(re, (_full, body: string) => {
    const fence = parseCardFence(body ?? "");
    if (!fence) {
      return "\n**Flashcard:** _(invalid — need Front / `---` / Back)_\n\n";
    }
    if (fence.kind === "cloze") {
      // The sentence with its answers in bold reads well on paper.
      const text = (body ?? "")
        .replace(/\r\n/g, "\n")
        .trim()
        .replace(CLOZE_RE, (_m, inner: string) => `**${inner.split("::")[0]!.trim()}**`);
      return ["", "**Flashcard (cloze)**", "", text, ""].join("\n");
    }
    const card = fence.cards[0]!;
    return [
      "",
      fence.kind === "reverse" ? "**Front** _(also asked in reverse)_" : "**Front**",
      "",
      card.front,
      "",
      "**Back**",
      "",
      card.back || "_(empty)_",
      "",
    ].join("\n");
  });
}
