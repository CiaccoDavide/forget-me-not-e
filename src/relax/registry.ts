/**
 * Relax game registry (#129). Adding a game = one entry here + its folder
 * under `src/relax/games/`. `load` must be a dynamic import so game code
 * stays out of the startup bundle.
 */
import { Flower2, type LucideIcon } from "lucide-react";
import type { ComponentType } from "react";
import type { GameResult, GameStats } from "./stats";

export type GameProps = {
  /** True while the frame is paused (window blurred, Pause pressed). */
  paused: boolean;
  /** Stats as of when the game was opened; `progress` holds a saved game. */
  stats: GameStats;
  /** Persist (or clear with null) an in-progress game. */
  saveProgress: (progress: unknown) => void;
  /** A game ended: updates plays / streak / best and clears progress. */
  reportResult: (result: GameResult) => void;
  /** Short text for the frame's status slot (score, timer, lives…). */
  setStatus: (text: string) => void;
};

export type RelaxGame = {
  /** Stable id: key in `stats.json`, never rename. */
  id: string;
  titleKey: string;
  blurbKey: string;
  /** Rules shown by the frame's "How to play". */
  howToKey: string;
  icon: LucideIcon;
  load: () => Promise<{ default: ComponentType<GameProps> }>;
};

export const RELAX_GAMES: RelaxGame[] = [
  {
    id: "words",
    titleKey: "relax.games.words.title",
    blurbKey: "relax.games.words.blurb",
    howToKey: "relax.games.words.howTo",
    icon: Flower2,
    load: () => import("./games/words/WordGame"),
  },
];

export function findRelaxGame(id: string | null): RelaxGame | null {
  return RELAX_GAMES.find((g) => g.id === id) ?? null;
}
