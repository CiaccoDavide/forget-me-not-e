/** Memory pairs (#134): dealing and flipping rules. */

export type Card = { face: number; up: boolean; matched: boolean };
export type PairsState = {
  cards: Card[];
  /** Indexes of the face-up, not yet matched cards (0–2). */
  open: number[];
  moves: number;
};

export const SIZES = {
  s: { cols: 4, rows: 3 },
  m: { cols: 4, rows: 4 },
  l: { cols: 6, rows: 4 },
  xl: { cols: 6, rows: 6 },
} as const;
export type SizeId = keyof typeof SIZES;

export function deal(pairs: number, seed: number): PairsState {
  const faces: number[] = [];
  for (let f = 0; f < pairs; f += 1) faces.push(f, f);
  let a = seed >>> 0;
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = faces.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [faces[i], faces[j]] = [faces[j]!, faces[i]!];
  }
  return { cards: faces.map((face) => ({ face, up: false, matched: false })), open: [], moves: 0 };
}

/** Turn a mismatched pair face down again. */
export function settle(state: PairsState): PairsState {
  if (state.open.length < 2) return state;
  const cards = state.cards.map((c, i) => (state.open.includes(i) && !c.matched ? { ...c, up: false } : c));
  return { ...state, cards, open: [] };
}

export function flip(state: PairsState, idx: number): PairsState {
  const base = settle(state);
  const card = base.cards[idx];
  if (!card || card.up || card.matched) return base;
  const cards = base.cards.slice();
  cards[idx] = { ...card, up: true };
  if (base.open.length === 0) return { ...base, cards, open: [idx] };
  const first = base.open[0]!;
  const moves = base.moves + 1;
  if (cards[first]!.face === card.face) {
    cards[first] = { ...cards[first]!, matched: true };
    cards[idx] = { ...cards[idx]!, matched: true };
    return { cards, open: [], moves };
  }
  return { cards, open: [first, idx], moves };
}

export function isDone(state: PairsState): boolean {
  return state.cards.every((c) => c.matched);
}
