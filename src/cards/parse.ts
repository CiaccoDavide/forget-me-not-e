/** `tmn-card` fence: front --- back. */

export type CardMarkdownSegment = {
  type: "markdown";
  text: string;
};

export type CardFenceSegment = {
  type: "card";
  front: string;
  back: string;
  raw: string;
  /** Preview key only (fence order in this note). */
  id: string;
  error: string | null;
};

export type CardPreviewSegment = CardMarkdownSegment | CardFenceSegment;

export type CardDef = {
  id: string;
  notePath: string;
  fenceIndex: number;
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
    const parsed = parseCardBody(raw);
    segments.push({
      type: "card",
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
    while ((match = re.exec(doc.body))) {
      const parsed = parseCardBody(match[1] ?? "");
      if (parsed) {
        out.push({
          id: cardId(doc.path, fenceIndex, parsed.front),
          notePath: doc.path,
          fenceIndex,
          front: parsed.front,
          back: parsed.back,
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
    const parsed = parseCardBody(body ?? "");
    if (!parsed) {
      return "\n**Flashcard:** _(invalid — need Front / `---` / Back)_\n\n";
    }
    return [
      "",
      "**Front**",
      "",
      parsed.front,
      "",
      "**Back**",
      "",
      parsed.back || "_(empty)_",
      "",
    ].join("\n");
  });
}
