/**
 * Relax game registry (#129). Adding a game = one entry here + its folder
 * under `src/relax/games/`. `load` must be a dynamic import so game code
 * stays out of the startup bundle.
 */
import { BrickWall, Flower2, Grid3x3, type LucideIcon } from "lucide-react";
import type { ComponentType } from "react";
import type { GameResult, GameStats } from "./stats";

export type GameProps = {
  /** True while the frame is paused (window blurred, Pause pressed). */
  paused: boolean;
  /** True when this round was started with the frame's Restart button. */
  fresh: boolean;
  /** Stats as of when the round started; `progress` holds what the game saved. */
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
  {
    id: "grid",
    titleKey: "relax.games.grid.title",
    blurbKey: "relax.games.grid.blurb",
    howToKey: "relax.games.grid.howTo",
    icon: Grid3x3,
    load: () => import("./games/grid/GridGame"),
  },
  {
    id: "bricks",
    titleKey: "relax.games.bricks.title",
    blurbKey: "relax.games.bricks.blurb",
    howToKey: "relax.games.bricks.howTo",
    icon: BrickWall,
    load: () => import("./games/bricks/BricksGame"),
  },
];

export function findRelaxGame(id: string | null): RelaxGame | null {
  return RELAX_GAMES.find((g) => g.id === id) ?? null;
}
