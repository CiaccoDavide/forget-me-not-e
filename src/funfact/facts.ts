/**
 * Fun fact of the day (#130): a bundled, offline dataset and a deterministic
 * daily pick. Facts are curated and carry the source they were checked
 * against; nothing here is generated or fetched.
 */

export type FunFact = {
  id: string;
  category: string;
  text: string;
  source: { title: string; url: string };
};

export const FUN_FACT_MAX_LENGTH = 240;

/** Lazy: the dataset is only loaded when a fact is actually shown. */
export async function loadFunFacts(): Promise<FunFact[]> {
  // English only for now; other UI languages fall back to it.
  const mod = await import("./data/en.json");
  return mod.default as FunFact[];
}

/** Whole days since 1970-01-01 for a local `YYYY-MM-DD` key. */
export function dayNumber(dayKey: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!m) return 0;
  return Math.floor(
    Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000,
  );
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffledOrder(n: number, cycle: number): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  const rand = mulberry32(0x9e3779b1 ^ Math.imul(cycle + 1, 0x85ebca6b));
  for (let i = n - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

/**
 * Index into a list of `n` facts for step `step` (day number + "Another"
 * offset). Walks a seeded shuffle of the whole list before repeating, and
 * never shows the same fact on two consecutive steps across a reshuffle.
 */
export function factIndexForStep(n: number, step: number): number {
  if (n <= 0) return -1;
  if (n === 1) return 0;
  const s = Math.max(0, Math.floor(step));
  if (n === 2) return s % 2;
  const cycle = Math.floor(s / n);
  const order = shuffledOrder(n, cycle);
  if (cycle > 0) {
    // Swapping the first two never changes a cycle's last item (n > 2),
    // so the previous cycle's raw order is enough to find what came last.
    const prev = shuffledOrder(n, cycle - 1);
    if (order[0] === prev[n - 1]) {
      [order[0], order[1]] = [order[1]!, order[0]!];
    }
  }
  return order[s % n]!;
}

export function visibleFacts(facts: FunFact[], mutedCategories: string[]): FunFact[] {
  if (mutedCategories.length === 0) return facts;
  const muted = new Set(mutedCategories);
  const kept = facts.filter((f) => !muted.has(f.category));
  // Never mute everything.
  return kept.length > 0 ? kept : facts;
}

/** The fact for a day; `offset` steps forward for "Another". */
export function factForDay(
  facts: FunFact[],
  dayKey: string,
  mutedCategories: string[] = [],
  offset = 0,
): FunFact | null {
  const list = visibleFacts(facts, mutedCategories);
  const idx = factIndexForStep(list.length, dayNumber(dayKey) + offset);
  return idx < 0 ? null : list[idx]!;
}

/** Quoted block with its source, for a Daily note. */
export function factToMarkdown(fact: FunFact, heading: string): string {
  return [
    `> **${heading}** ${fact.text}`,
    `> — [${fact.source.title}](${fact.source.url})`,
    "",
  ].join("\n");
}
