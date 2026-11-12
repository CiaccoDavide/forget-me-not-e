/**
 * Inkstrike (#180): a simple scripted player for the balance selftests. It
 * only does what a calm person would: when the ball is heading for the
 * abyss and there is focus to spare, turn it back towards a brick.
 */
import { derive } from "./content";
import { createWorld, deflect, isEnemy, phasedOut, step, type World } from "./engine";
import { DT, WORLD_H } from "./field";
import { buy, reachCheckpoint, rollOffers, type Profile } from "./shop";

export function botStep(w: World): void {
  const ball = w.ball;
  if (w.phase === "play" && ball.focus >= 1 && ball.vy > 0 && ball.y > WORLD_H - 190) {
    let best: { x: number; y: number } | null = null;
    let bestD = Infinity;
    for (const b of w.bricks) {
      if (!isEnemy(b) || phasedOut(w, b)) continue;
      const x = b.x + b.w / 2;
      const y = b.y + b.h / 2;
      const d = Math.hypot(x - ball.x, y - ball.y);
      if (d < bestD) {
        bestD = d;
        best = { x, y };
      }
    }
    if (best) deflect(w, best.x, best.y);
  }
  step(w);
}

/** Play a room to its end, or for at most `seconds` of game time. */
export function playRoom(w: World, seconds = 180): World {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps && w.phase === "play"; i += 1) botStep(w);
  return w;
}

// ---- whole runs, with a simple buying habit


export type RunResult = { reached: number; cleared: number; goldSpent: number };

/** Play rooms from `start` until the ball dies or `maxRooms` are cleared. */
export function playRun(seed: number, profile: Profile, start = 1, maxRooms = 40): RunResult {
  const purse = { gold: 0, hp: derive(profile.loadout).maxHp };
  const shopRng = { rng: (seed ^ 0x5bd1e995) >>> 0 };
  let revived = false;
  let room = start;
  let spent = 0;
  for (let n = 0; n < maxRooms; n += 1, room += 1) {
    const w = playRoom(createWorld(seed, room, profile.loadout, { hp: purse.hp, revived }));
    if (w.phase !== "cleared") return { reached: room, cleared: room - start, goldSpent: spent };
    purse.gold += w.gold;
    purse.hp = Math.min(derive(profile.loadout).maxHp, w.ball.hp + 1);
    revived = w.revived;
    reachCheckpoint(profile, room);
    // New things first, then stats, then a mend when hurt.
    const offers = rollOffers(shopRng, profile, room);
    for (const offer of offers) {
      const maxHp = derive(profile.loadout).maxHp;
      if (offer.kind === "mend" && purse.hp > maxHp - 4) continue;
      // The glass ball is a gamble the bot does not take.
      if (offer.kind === "relic" && offer.id === "glass") continue;
      const before = purse.gold;
      if (buy(profile, purse, offer)) spent += before - purse.gold;
    }
  }
  return { reached: room, cleared: room - start, goldSpent: spent };
}
