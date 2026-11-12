/**
 * Inkdelve (#179): a simple scripted player, used by the selftests to check
 * balance (floor 1 is nearly always beatable, a full run sometimes) and to
 * exercise the rules over many seeds. It looks one action ahead.
 */
import { act, threats, type Action, type Run } from "./engine";
import { distances, manhattan } from "./grid";

export type BotMemory = { depth: number; visits: Map<number, number> };

export function newBotMemory(): BotMemory {
  return { depth: 0, visits: new Map() };
}

const clone = (run: Run): Run => JSON.parse(JSON.stringify(run)) as Run;

export function botAction(run: Run, memory: BotMemory): Action {
  const p = run.player;
  if (run.phase === "reward") return { t: "pick", i: 0 };
  if (run.phase === "shrine") return { t: "pick", i: -1 };
  if (run.phase === "shop") {
    const offers = run.shop ?? [];
    for (let i = 0; i < offers.length; i += 1) {
      const o = offers[i]!;
      if (o.sold || o.price > p.gold) continue;
      if (o.ware.type === "heal" && p.hp <= p.maxHp - 4) return { t: "pick", i };
      if (o.ware.type === "relic") return { t: "pick", i };
      if (o.ware.type === "item" && o.ware.item.slot === "consumable" && p.items.includes(null)) return { t: "pick", i };
    }
    return { t: "pick", i: -1 };
  }
  if (memory.depth !== run.depth) {
    memory.depth = run.depth;
    memory.visits = new Map();
  }
  const draught = p.items.indexOf("draught");
  if (draught >= 0 && p.hp <= Math.max(4, p.maxHp - 7)) return { t: "use", slot: draught };

  // Throw what we carry when a fight gets crowded (or at a boss).
  const close = run.enemies.filter((e) => e.alert && run.visible[e.pos] && manhattan(e.pos, p.pos) <= 2);
  if (close.length >= 2 || close.some((e) => e.maxHp >= 15)) {
    for (const id of ["frost", "smoke", "fire"] as const) {
      const slot = p.items.indexOf(id);
      if (slot >= 0) return { t: "use", slot };
    }
  }

  const enemyHp = (r: Run) => r.enemies.reduce((n, e) => n + e.hp, 0);
  const before = enemyHp(run);
  const options: Action[] = [
    { t: "move", d: 0 },
    { t: "move", d: 1 },
    { t: "move", d: 2 },
    { t: "move", d: 3 },
    { t: "wait" },
  ];
  let best: Action = { t: "wait" };
  let bestScore = -Infinity;
  for (const option of options) {
    const next = clone(run);
    if (!act(next, option)) continue;
    let score = 0;
    if (next.phase === "dead") score -= 1e6;
    if (next.phase === "won" || next.phase === "reward" || next.depth > run.depth) score += 1000;
    score += next.player.hp * 12;
    if (next.depth === run.depth) {
      // A kill is worth more than the detour to the exit it may reveal.
      score += (before - enemyHp(next)) * 4 + (next.player.kills - p.kills) * 60;
      // Head for the nearest enemy that has noticed us, otherwise the exit.
      const alert = next.enemies.filter((e) => e.alert && next.visible[e.pos]);
      const goal = next.exitOpen && alert.length === 0 ? next.exit : -1;
      if (goal >= 0) {
        const d = distances(next.tiles, goal)[next.player.pos]!;
        score -= (d < 0 ? 40 : d) * 2;
      } else if (alert.length > 0 || !next.exitOpen) {
        // On a boss floor, the boss is the goal.
        const bosses = next.exitOpen ? [] : next.enemies.filter((e) => e.maxHp >= 15);
        const targets = bosses.length > 0 ? bosses : alert.length > 0 ? alert : next.enemies;
        const fromMe = distances(next.tiles, next.player.pos);
        const d = Math.min(...targets.map((e) => (fromMe[e.pos]! < 0 ? 30 : fromMe[e.pos]!)));
        score -= d;
      }
      if (threats(next).get(next.player.pos) === 1) score -= 9;
      score -= (memory.visits.get(next.player.pos) ?? 0) * 1.5;
      if (option.t === "wait") score -= 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = option;
    }
  }
  return best;
}

/** Play a run to its end (or until `maxActions`); returns the final state. */
export function playOut(run: Run, maxActions = 3000, untilDepth = Infinity): Run {
  const memory = newBotMemory();
  for (let i = 0; i < maxActions; i += 1) {
    if (run.phase === "dead" || run.phase === "won" || run.depth >= untilDepth) break;
    const action = botAction(run, memory);
    if (!act(run, action)) act(run, { t: "wait" });
    memory.visits.set(run.player.pos, (memory.visits.get(run.player.pos) ?? 0) + 1);
  }
  return run;
}
