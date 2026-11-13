/**
 * Inkfray (#181): a scripted player for the balance selftests. It plays
 * the way a careful person would: steps out of the way of bullets and
 * charges, keeps a little distance, lets the hero attack by itself, casts
 * when there is mana, and dashes when something is about to land.
 */
import { DT, HERO_R, WORLD_H, WORLD_W } from "./arena";
import { SPELLS } from "./content";
import { createWorld, idleInput, nearest, step, type Input, type World } from "./engine";
import { buildOf, clearRoom, endRun, newRun, rollRewards, takeReward, type Profile } from "./meta";

export function botInput(w: World): Input {
  const hero = w.hero;
  const input = idleInput();
  input.auto = true;
  let fx = 0;
  let fy = 0;
  let close = false;
  for (const s of w.shots) {
    if (!s.foe) continue;
    const rx = hero.x - s.x;
    const ry = hero.y - s.y;
    const d = Math.hypot(rx, ry);
    if (d > 120) continue;
    const v = Math.hypot(s.vx, s.vy) || 1;
    // Only bullets coming this way matter; step sideways out of their line.
    if ((rx * s.vx + ry * s.vy) / v < 0) continue;
    const side = rx * -s.vy + ry * s.vx >= 0 ? 1 : -1;
    const k = (120 - d) / 120;
    fx += ((-s.vy / v) * side * 2 + rx / (d || 1)) * k;
    fy += ((s.vx / v) * side * 2 + ry / (d || 1)) * k;
    if (d < 24) close = true;
  }
  for (const e of w.enemies) {
    if (e.hp <= 0) continue;
    const rx = hero.x - e.x;
    const ry = hero.y - e.y;
    const d = Math.hypot(rx, ry) || 1;
    const keep = e.kind === "boss" ? 170 : e.kind === "bomber" || e.kind === "charger" ? 130 : 90;
    if (d > keep) continue;
    const k = ((keep - d) / keep) * 2.5;
    fx += (rx / d) * k;
    fy += (ry / d) * k;
    if (e.spawn <= 0 && d < e.r + HERO_R + 12) close = true;
  }
  // Stay off the walls, where there is nowhere left to step.
  if (hero.x < 70) fx += (70 - hero.x) / 35;
  if (hero.x > WORLD_W - 70) fx -= (hero.x - (WORLD_W - 70)) / 35;
  if (hero.y < 70) fy += (70 - hero.y) / 35;
  if (hero.y > WORLD_H - 70) fy -= (hero.y - (WORLD_H - 70)) / 35;
  const foe = nearest(w, hero.x, hero.y);
  if (foe && Math.hypot(fx, fy) < 0.2) {
    const d = Math.hypot(foe.x - hero.x, foe.y - hero.y) || 1;
    if (d > 170) {
      fx += (foe.x - hero.x) / d;
      fy += (foe.y - hero.y) / d;
    }
  }
  const m = Math.hypot(fx, fy);
  if (m > 0.05) {
    input.mx = fx / m;
    input.my = fy / m;
  }
  input.dash = close && hero.dashCd <= 0;
  input.spell = foe != null && hero.mana >= SPELLS[w.build.loadout.spell].cost && Math.hypot(foe.x - hero.x, foe.y - hero.y) < 240;
  return input;
}

/** Play a room to its end, or for at most `seconds` of game time. */
export function playRoom(w: World, seconds = 150): World {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps && w.phase === "play"; i += 1) {
    step(w, botInput(w));
    w.events.length = 0;
  }
  return w;
}

export type RunResult = { reached: number; ink: number };

/** Play rooms until the hero falls or `maxRooms` are cleared, taking the first reward each time. */
export function playRun(seed: number, profile: Profile, maxRooms = 30): RunResult {
  const run = newRun(profile, seed);
  for (let n = 0; n < maxRooms; n += 1) {
    const w = playRoom(createWorld(run.seed, run.room, buildOf(profile, run), { hp: run.hp, revived: run.revived }));
    if (w.phase !== "cleared") {
      endRun(profile, run, w);
      return { reached: run.room, ink: run.ink };
    }
    clearRoom(profile, run, w);
    const offers = rollRewards(profile, run);
    takeReward(profile, run, offers.find((o) => o.kind === "boon" && o.id === "rest") ?? offers[0]!);
  }
  return { reached: run.room, ink: run.ink };
}
