/**
 * User preference profile (#78), stored as plain markdown in
 * `.forgetmenote/profile.md` (per vault, local — `.forgetmenote/` doesn't sync).
 * It personalizes Assist (system prompt) and ranks News (#77).
 */
export type Profile = {
  about: string;
  interests: string[];
  follow: string[];
  mute: string[];
  tone: string;
  /** Learning suggestions the user turned down (kept out of future proposals). */
  dismissed: string[];
};

export const EMPTY_PROFILE: Profile = { about: "", interests: [], follow: [], mute: [], tone: "", dismissed: [] };

const SECTIONS: Record<string, keyof Profile> = {
  "about me": "about",
  interests: "interests",
  follow: "follow",
  mute: "mute",
  "tone & language": "tone",
  "not interested": "dismissed",
};

/** Parse the profile markdown. Text before any known heading counts as "About me". */
export function parseProfile(md: string): Profile {
  const p: Profile = { ...EMPTY_PROFILE, interests: [], follow: [], mute: [], dismissed: [] };
  let current: keyof Profile | null = "about";
  const text: Partial<Record<keyof Profile, string[]>> = {};
  for (const raw of md.split("\n")) {
    const line = raw.trimEnd();
    const h = line.match(/^#{1,6}\s+(.*)$/);
    if (h) {
      const key = SECTIONS[h[1].trim().toLowerCase()];
      current = key ?? (h[0].startsWith("# ") ? current : null);
      continue;
    }
    if (!current) continue;
    (text[current] ??= []).push(line);
  }
  for (const [key, lines] of Object.entries(text) as [keyof Profile, string[]][]) {
    if (key === "about" || key === "tone") {
      p[key] = lines.join("\n").trim();
    } else {
      p[key] = lines
        .map((l) => l.replace(/^\s*[-*+]\s+/, "").trim())
        .filter(Boolean);
    }
  }
  return p;
}

export function serializeProfile(p: Profile): string {
  const list = (xs: string[]) => xs.map((x) => `- ${x}`).join("\n");
  const parts = ["# Profile", "", "## About me", p.about, "", "## Interests", list(p.interests), "", "## Follow", list(p.follow), "", "## Mute", list(p.mute), "", "## Tone & language", p.tone, ""];
  if (p.dismissed.length) parts.push("## Not interested", list(p.dismissed), "");
  return parts.join("\n");
}

export function isEmptyProfile(p: Profile): boolean {
  return !p.about && !p.tone && !p.interests.length && !p.follow.length && !p.mute.length;
}

/** Block appended to Assist's system prompt; empty string when nothing is set. */
export function profilePromptBlock(p: Profile, maxChars: number): string {
  if (isEmptyProfile(p)) return "";
  const lines = ["### About the user (their profile; follow tone and language preferences)"];
  if (p.about) lines.push(p.about);
  if (p.interests.length) lines.push(`Interests: ${p.interests.join(", ")}`);
  if (p.follow.length) lines.push(`Follows: ${p.follow.join(", ")}`);
  if (p.mute.length) lines.push(`Not interested in: ${p.mute.join(", ")}`);
  if (p.tone) lines.push(`Tone & language: ${p.tone}`);
  const block = lines.join("\n");
  return block.length > maxChars ? `${block.slice(0, maxChars - 1)}…` : block;
}

function wordRe(term: string): RegExp {
  const esc = term.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${esc}($|[^\\p{L}\\p{N}])`, "iu");
}

type NewsLike = { title: string; summary: string; feedTitle: string; topic?: string };

/** Ranking score for a news item; -Infinity hides it (muted). */
export function scoreNewsItem(p: Profile, item: NewsLike): number {
  const hay = `${item.title} ${item.summary} ${item.feedTitle} ${item.topic ?? ""}`;
  if (p.mute.some((m) => m.trim() && wordRe(m).test(hay))) return -Infinity;
  let score = 0;
  for (const term of p.interests) if (term.trim() && wordRe(term).test(hay)) score += 2;
  for (const term of p.follow) if (term.trim() && wordRe(term).test(hay)) score += 3;
  return score;
}

// ---------------------------------------------------------------- learning (opt-in)

export type Signals = Record<string, number>;

const STOP = new Set(
  "the a an and or but of to in on for with at by from is are was were be been it this that these those new how why what when who your you we our their its as into over after before about more most less than vs not no will can could would should has have had do does did up out all just now".split(
    " ",
  ),
);

/** Count keywords from something the user opened or saved. */
export function recordSignal(signals: Signals, text: string): Signals {
  const next = { ...signals };
  const words = new Set(
    text
      .toLowerCase()
      .split(/[^\p{L}\p{N}-]+/u)
      .filter((w) => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w)),
  );
  for (const w of words) next[w] = (next[w] ?? 0) + 1;
  // Keep the file small: drop the rarest keywords beyond 500.
  const keys = Object.keys(next);
  if (keys.length > 500) {
    keys.sort((a, b) => next[a] - next[b]);
    for (const k of keys.slice(0, keys.length - 500)) delete next[k];
  }
  return next;
}

/** Keywords seen at least `minCount` times that aren't already in the profile. */
export function suggestInterests(p: Profile, signals: Signals, minCount: number): string[] {
  const known = new Set([...p.interests, ...p.follow, ...p.mute, ...p.dismissed].map((x) => x.toLowerCase()));
  return Object.entries(signals)
    .filter(([w, n]) => n >= minCount && !known.has(w))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([w]) => w);
}
