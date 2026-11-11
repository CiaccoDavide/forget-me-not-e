/** Relax state (#129): per-vault game stats + prefs in `.forgetmenote/relax/stats.json`. */

export type GameStats = {
  plays: number;
  wins: number;
  /** Best score (meaning is per game: points, or seconds when lower is better). */
  best: number | null;
  streak: number;
  maxStreak: number;
  /** Local day key (YYYY-MM-DD) of the last finished game. */
  lastPlayedDay: string | null;
  /** In-progress game blob owned by the game; null when nothing to resume. */
  progress: unknown;
};

export type RelaxPrefs = {
  /** Offer Relax when a Focus pomodoro break starts. Off by default. */
  offerOnBreak: boolean;
  /** Show the Fun fact of the day on the Morning brief (#130). On by default. */
  funFactOnBrief: boolean;
  /** Fun fact categories the user asked to see less of. */
  mutedFactCategories: string[];
};

export type RelaxState = {
  version: 1;
  prefs: RelaxPrefs;
  games: Record<string, GameStats>;
};

export type GameResult = {
  won: boolean;
  score?: number;
  /** True when a smaller score is better (e.g. solve time). */
  lowerIsBetter?: boolean;
  /** Local day key; defaults to today. */
  day?: string;
};

export function emptyGameStats(): GameStats {
  return {
    plays: 0,
    wins: 0,
    best: null,
    streak: 0,
    maxStreak: 0,
    lastPlayedDay: null,
    progress: null,
  };
}

export function emptyRelaxState(): RelaxState {
  return {
    version: 1,
    prefs: { offerOnBreak: false, funFactOnBrief: true, mutedFactCategories: [] },
    games: {},
  };
}

function count(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** Tolerant read: anything malformed falls back to a clean value. */
export function normalizeRelaxState(raw: unknown): RelaxState {
  const out = emptyRelaxState();
  if (!raw || typeof raw !== "object") return out;
  const obj = raw as { prefs?: unknown; games?: unknown };
  if (obj.prefs && typeof obj.prefs === "object") {
    const p = obj.prefs as {
      offerOnBreak?: unknown;
      funFactOnBrief?: unknown;
      mutedFactCategories?: unknown;
    };
    out.prefs.offerOnBreak = p.offerOnBreak === true;
    out.prefs.funFactOnBrief = p.funFactOnBrief !== false;
    if (Array.isArray(p.mutedFactCategories)) {
      out.prefs.mutedFactCategories = [
        ...new Set(
          p.mutedFactCategories.filter(
            (c): c is string => typeof c === "string" && c.length > 0,
          ),
        ),
      ];
    }
  }
  if (obj.games && typeof obj.games === "object" && !Array.isArray(obj.games)) {
    for (const [id, value] of Object.entries(
      obj.games as Record<string, unknown>,
    )) {
      if (!value || typeof value !== "object") continue;
      const g = value as Partial<Record<keyof GameStats, unknown>>;
      const best = g.best == null ? null : Number(g.best);
      const streak = count(g.streak);
      out.games[id] = {
        plays: count(g.plays),
        wins: count(g.wins),
        best: best != null && Number.isFinite(best) ? best : null,
        streak,
        maxStreak: Math.max(streak, count(g.maxStreak)),
        lastPlayedDay:
          typeof g.lastPlayedDay === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(g.lastPlayedDay)
            ? g.lastPlayedDay
            : null,
        progress: g.progress ?? null,
      };
    }
  }
  return out;
}

export function localDayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function gameStats(state: RelaxState, id: string): GameStats {
  return state.games[id] ?? emptyGameStats();
}

/** A finished game: counts the play, updates streak/best, clears progress. */
export function recordResult(prev: GameStats, result: GameResult): GameStats {
  const streak = result.won ? prev.streak + 1 : 0;
  let best = prev.best;
  if (result.won && typeof result.score === "number" && Number.isFinite(result.score)) {
    if (best == null) best = result.score;
    else if (result.lowerIsBetter) best = Math.min(best, result.score);
    else best = Math.max(best, result.score);
  }
  return {
    plays: prev.plays + 1,
    wins: prev.wins + (result.won ? 1 : 0),
    best,
    streak,
    maxStreak: Math.max(prev.maxStreak, streak),
    lastPlayedDay: result.day ?? localDayKey(),
    progress: null,
  };
}

export function withGame(
  state: RelaxState,
  id: string,
  next: GameStats,
): RelaxState {
  return { ...state, games: { ...state.games, [id]: next } };
}
