/**
 * Relax game registry (#129). Adding a game = one entry here + its folder
 * under `src/relax/games/`. `load` must be a dynamic import so game code
 * stays out of the startup bundle.
 */
import {
  BrickWall,
  CircleDot,
  Copy,
  Flame,
  Flower2,
  Grid3x3,
  Hash,
  Swords,
  Target,
  Worm,
  type LucideIcon,
} from "lucide-react";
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
  /** Play the shared win moment over the stage (puzzle solved, board cleared). */
  celebrate: () => void;
};

export type RelaxGame = {
  /** Stable id: key in `stats.json`, never rename. */
  id: string;
  titleKey: string;
  blurbKey: string;
  /** Rules shown by the frame's "How to play". */
  howToKey: string;
  icon: LucideIcon;
  /** How `GameStats.best` reads: a plain number (default) or seconds. */
  bestKind?: "time";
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
    bestKind: "time",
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
  {
    id: "sudoku",
    titleKey: "relax.games.sudoku.title",
    blurbKey: "relax.games.sudoku.blurb",
    howToKey: "relax.games.sudoku.howTo",
    bestKind: "time",
    icon: Hash,
    load: () => import("./games/sudoku/SudokuGame"),
  },
  {
    id: "pairs",
    titleKey: "relax.games.pairs.title",
    blurbKey: "relax.games.pairs.blurb",
    howToKey: "relax.games.pairs.howTo",
    icon: Copy,
    load: () => import("./games/pairs/PairsGame"),
  },
  {
    id: "snake",
    titleKey: "relax.games.snake.title",
    blurbKey: "relax.games.snake.blurb",
    howToKey: "relax.games.snake.howTo",
    icon: Worm,
    load: () => import("./games/snake/SnakeGame"),
  },
  {
    id: "delve",
    titleKey: "relax.games.delve.title",
    blurbKey: "relax.games.delve.blurb",
    howToKey: "relax.games.delve.howTo",
    icon: Swords,
    load: () => import("./games/delve/DelveGame"),
  },
  {
    id: "strike",
    titleKey: "relax.games.strike.title",
    blurbKey: "relax.games.strike.blurb",
    howToKey: "relax.games.strike.howTo",
    icon: Target,
    load: () => import("./games/strike/StrikeGame"),
  },
  {
    id: "fray",
    titleKey: "relax.games.fray.title",
    blurbKey: "relax.games.fray.blurb",
    howToKey: "relax.games.fray.howTo",
    icon: Flame,
    load: () => import("./games/fray/FrayGame"),
  },
  {
    id: "pegs",
    titleKey: "relax.games.pegs.title",
    blurbKey: "relax.games.pegs.blurb",
    howToKey: "relax.games.pegs.howTo",
    icon: CircleDot,
    load: () => import("./games/pegs/PegsGame"),
  },
];

/** `GameStats.best` as the user should read it (m:ss for timed games). */
export function formatBest(game: Pick<RelaxGame, "bestKind">, best: number): string {
  if (game.bestKind !== "time") return String(best);
  const total = Math.max(0, Math.round(best));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function findRelaxGame(id: string | null): RelaxGame | null {
  return RELAX_GAMES.find((g) => g.id === id) ?? null;
}
