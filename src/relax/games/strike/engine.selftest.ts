/**
 * Run: npx --yes vite-node src/relax/games/strike/engine.selftest.ts
 * Inkstrike (#180): physics, deflect, every brick property, every skill,
 * item and relic hooks, chains, bosses, determinism and balance.
 */
import { botStep, playRoom, playRun } from "./bot";
import { BASE_SPEED, abyssDamage, derive, starterLoadout, type ItemId, type Loadout, type RelicId, type SkillId } from "./content";
import {
  addBrick,
  ballSpeed,
  createStepper,
  createWorld,
  damageBrick,
  deflect,
  deflectDir,
  drainEvents,
  explode,
  lightning,
  phasedOut,
  step,
  type Brick,
  type Ev,
  type World,
} from "./engine";
import { BALL_R, BRICK_H, BRICK_W, DT, WORLD_H, WORLD_W, cellX, cellY } from "./field";
import { newProfile } from "./shop";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

type Build = { skills?: SkillId[]; items?: ItemId[]; relics?: RelicId[]; power?: number };
function loadout(b: Build = {}): Loadout {
  return {
    skills: b.skills ?? [],
    items: b.items ?? [],
    relics: b.relics ?? [],
    levels: { hp: 0, power: b.power ?? 0, focus: 0, luck: 0 },
  };
}
/** An empty field: the ball in the middle, flying up, nothing else. */
function arena(b: Build = {}, room = 1): World {
  const w = createWorld(7, room, loadout(b));
  w.bricks = [];
  w.bumpers = [];
  w.shots = [];
  w.ball.x = 240;
  w.ball.y = 400;
  w.ball.vx = 0;
  w.ball.vy = -w.stats.speed;
  w.events = [];
  return w;
}
/** A brick with plenty of health unless told otherwise. */
function put(w: World, kind: Parameters<typeof addBrick>[1], col: number, row: number, hp = 50): Brick {
  const b = addBrick(w, kind, cellX(col), cellY(row));
  b.hp = b.maxHp = hp;
  b.t = 99;
  return b;
}
const run = (w: World, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / DT) && w.phase === "play"; i += 1) step(w);
};
/** Fly the ball straight up into the brick's underside and stop after the hit. */
function strike(w: World, b: Brick): void {
  w.ball.x = b.x + b.w / 2;
  w.ball.y = b.y + b.h + BALL_R + 3;
  w.ball.vx = 0;
  w.ball.vy = -ballSpeed(w);
  const hits = w.ball.hits;
  for (let i = 0; i < 40 && w.ball.hits === hits && w.phase === "play"; i += 1) step(w);
}
const events = (w: World, type: Ev["type"]) => drainEvents(w).filter((e) => e.type === type);
const hpOf = (b: Brick): number => b.hp;
const phase = (w: World): string => w.phase;
const ballHp = (w: World): number => w.ball.hp;
const shotCount = (w: World): number => w.shots.length;
const strikeCount = (w: World): number => w.strikes.length;

// ---- a step is small next to every obstacle, even boosted
assert(BASE_SPEED * 1.6 * DT < BALL_R, "boosted ball moves less than its radius per step");
assert(BASE_SPEED * 1.6 * DT < BRICK_H / 2, "…and less than half a brick");

// ---- no tunnelling: a wall of scenery bricks is never crossed
for (let i = 0; i < 200; i += 1) {
  const w = arena();
  for (let c = 0; c < 10; c += 1) addBrick(w, "wall", cellX(c), cellY(4));
  // Close the side gaps.
  addBrick(w, "wall", -40, cellY(4), 44);
  addBrick(w, "wall", WORLD_W - 4, cellY(4), 44);
  w.bricks.push(...[put(w, "plain", 0, 0)]); // something left to fight, behind the wall
  const a = ((i % 40) / 40 - 0.5) * 2.6;
  w.ball.x = 30 + ((i * 37) % (WORLD_W - 60));
  w.ball.y = 300 + (i % 9) * 20;
  w.ball.boost = 99;
  w.ball.boostMul = 1.6;
  w.ball.vx = Math.sin(a) * 100;
  w.ball.vy = -Math.cos(a) * 100;
  w.ball.hp = 9999;
  for (let s = 0; s < 1500; s += 1) {
    if (w.ball.vy > 0 && w.ball.y > 500) w.ball.vy = -Math.abs(w.ball.vy);
    step(w);
    assert(w.ball.y > cellY(4), `ball ${i} tunnelled through the wall`);
    assert(w.ball.x >= BALL_R - 1e-6 && w.ball.x <= WORLD_W - BALL_R + 1e-6, "ball stays inside the side walls");
  }
}

// ---- a new room
let w = createWorld(3, 1, starterLoadout());
assert(w.phase === "play" && w.bricks.length > 0 && w.ball.vy < 0 && w.ball.hp === w.stats.maxHp, "room starts with the ball flying up");
assert(Math.abs(Math.hypot(w.ball.vx, w.ball.vy) - w.stats.speed) < 1e-6, "at its own speed");
assert(createWorld(3, 2, starterLoadout(), { hp: 4 }).ball.hp === 4, "health carries between rooms");

// ---- deflect and focus
w = arena();
put(w, "plain", 0, 0);
const focus0 = w.ball.focus;
assert(deflect(w, 240, 100) && w.ball.focus === focus0 - 1, "deflect spends a focus charge");
assert(Math.abs(w.ball.vx) < 1e-6 && w.ball.vy < 0, "the ball heads for the point");
assert(deflect(w, 440, 400) && w.ball.vx > 0 && Math.abs(w.ball.vy) < 1e-6, "…wherever it is");
assert(deflectDir(w, -1, 0) && w.ball.vx < 0, "keyboard deflect turns in a direction");
assert(!deflect(w, 100, 100) && w.ball.focus < 1, "no focus, no deflect");
run(w, 3);
assert(w.ball.focus >= 1 && deflect(w, 240, 100), "focus comes back with time");
w.ball.focus = 99;
step(w);
assert(w.ball.focus === w.stats.focusMax, "focus is capped");

// ---- the abyss
w = arena();
put(w, "plain", 0, 0);
w.ball.y = WORLD_H - 20;
w.ball.vy = w.stats.speed;
run(w, 0.2);
assert(ballHp(w) === w.stats.maxHp - abyssDamage(1) && w.ball.vy < 0, "the abyss costs health and throws the ball back");
assert(events(w, "abyss").length === 1, "abyss event");
w = arena({ relics: ["abysswalker"] });
put(w, "plain", 0, 0);
w.ball.y = WORLD_H - 20;
w.ball.vy = w.stats.speed;
run(w, 0.2);
assert(ballHp(w) === w.stats.maxHp - 1, "abyss walker halves the price");

// ---- hits, kills, clearing
w = arena({ power: 1 });
let b = put(w, "plain", 5, 2, 7);
strike(w, b);
assert(hpOf(b) === 4 && w.ball.vy > 0, "a hit deals power and bounces");
b.hp = 1;
addBrick(w, "wall", cellX(0), cellY(0));
strike(w, b);
assert(phase(w) === "cleared" && w.gold > 0 && w.kills === 1, "last enemy down: room cleared (walls do not count), gold earned");
step(w);
assert(phase(w) === "cleared", "a cleared room stays still");

w = arena();
w.ball.hp = 1;
put(w, "plain", 0, 0);
w.ball.y = WORLD_H - 20;
w.ball.vy = w.stats.speed;
run(w, 0.2);
assert(phase(w) === "dead" && ballHp(w) === 0, "no health left ends the run");

// ---- brick properties
w = arena();
b = put(w, "armored", 5, 2, 9);
strike(w, b);
assert(hpOf(b) === 8, "armoured: 1 less from every hit");
assert(damageBrick(w, b, 1, "bullet") === 0 && hpOf(b) === 8, "…down to nothing");

w = arena();
b = put(w, "thorn", 5, 2);
strike(w, b);
assert(ballHp(w) === w.stats.maxHp - 1, "thorn: touching it hurts");
w = arena({ items: ["spikes"] });
b = put(w, "thorn", 5, 2, 9);
strike(w, b);
assert(ballHp(w) === w.stats.maxHp && hpOf(b) === 9 - 3, "spiked hull: no pain, more damage");

w = arena();
b = put(w, "booster", 5, 2);
strike(w, b);
assert(w.ball.boost > 0 && Math.abs(ballSpeed(w) - w.stats.speed * 1.5) < 1e-6, "booster: the ball leaves much faster");
w.bricks = [];
put(w, "plain", 0, 0);
w.ball.hp = 9999;
run(w, 3);
assert(Math.abs(ballSpeed(w) - w.stats.speed) < 1e-6, "…for a while");

w = arena();
b = put(w, "bomb", 5, 2, 1);
const neighbour = put(w, "plain", 6, 2, 9);
const far = put(w, "plain", 0, 8, 9);
strike(w, b);
assert(hpOf(neighbour) === 7 && hpOf(far) === 9, "bomb: its blast damages bricks nearby");
assert(ballHp(w) === w.stats.maxHp - 2, "…and the ball");

w = arena();
b = put(w, "splitter", 5, 2, 1);
put(w, "plain", 0, 0);
strike(w, b);
const shards = w.bricks.filter((x) => x.kind === "shard");
assert(shards.length === 2 && shards.every((s) => s.w < BRICK_W / 2 + 1) && shards[0]!.x !== shards[1]!.x, "splitter: breaks into two shards");

w = arena();
put(w, "magnet", 8, 6);
w.ball.x = 300;
w.ball.y = 300;
w.ball.vx = 0;
w.ball.vy = -w.stats.speed;
run(w, 0.25);
assert(w.ball.vx > 20, "magnet: pulls the ball off its line");
assert(Math.abs(Math.hypot(w.ball.vx, w.ball.vy) - ballSpeed(w)) < 1, "…without changing its speed");

w = arena();
b = put(w, "phase", 5, 2, 9);
while (!phasedOut(w, b)) step(w);
assert(damageBrick(w, b, 3, "bullet") === 0, "phase: untouchable while out");
w.ball.x = b.x + b.w / 2;
w.ball.y = b.y + b.h + BALL_R + 3;
w.ball.vx = 0;
w.ball.vy = -w.stats.speed;
run(w, 0.15);
assert(w.ball.y < b.y && hpOf(b) === 9, "…and the ball flies through");
while (phasedOut(w, b)) step(w);
assert(damageBrick(w, b, 3, "bullet") === 3, "phase: solid again later");

w = arena();
b = put(w, "mover", 4, 2);
const x0 = b.x;
run(w, 0.5);
assert(b.x !== x0, "mover: slides");
run(w, 30);
assert(b.x >= 0 && b.x + b.w <= WORLD_W, "…and stays in the field");

w = arena();
b = put(w, "spawner", 5, 3);
b.t = 0.1;
w.ball.hp = 9999;
run(w, 0.3);
assert(w.bricks.filter((x) => x.kind === "plain").length === 1, "spawner: adds a plain brick");

w = arena();
b = put(w, "mender", 5, 3);
const hurt = put(w, "plain", 6, 3, 9);
hurt.hp = 4;
b.t = 0.1;
run(w, 0.3);
assert(hpOf(hurt) === 5, "mender: heals its neighbours");

w = arena();
b = put(w, "shooter", 5, 0);
b.t = 0.05;
w.ball.x = b.x + b.w / 2;
w.ball.y = 300;
w.ball.vx = 0;
w.ball.vy = -1;
run(w, 0.1);
assert(w.shots.length === 1 && w.shots[0]!.enemy && w.shots[0]!.vy > 0, "shooter: fires at the ball");
run(w, 1.2);
assert(ballHp(w) === w.stats.maxHp - 1, "…and its shot hurts");

w = arena();
const rich = put(w, "gold", 5, 2, 1);
put(w, "plain", 0, 0);
strike(w, rich);
const goldFromGold = w.gold;
w = arena();
const poor = put(w, "plain", 5, 2, 1);
put(w, "plain", 0, 0);
strike(w, poor);
assert(goldFromGold > w.gold, "gold brick: worth more");

w = arena();
put(w, "plain", 0, 0);
w.bumpers = [{ x: 240, y: 300, r: 13 }];
w.ball.x = 240;
w.ball.y = 340;
w.ball.vx = 0;
w.ball.vy = -w.stats.speed;
run(w, 0.2);
assert(w.ball.vy > 0 && w.ball.boost > 0 && ballSpeed(w) > w.stats.speed * 1.5, "ultra-bouncer: kicks the ball away, faster");

// ---- maluses
w = arena();
b = put(w, "plain", 0, 0, 9);
w.ball.hp = 9999;
b.burn = 2;
run(w, 1.7);
assert(hpOf(b) === 9 - 3, "burning: 1 damage every 0.8 s");
b.brittle = 5;
assert(damageBrick(w, b, 1, "bullet") === 2, "brittle: takes 1 more");
w = arena();
b = put(w, "shooter", 5, 0);
b.t = 0.2;
b.shock = 1;
run(w, 0.6);
assert(w.shots.length === 0, "shocked: does not shoot");
run(w, 0.8);
assert(shotCount(w) === 1, "…until it wears off");

// ---- skills
w = arena({ skills: ["volley"] });
put(w, "plain", 5, 0);
deflect(w, 240, 100);
assert(w.shots.length === 3 && w.shots.every((s) => !s.enemy && s.vy < 0), "volley: three bullets along the new heading");

w = arena({ skills: ["burst"] });
b = put(w, "plain", 5, 2);
const beside = put(w, "plain", 6, 2, 9);
for (let i = 0; i < 4; i += 1) strike(w, b);
assert(hpOf(beside) === 9, "burst: nothing before the fifth hit");
strike(w, b);
assert(hpOf(beside) === 9 - w.stats.power && events(w, "explosion").length === 1, "burst: the fifth hit explodes");

w = arena({ skills: ["arc"] });
b = put(w, "plain", 5, 2);
const a1 = put(w, "plain", 6, 2, 9);
const a2 = put(w, "plain", 7, 2, 9);
const a3 = put(w, "plain", 0, 9, 9);
strike(w, b);
assert(hpOf(a1) === 9 - w.stats.power && hpOf(a3) === 9, "arc: lightning jumps to a nearby brick, not a distant one");
assert(a1.shock > 0 && hpOf(a2) === 9, "arc: shocks what it hits; two jumps only (the struck brick is the first)");

w = arena({ skills: ["aura"] });
b = put(w, "plain", 5, 5, 9);
const outside = put(w, "plain", 0, 0, 9);
w.ball.x = b.x + b.w / 2;
w.ball.y = b.y + b.h + 30;
w.ball.vx = w.stats.speed;
w.ball.vy = 0;
step(w);
assert(hpOf(b) < 9 && b.burn > 0 && hpOf(outside) === 9 && outside.burn === 0, "aura: burns bricks close to the ball");

w = arena({ skills: ["hex"] });
b = put(w, "plain", 5, 2);
strike(w, b);
assert(b.brittle > 0, "hex: hits make the brick brittle");

w = arena({ skills: ["turret"] });
put(w, "plain", 5, 0);
w.ball.vx = w.stats.speed;
w.ball.vy = 0;
step(w);
assert(w.shots.length === 1 && !w.shots[0]!.enemy, "turret: fires by itself");
run(w, 1);
assert(w.shots.length <= 1, "…on a timer");

w = arena({ skills: ["ward"] });
put(w, "plain", 0, 0);
w.ball.y = WORLD_H - 12;
w.ball.vy = w.stats.speed;
w.shots.push({ x: w.ball.x + 60, y: w.ball.y - 40, vx: 0, vy: 0, dmg: 1, enemy: true, homing: false, life: 9, depth: 0 });
w.shots.push({ x: 20, y: 20, vx: 0, vy: 0, dmg: 1, enemy: true, homing: false, life: 9, depth: 0 });
run(w, 0.1);
assert(w.ball.shield && w.shots.length === 1, "ward: being hurt raises a shield and clears nearby shots");
w.ball.invuln = 0;
const hpShielded = w.ball.hp;
w.ball.y = WORLD_H - 12;
w.ball.vy = w.stats.speed;
run(w, 0.1);
assert(ballHp(w) === hpShielded && !w.ball.shield, "…which absorbs the next blow");

w = arena({ skills: ["dash"] });
const d1 = put(w, "plain", 5, 4, 9);
const d2 = put(w, "plain", 5, 2, 9);
w.ball.x = d1.x + d1.w / 2;
w.ball.y = d1.y + d1.h + 40;
deflect(w, w.ball.x, 0);
run(w, 0.45);
assert(hpOf(d1) < 9 && hpOf(d2) < 9 && w.ball.y < d2.y, "dash: pierces through bricks, hitting each");

w = arena({ skills: ["charge"] });
b = put(w, "plain", 5, 2, 20);
w.ball.x = 240;
w.ball.y = 20;
w.ball.vx = 0;
w.ball.vy = -w.stats.speed;
run(w, 0.1);
assert(w.ball.doubleNext, "charge: a wall bounce charges the next hit");
strike(w, b);
assert(hpOf(b) === 20 - w.stats.power * 2 && !w.ball.doubleNext, "…which is doubled, once");

w = arena({ skills: ["swarm"] });
b = put(w, "plain", 5, 2, 1);
const prey = put(w, "plain", 2, 2, 9);
strike(w, b);
assert(w.shots.length === 2 && w.shots.every((s) => s.homing), "swarm: a kill releases two homing sparks");
w.ball.hp = 9999;
run(w, 2.5);
assert(hpOf(prey) < 9, "…that find a brick");

// ---- items
assert(derive(loadout({ items: ["heavy"] })).power === 3 && derive(loadout({ items: ["heavy"] })).speed < BASE_SPEED, "heavy core: more power, less speed");
assert(derive(loadout({ items: ["feather"] })).focusMax === 4 && derive(loadout({ items: ["plating"] })).maxHp === 14, "feather shell and plating");
assert(derive(loadout({ items: ["coin"] })).goldMul > 1 && derive(loadout({ relics: ["glass"] })).power === 4 && derive(loadout({ relics: ["glass"] })).maxHp === 6, "lucky coin; glass ball");

const shootAt = (wd: World, target: Brick) => {
  wd.shots.push({ x: target.x + target.w / 2, y: target.y + target.h + 6, vx: 0, vy: -420, dmg: 1, enemy: false, homing: false, life: 2, depth: 0 });
  run(wd, 0.05);
};
w = arena({ items: ["powder"] });
b = put(w, "plain", 5, 2, 9);
const next = put(w, "plain", 6, 2, 9);
shootAt(w, b);
assert(hpOf(b) === 9 - 2 && hpOf(next) === 8, "powder bag: bullets burst on impact");

w = arena({ items: ["conductor"] });
b = put(w, "plain", 5, 2, 9);
const linked = put(w, "plain", 6, 2, 9);
shootAt(w, b);
assert(b.shock > 0 && hpOf(b) === 9 - 2 && hpOf(linked) === 9, "conductor: bullets carry a spark into what they hit");

w = arena({ items: ["prism"] });
const row = [0, 1, 2, 3, 4].map((c) => put(w, "plain", c + 2, 2, 9));
lightning(w, row[0]!.x, row[0]!.y + 40, row[0]!, 2, 1, 1);
assert(row.filter((x) => x.hp === 8).length === 4, "prism: lightning jumps two bricks further");

w = arena({ items: ["tinder"] });
b = put(w, "plain", 5, 2, 9);
explode(w, b.x, b.y, 40, 1, 1);
assert(b.burn > 0, "tinderbox: explosions set bricks on fire");

w = arena({ skills: ["aura"], items: ["lens"] });
b = put(w, "plain", 5, 5, 9);
w.ball.x = b.x + b.w / 2;
w.ball.y = b.y + b.h + 70; // out of the normal aura's reach
w.ball.vx = w.stats.speed;
w.ball.vy = 0;
step(w);
assert(b.burn > 0 && b.brittle > 0, "lens: a wider aura that also makes bricks brittle");

// ---- relics
w = arena({ relics: ["overload"] });
b = put(w, "plain", 5, 2, 20);
const bystander = put(w, "plain", 6, 2, 20);
b.burn = 3;
lightning(w, b.x, b.y + 40, b, 1, 1, 1);
assert(events(w, "explosion").length === 1 && hpOf(bystander) === 19, "overload: lightning into a burning brick explodes");

w = arena({ skills: ["volley"], relics: ["echo"] });
put(w, "plain", 5, 0);
w.ball.focus = 9;
w.stats.focusMax = 9;
for (let i = 0; i < 2; i += 1) {
  deflect(w, 240, 100);
  w.shots = [];
  run(w, 0.7);
}
w.shots = [];
deflect(w, 240, 100);
assert(w.shots.length === 6, "echo: every third skill trigger happens twice");

w = arena({ relics: ["vampire"] });
w.ball.hp = 5;
put(w, "plain", 0, 0);
for (let i = 0; i < 8; i += 1) damageBrick(w, put(w, "plain", 5, 2, 1), 5, "bullet");
assert(ballHp(w) === 6, "vampire: every eighth kill heals 1");

w = arena({ relics: ["secondwind"] });
put(w, "plain", 0, 0);
w.ball.hp = 1;
w.ball.y = WORLD_H - 12;
w.ball.vy = w.stats.speed;
run(w, 0.1);
assert(phase(w) === "play" && ballHp(w) === 4 && w.revived, "second wind: survive once");
assert(createWorld(1, 2, loadout({ relics: ["secondwind"] }), { revived: true }).revived, "…and only once per run");

w = arena({ relics: ["chain"] });
const line = [3, 4, 5, 6].map((c) => put(w, "plain", c, 2, 1));
put(w, "plain", 0, 9);
explode(w, line[0]!.x + 10, line[0]!.y + 10, 20, 1, 0);
assert(line.every((x) => x.hp <= 0), "chain reaction: what an explosion kills explodes in turn");

w = arena({ relics: ["momentum"] });
b = put(w, "plain", 5, 2, 50);
strike(w, b);
strike(w, b);
strike(w, b);
assert(hpOf(b) === 50 - (2 + 3 + 4), "momentum: consecutive hits without a wall hit harder");

w = arena({ relics: ["bounty"] }, 5);
const bossA = addBrick(w, "boss", 100, 100, 100, 40, "bastion");
bossA.hp = 1;
put(w, "plain", 0, 0);
damageBrick(w, bossA, 5, "bullet");
const withBounty = w.gold + w.goldFrac;
w = arena({}, 5);
const bossB = addBrick(w, "boss", 100, 100, 100, 40, "bastion");
bossB.hp = 1;
put(w, "plain", 0, 0);
damageBrick(w, bossB, 5, "bullet");
assert(Math.abs(withBounty - 2 * (w.gold + w.goldFrac)) < 1e-9, "bounty: bosses pay double");

w = arena({ relics: ["static"] });
b = put(w, "plain", 5, 2, 50);
const zap = put(w, "plain", 6, 2, 50);
w.ball.charge = 5;
strike(w, b);
assert(hpOf(zap) < 50 && w.ball.charge === 0, "static field: stored wall bounces discharge as lightning");

// ---- chains across skills, items and relics
// 1. deflect → volley → bullets burst (powder) → blasts burn (tinder)
w = arena({ skills: ["volley"], items: ["powder", "tinder"] });
b = put(w, "plain", 5, 4, 30);
const c1 = put(w, "plain", 6, 4, 30);
w.ball.x = b.x + b.w / 2;
w.ball.y = b.y + 120;
deflect(w, w.ball.x, 0);
w.ball.vy = 1; // keep the ball itself away
w.ball.vx = 0;
run(w, 0.4);
assert(hpOf(b) < 30 && hpOf(c1) < 30 && b.burn > 0 && c1.burn > 0, "chain 1: volley → bursting bullets → burning bricks");

// 2. aura burns → arc lightning → overload explosion
w = arena({ skills: ["aura", "arc"], relics: ["overload"] });
b = put(w, "plain", 5, 3, 40);
const c2 = put(w, "plain", 7, 3, 40);
strike(w, b);
assert(b.burn > 0 && events(w, "explosion").length >= 1, "chain 2: aura → arc → overload");
assert(hpOf(c2) < 40, "…reaching a brick the ball never touched");

// 3. burst → tinder burn + chain reaction through a row of weak bricks
w = arena({ skills: ["burst"], items: ["tinder"], relics: ["chain"] });
b = put(w, "plain", 4, 3, 99);
const weak = [5, 6, 7].map((c) => put(w, "plain", c, 3, 1));
const beyond = put(w, "plain", 8, 3, 1);
w.ball.hits = 4;
strike(w, b);
assert(weak.every((x) => x.hp <= 0) && b.burn > 0, "chain 3: burst → fire → chain reaction along the row");
assert(hpOf(beyond) === 1, "…which stops at the depth limit instead of running on for ever");

// Chains always end: the wildest build in a crowded room neither hangs nor floods.
w = createWorld(11, 12, loadout({ skills: ["volley", "burst", "arc"], items: ["powder", "conductor"], relics: ["overload", "chain", "echo"], power: 3 }));
w.ball.hp = 99999;
w.stats.maxHp = 99999;
const t0 = Date.now();
for (let i = 0; i < 120 * 40 && w.phase === "play"; i += 1) {
  if (i % 60 === 0) deflect(w, 240, 100);
  step(w);
  assert(w.shots.length <= 90 && w.events.length <= 300 && w.bricks.length <= 90, "shots, events and bricks stay bounded");
}
assert(Date.now() - t0 < 8000, "a 40 s fight with every chain resolves quickly");

// ---- bosses
w = arena({}, 5);
let boss = addBrick(w, "boss", cellX(3), cellY(2), 188, 44, "bastion");
boss.t = 0.1;
boss.t2 = 0.1;
w.ball.hp = 9999;
run(w, 0.3);
assert(w.shots.filter((s) => s.enemy).length === 1, "bastion: fires at the ball");
assert(w.bricks.filter((x) => x.kind === "shooter").length === 2, "bastion: grows turrets at its sides");
damageBrick(w, boss, boss.hp - Math.floor(boss.maxHp / 2), "bullet");
assert(boss.phase === 2 && events(w, "bossPhase").length === 1, "boss: second phase at half health");
w.shots = [];
boss.t = 0.05;
w.bricks = [boss];
run(w, 0.1);
assert(w.shots.filter((s) => s.enemy).length === 3, "bastion, phase two: a spread of three");

w = arena({}, 10);
boss = addBrick(w, "boss", cellX(3), cellY(2), 188, 44, "hive");
const hx = boss.x;
boss.t = 0.1;
w.ball.hp = 9999;
run(w, 0.4);
assert(boss.x !== hx && w.bricks.filter((x) => x.kind === "shard").length === 1, "hive: moves and drops shards");
damageBrick(w, boss, boss.hp - Math.floor(boss.maxHp / 2), "bullet");
boss.t = 0.05;
run(w, 0.2);
assert(Math.abs(boss.vx) > 60 && w.bricks.some((x) => x.kind === "thorn"), "hive, phase two: faster, and it drops thorns");

w = arena({}, 15);
boss = addBrick(w, "boss", cellX(3), cellY(2), 188, 68, "storm");
boss.t = 0.05;
w.ball.x = 100;
w.ball.y = 500;
w.ball.vx = 0;
w.ball.vy = -1;
run(w, 0.1);
assert(w.strikes.length === 2 && w.strikes.some((s) => w.ball.x >= s.x && w.ball.x <= s.x + s.w), "storm core: marks columns, one on the ball");
const hpBeforeStrike = w.ball.hp;
const marked = w.strikes.find((s) => w.ball.x >= s.x && w.ball.x <= s.x + s.w)!;
// Hover in the marked column until it lands.
for (let i = 0; i < 160; i += 1) {
  w.ball.x = marked.x + 20;
  w.ball.y = 500;
  w.ball.vx = 0;
  w.ball.vy = i % 2 === 0 ? -1 : 1;
  boss.t = 99;
  step(w);
}
assert(ballHp(w) === hpBeforeStrike - 2 && strikeCount(w) === 0 && events(w, "strike").length === 2, "storm core: the strike lands after its warning");
w = arena({}, 15);
boss = addBrick(w, "boss", cellX(3), cellY(2), 188, 68, "storm");
boss.t = 99;
w.ball.x = 240;
w.ball.y = 250;
w.ball.vx = w.stats.speed;
w.ball.vy = 0;
run(w, 0.1);
assert(w.ball.vy < 0, "storm core: pulls the ball in");
boss.phase = 2;
w.ball.x = 240;
w.ball.y = 250;
w.ball.vx = w.stats.speed;
w.ball.vy = 0;
run(w, 0.1);
assert(w.ball.vy > 0, "storm core, phase two: pushes it away");

// ---- the room cannot stall
w = arena();
b = put(w, "plain", 9, 0, 9);
w.ball.x = 100;
w.ball.y = 620;
w.ball.vx = w.stats.speed;
w.ball.vy = 0;
w.ball.hp = 9999;
run(w, 40);
assert(hpOf(b) < 9, "after a while the ball finds a brick by itself");

// ---- determinism
const replay = (seed: number) => {
  const world = createWorld(seed, 7, loadout({ skills: ["volley", "arc", "swarm"], items: ["powder"], relics: ["static"] }));
  for (let i = 0; i < 120 * 12 && world.phase === "play"; i += 1) botStep(world);
  world.events = [];
  return JSON.stringify(world);
};
assert(replay(5) === replay(5), "same seed and inputs → same fight");
assert(replay(5) !== replay(6), "another seed, another fight");
const drained = createWorld(9, 3, starterLoadout());
const kept = createWorld(9, 3, starterLoadout());
for (let i = 0; i < 2000; i += 1) {
  step(drained);
  drainEvents(drained);
  step(kept);
}
kept.events = [];
assert(JSON.stringify(drained) === JSON.stringify(kept), "draining events never changes the fight");
const at60 = createWorld(4, 2, starterLoadout());
const at120 = createWorld(4, 2, starterLoadout());
const s60 = createStepper();
const s120 = createStepper();
let n60 = 0;
let n120 = 0;
for (let i = 0; i < 120; i += 1) n60 += s60(at60, 1 / 60);
for (let i = 0; i < 240; i += 1) n120 += s120(at120, 1 / 120);
assert(n60 === 240 && n120 === 240 && JSON.stringify(at60) === JSON.stringify(at120), "same fight at 60 Hz and 120 Hz");
assert(createStepper()(createWorld(1, 1, starterLoadout()), 5) <= 12, "a long stall is clamped, not replayed");

// ---- balance: a scripted player that only deflects away from the abyss
let cleared = 0;
const SEEDS = 200;
for (let seed = 1; seed <= SEEDS; seed += 1) {
  if (playRoom(createWorld(seed * 7919, 1, starterLoadout())).phase === "cleared") cleared += 1;
}
assert(cleared >= SEEDS * 0.95, `room 1 cleared in ${cleared}/${SEEDS} runs (need 95%)`);
// Purchases persist, so the same ball gets further run after run.
let first = 0;
let later = 0;
const BALLS = 8;
for (let seed = 1; seed <= BALLS; seed += 1) {
  const profile = newProfile();
  first += playRun(seed * 104729, profile, 1).reached;
  playRun(seed * 104729 + 1, profile, profile.checkpoint);
  later += playRun(seed * 104729 + 2, profile, profile.checkpoint).reached;
  assert(profile.owned.skills.length + profile.owned.items.length + profile.owned.relics.length > 1, "things bought are kept");
}
assert(first / BALLS >= 4, `a first run gets past the early rooms (average room ${(first / BALLS).toFixed(1)})`);
assert(later > first, `a third run goes deeper than the first (${(later / BALLS).toFixed(1)} vs ${(first / BALLS).toFixed(1)})`);

console.log(
  `strike engine selftest ok (room 1: ${cleared}/${SEEDS}; first run reaches room ${(first / BALLS).toFixed(1)}, third ${(later / BALLS).toFixed(1)})`,
);
