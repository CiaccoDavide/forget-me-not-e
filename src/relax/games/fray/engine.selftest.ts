/**
 * Run: npx --yes vite-node src/relax/games/fray/engine.selftest.ts
 * Inkfray (#181): the three attacks, statuses and how they set each other
 * off, dash, bosses, determinism, and balance with a scripted player.
 */
import { DT, WORLD_H, WORLD_W } from "./arena";
import { playRoom, playRun } from "./bot";
import { emptyRanks, fullRanks, isBossRoom, starterLoadout, type Boons, type Loadout, type Ranks } from "./content";
import {
  addEnemy,
  addMark,
  applyStatus,
  createStepper,
  createWorld,
  drainEvents,
  hurt,
  hurtHero,
  idleInput,
  step,
  type Enemy,
  type Ev,
  type Input,
  type World,
} from "./engine";
import { newProfile } from "./meta";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

type Setup = { ranks?: Partial<Ranks>; boons?: Boons; loadout?: Partial<Loadout> };
/** An empty arena: the hero in the middle, no waves, no pillars, no luck. */
function arena(o: Setup = {}): World {
  const w = createWorld(7, 1, { loadout: { ...starterLoadout(), ...o.loadout }, ranks: { ...emptyRanks(), ...o.ranks }, boons: o.boons ?? {} });
  w.waves = [];
  w.wave = 1;
  w.pillars = [];
  w.stats.crit = 0;
  return w;
}
/** A tough enemy that stands still. */
function dummy(w: World, dx: number, dy = 0, hp = 1000): Enemy {
  const e = addEnemy(w, "blot", w.hero.x + dx, w.hero.y + dy);
  e.hp = e.maxHp = hp;
  e.stun = 999;
  return e;
}
const RIGHT = { x: WORLD_W, y: WORLD_H / 2 };
const act = (o: Partial<Input>): Input => ({ ...idleInput(), aim: RIGHT, ...o });
const run = (w: World, seconds: number, input: Input = act({})) => {
  for (let i = 0; i < Math.round(seconds / DT) && w.phase === "play"; i += 1) step(w, input);
};
const lost = (e: Enemy): number => e.maxHp - e.hp;
const count = (w: World, type: Ev["type"]): number => drainEvents(w).filter((e) => e.type === type).length;
const hp = (w: World): number => w.hero.hp;
const marks = (e: Enemy): number => e.marks;
const phase = (w: World): string => w.phase;

// ---- the blade hits what is in its arc, and nothing behind
{
  const w = arena();
  const front = dummy(w, 40);
  const back = dummy(w, -40);
  step(w, act({ blade: true }));
  assert(lost(front) === 9, `saber deals 9 in front, got ${lost(front)}`);
  assert(lost(back) === 0, "nothing behind the hero is hit");
  const s = arena({ loadout: { blade: "scythe" } });
  const a = dummy(s, 40);
  const b = dummy(s, -40);
  step(s, act({ blade: true }));
  assert(lost(a) > 0 && lost(b) > 0, "the scythe cuts a full circle");
}

// ---- the blade cuts bullets; without it they land
{
  const shoot = (w: World) => w.shots.push({ x: w.hero.x + 30, y: w.hero.y, vx: -150, vy: 0, r: 4, dmg: 1, foe: true, kind: "foe", pierce: 0, bounce: 0, life: 5, chill: false, hit: [] });
  const w = arena();
  dummy(w, 300);
  shoot(w);
  step(w, act({ blade: true }));
  assert(w.shots.length === 0, "a swing removes bullets in its arc");
  const u = arena();
  dummy(u, 300);
  shoot(u);
  run(u, 0.5);
  assert(hp(u) === u.stats.maxHp - 1, "an uncut bullet hurts");
}

// ---- quill hits leave marks; the blade cashes them in
{
  const w = arena();
  const e = dummy(w, 50);
  run(w, 0.2, act({ quill: true }));
  assert(marks(e) === 1 && lost(e) === 4, `one dart: 4 damage and a mark, got ${lost(e)} / ${e.marks}`);
  addMark(w, e, 9);
  assert(marks(e) === 3, "marks stop at the cap");
  const before = lost(e);
  step(w, act({ blade: true }));
  assert(lost(e) - before === Math.round(9 * 2.5), `three marks: +150% blade damage, got ${lost(e) - before}`);
  assert(marks(e) === 0, "the swing consumes the marks");
  assert(arena({ ranks: { sharp: 1, haste: 1, pierce: 1, deepmark: 1 } }).stats.markCap === 5, "Deep Marks raises the cap");
}

// ---- Rupture: consumed marks burst onto the neighbours
{
  for (const rank of [0, 1]) {
    const w = arena({ ranks: { rupture: rank } });
    const e = dummy(w, 40);
    const near = dummy(w, 80);
    addMark(w, e, 2);
    step(w, act({ blade: true }));
    assert(rank === 0 ? lost(near) === 0 : lost(near) === 9, `rupture ${rank}: neighbour lost ${lost(near)}`);
  }
}

// ---- Shatter: a chilled enemy takes a crit and throws shards
{
  const w = arena({ ranks: { shatter: 1 } });
  const e = dummy(w, 40);
  // Shards fly out in a cross, a little turned; this one stands in the way of the first.
  const near = dummy(w, 40 + 48, 15);
  applyStatus(w, e, "chill");
  step(w, act({ blade: true }));
  assert(lost(e) === 18 && e.chill <= 0, `shatter crits and clears the frost, got ${lost(e)}`);
  assert(w.shots.filter((s) => s.kind === "shard").length === 4, "four shards per rank");
  run(w, 0.4);
  assert(lost(near) > 0, "a shard reaches the enemy behind");
}

// ---- Overload: two different statuses are spent in an explosion
{
  for (const rank of [0, 2]) {
    const w = arena({ ranks: { overload: rank } });
    const e = dummy(w, 100);
    const near = dummy(w, 140);
    applyStatus(w, e, "burn");
    applyStatus(w, e, "shock");
    if (rank === 0) assert(e.burn > 0 && e.shock > 0 && lost(near) === 0, "no overload without the skill");
    else assert(e.burn <= 0 && e.shock <= 0 && lost(near) === 28, `overload spends the statuses, neighbour lost ${lost(near)}`);
  }
}

// ---- shock: more damage from everything; Conductor arcs off it
{
  const w = arena({ ranks: { conductor: 1 } });
  const e = dummy(w, 60);
  const near = dummy(w, 60, 80);
  applyStatus(w, e, "shock");
  hurt(w, e, 20, "proc");
  assert(lost(e) === 25, "shocked enemies take a quarter more");
  run(w, 0.2, act({ quill: true }));
  assert(lost(near) > 0, "a quill on a shocked enemy arcs to its neighbour");
  assert(count(w, "bolt") === 1, "one arc per rank");
}

// ---- burn ticks; Wildfire spreads it on death
{
  const w = arena({ ranks: { wildfire: 1 } });
  const e = dummy(w, 100, 0, 3);
  const near = dummy(w, 140);
  applyStatus(w, e, "burn");
  run(w, 1.2);
  assert(e.hp <= 0, "burn kills over time");
  assert(near.burn > 0 && lost(near) > 0, "wildfire sets the neighbour burning");
}

// ---- every spell does its own thing
{
  const ember = arena();
  const a = dummy(ember, 120);
  run(ember, 0.6, act({ spell: true, aim: { x: a.x, y: a.y } }));
  assert(lost(a) >= 14 && a.burn > 0, "ember bursts and burns");
  assert(ember.hero.mana < ember.stats.maxMana, "a cast spends mana");

  const frost = arena({ loadout: { spell: "frost" } });
  const b = dummy(frost, 90);
  frost.shots.push({ x: frost.hero.x + 60, y: frost.hero.y, vx: 0, vy: 0, r: 4, dmg: 1, foe: true, kind: "foe", pierce: 0, bounce: 0, life: 5, chill: false, hit: [] });
  step(frost, act({ spell: true }));
  assert(b.chill > 0 && lost(b) === 8 && frost.shots.length === 0, "frost chills, hurts and wipes bullets");

  const spark = arena({ loadout: { spell: "spark" } });
  const chain = [dummy(spark, 100), dummy(spark, 100, 60), dummy(spark, 100, -60)];
  step(spark, act({ spell: true }));
  assert(chain.every((e) => e.shock > 0 && lost(e) >= 10), "spark jumps along the chain and shocks");

  const rift = arena({ loadout: { spell: "rift" } });
  const c = dummy(rift, 150, 40);
  const far = Math.hypot(c.x - (rift.hero.x + 150), c.y - rift.hero.y);
  run(rift, 1, act({ spell: true, aim: { x: rift.hero.x + 150, y: rift.hero.y } }));
  assert(Math.hypot(c.x - (rift.hero.x + 150), c.y - rift.hero.y) < far - 15, "the rift drags enemies in");
  assert(c.marks > 0 && lost(c) > 0, "the rift grinds and marks");

  const storm = arena({ boons: { stormcall: 1 } });
  const d = dummy(storm, 120);
  run(storm, 0.6, act({ spell: true, aim: { x: d.x, y: d.y } }));
  assert(d.shock > 0 && d.burn > 0, "Stormcall adds shock to a spell");
}

// ---- Spellblade and Echo
{
  const w = arena({ ranks: { spellblade: 1 }, loadout: { spell: "frost" } });
  const e = dummy(w, 40);
  step(w, act({ spell: true }));
  const before = lost(e);
  e.chill = 0;
  step(w, act({ blade: true }));
  assert(lost(e) - before === 18 && e.chill > 0, `the next swing is doubled and chills, got ${lost(e) - before}`);

  const echo = arena({ ranks: { echo: 1 }, loadout: { spell: "frost" } });
  dummy(echo, 300);
  echo.stats.maxMana = echo.hero.mana = 1000;
  run(echo, 4, act({ spell: true }));
  const casts = echo.hero.casts;
  const novas = count(echo, "blast");
  assert(novas === casts + Math.floor(casts / 3), `every third cast repeats: ${casts} casts, ${novas} rings`);
}

// ---- the dash: nothing lands during it; skills hang off it
{
  const w = arena({ ranks: { volley: 1, afterimage: 1 } });
  const e = dummy(w, 50);
  w.shots.push({ x: w.hero.x + 20, y: w.hero.y, vx: -200, vy: 0, r: 4, dmg: 1, foe: true, kind: "foe", pierce: 0, bounce: 0, life: 5, chill: false, hit: [] });
  const x0 = w.hero.x;
  step(w, act({ dash: true, mx: 1 }));
  assert(w.shots.filter((s) => s.kind === "quill").length === 8, "Parting Volley looses eight quills");
  run(w, 0.2, act({ mx: 1 }));
  assert(hp(w) === w.stats.maxHp, "a dash goes through bullets and enemies unharmed");
  assert(w.hero.x - x0 > 90, "a dash covers ground");
  assert(lost(e) > 0 && e.marks > 0, "Afterimage cuts and marks what the dash passes through");
  assert(w.hero.dashCd > 0, "the dash has a cooldown");
}

// ---- getting hurt, Thorns and Second Wind
{
  const w = arena({ boons: { thorns: 1 }, ranks: { secondwind: 1 } });
  const e = dummy(w, 60);
  hurtHero(w, 1);
  assert(hp(w) === w.stats.maxHp - 1 && lost(e) === 15, "a hit costs health and Thorns answers");
  hurtHero(w, 1);
  assert(hp(w) === w.stats.maxHp - 1, "a moment of safety follows a hit");
  w.hero.safe = 0;
  hurtHero(w, 99);
  assert(phase(w) === "play" && hp(w) === Math.ceil(w.stats.maxHp / 2) && w.revived, "Second Wind raises the hero once");
  w.hero.safe = 0;
  hurtHero(w, 99);
  assert(phase(w) === "dead", "the second fall is final");
}

// ---- boons that change the attacks
{
  const w = arena({ boons: { fork: 2, burnblade: 1, orbit: 1 } });
  const e = dummy(w, 40);
  step(w, act({ quill: true }));
  assert(w.shots.length === 3, "Forked Nib adds projectiles");
  step(w, act({ blade: true }));
  assert(e.burn > 0, "Hot Iron burns on a blade hit");
  const o = arena({ boons: { orbit: 1 } });
  const t = dummy(o, 44);
  addMark(o, t, 2);
  run(o, 2.2);
  assert(lost(t) > 0 && t.marks === 0, "the orbiting blade hits and consumes marks");
}

// ---- rooms: waves, ink, bosses
{
  const w = createWorld(99, 1, { loadout: starterLoadout(), ranks: fullRanks(), boons: { might: 5 } });
  assert(w.waves.length === 2 && w.waves.every((x) => x.length > 0), "room 1 has two waves");
  playRoom(w);
  assert(phase(w) === "cleared", "a strong hero clears room 1");
  assert(w.ink > 0 && w.pickups.length === 0, "all ink is collected when the room is cleared");

  assert(isBossRoom(5) && !isBossRoom(4), "every fifth room is a boss room");
  const b = createWorld(3, 5, { loadout: starterLoadout(), ranks: emptyRanks(), boons: {} });
  step(b, idleInput());
  const boss = b.enemies.find((e) => e.kind === "boss");
  assert(boss && boss.boss === "scribe", "room 5 holds the first boss");
  assert(boss.spawn > 0, "enemies announce themselves before they act");
  run(b, 6, idleInput());
  assert(b.shots.some((s) => s.foe), "the boss fires patterns");
  boss.spawn = 0;
  hurt(b, boss, boss.maxHp * 0.6, "proc");
  step(b, idleInput());
  assert(boss.enraged, "a boss turns angry at half health");
  hurt(b, boss, boss.maxHp, "proc");
  assert(b.shots.every((s) => !s.foe), "a dying boss takes its bullets along");
}

// ---- the same seed and inputs play out the same way
{
  const play = () => playRoom(createWorld(4242, 3, { loadout: starterLoadout(), ranks: emptyRanks(), boons: {} }), 40);
  const a = play();
  const b = play();
  assert(a.time === b.time && a.rng === b.rng && a.kills === b.kills && hp(a) === hp(b) && a.hero.x === b.hero.x, "play is deterministic");
}

// ---- real time becomes whole fixed steps
{
  const w = arena();
  dummy(w, 300);
  const advance = createStepper();
  assert(advance(w, idleInput(), DT * 3.5) === 3, "three and a half steps of time run three steps");
  assert(advance(w, idleInput(), DT * 0.5) === 1, "the rest is carried over");
  assert(advance(w, idleInput(), 10) <= Math.ceil(0.1 / DT) + 1, "a long pause does not fast-forward the room");
}

// ---- balance: a grown tree goes clearly deeper than a fresh hero
{
  let fresh = 0;
  let grown = 0;
  const seeds = [11, 222, 3333, 44444, 555555];
  for (const seed of seeds) {
    fresh += playRun(seed, newProfile(), 30).reached;
    const p = newProfile();
    p.ranks = fullRanks();
    grown += playRun(seed, p, 30).reached;
  }
  assert(fresh / seeds.length >= 3, `a fresh hero gets past the first rooms (avg ${fresh / seeds.length})`);
  assert(fresh / seeds.length < 28, `a fresh hero does not walk through everything (avg ${fresh / seeds.length})`);
  assert(grown >= fresh * 1.4, `the full tree goes deeper: ${grown} vs ${fresh}`);
}

console.log("fray engine selftest ok");
