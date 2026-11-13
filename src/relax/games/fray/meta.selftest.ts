/**
 * Run: npx --yes vite-node src/relax/games/fray/meta.selftest.ts
 * Inkfray (#181): what persists — the skill tree, the armory, rewards, and
 * tolerant reading of saved state.
 */
import { readFileSync } from "node:fs";
import { BLADE_IDS, BOON_IDS, BOSSES, PATHS, QUILL_IDS, SKILL_IDS, SPELL_IDS, TREE, derive, emptyRanks, fullRanks, skillPrice, starterLoadout } from "./content";
import { createWorld } from "./engine";
import { buildOf, clearRoom, endRun, equip, learn, learnState, newProfile, newRun, normalizeProfile, normalizeRun, rollRewards, takeReward } from "./meta";

const num = (v: number): number => v;
const str = (v: string): string => v;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

// ---- the tree: four paths, learned in order, paid in ink
{
  assert(PATHS.length === 4 && PATHS.every((p) => TREE[p].length === 6), "four paths of six skills");
  assert(new Set(SKILL_IDS).size === 24, "skill ids are unique");
  const p = newProfile();
  assert(learnState(p, "edge") === "poor", "no ink, no skill");
  assert(learnState(p, "reach") === "locked", "a path is learned in order");
  p.ink = 1000;
  assert(!learn(p, "reach"), "a locked skill cannot be bought");
  const price = skillPrice("edge", 0);
  assert(learn(p, "edge") && p.ranks.edge === 1 && p.ink === 1000 - price, "learning spends ink");
  assert(skillPrice("edge", 1) > price && skillPrice("reach", 0) > price, "higher ranks and deeper skills cost more");
  assert(learn(p, "edge") && learn(p, "edge") && learnState(p, "edge") === "mastered" && !learn(p, "edge"), "ranks stop at the top");
  assert(learn(p, "reach"), "the next skill opens");
  assert(learnState(p, "sharp") !== "locked", "the first skill of every path is open: the player picks a path");
}

// ---- skills and boons change the numbers
{
  const base = derive({ loadout: starterLoadout(), ranks: emptyRanks(), boons: {} });
  const full = derive({ loadout: starterLoadout(), ranks: fullRanks(), boons: {} });
  assert(full.bladeDmg > base.bladeDmg && full.quillDmg > base.quillDmg && full.spellMult > base.spellMult, "each path strengthens its attack");
  assert(full.maxHp > base.maxHp && full.speed > base.speed && full.dashCd < base.dashCd && full.inkMult > base.inkMult, "Vigor strengthens the body");
  const boons = derive({ loadout: starterLoadout(), ranks: emptyRanks(), boons: { might: 2, swift: 1, heart: 1, fork: 1 } });
  assert(boons.bladeDmg > base.bladeDmg && boons.bladeCd < base.bladeCd && boons.maxHp === base.maxHp + 1 && boons.quillCount === 2, "boons stack on top");
}

// ---- runs: rewards, unlocks for good, ink kept
{
  const p = newProfile();
  const run = newRun(p, 123);
  assert(run.room === 1 && run.hp === derive(buildOf(p, run)).maxHp && !run.owed, "a run starts whole in room 1");
  const w = createWorld(run.seed, run.room, buildOf(p, run), { hp: run.hp });
  w.ink = 17;
  w.hero.hp = 2;
  clearRoom(p, run, w);
  assert(p.ink === 17 && run.ink === 17 && num(run.room) === 2 && num(run.hp) === 2 && run.owed && p.bestRoom === 1, "clearing banks ink and moves on");

  const offers = rollRewards(p, run);
  assert(offers.length === 3 && new Set(offers.map((o) => `${o.kind}:${o.id}`)).size === 3, "three different rewards");
  assert(JSON.stringify(offers) === JSON.stringify(rollRewards(p, run)), "the same rewards are offered after closing the app");
  assert(offers.some((o) => o.kind === "boon" && o.id === "rest"), "a hurt hero is offered a rest");
  takeReward(p, run, { kind: "boon", id: "rest" });
  assert(num(run.hp) === 5 && !run.owed, "rest heals");
  takeReward(p, run, { kind: "boon", id: "heart" });
  assert(run.boons.heart === 1 && num(run.hp) === 6, "more maximum health is health gained");

  takeReward(p, run, { kind: "spell", id: "spark" });
  assert(p.armory.spell.includes("spark") && run.loadout.spell === "spark", "a found spell is carried at once");
  assert(str(p.loadout.spell) === "ember" && equip(p, "spell", "spark") && str(p.loadout.spell) === "spark", "and can start later runs");
  assert(!equip(p, "blade", "maul"), "what was not found cannot be equipped");

  // Across many rooms every weapon turns up, and unique boons are not offered twice.
  run.boons.burnblade = 1;
  const seen = new Set<string>();
  for (let room = 2; room < 400; room += 1) {
    run.room = room;
    for (const o of rollRewards(p, run)) {
      seen.add(`${o.kind}:${o.id}`);
      assert(!(o.kind === "boon" && o.id === "burnblade"), "a unique boon is offered once");
    }
  }
  for (const id of BLADE_IDS) assert(id === "saber" || seen.has(`blade:${id}`), `blade ${id} can be found`);
  for (const id of QUILL_IDS) assert(id === "dart" || seen.has(`quill:${id}`), `quill ${id} can be found`);
  assert(seen.has("spell:frost") && seen.has("spell:rift") && !seen.has("spell:spark"), "only missing weapons are offered");

  const before = p.ink;
  w.ink = 4;
  endRun(p, run, w);
  assert(p.ink === before + 4 && p.runs === 1, "ink is kept when the hero falls");
}

// ---- saved state is read tolerantly
{
  for (const junk of [null, undefined, 3, "x", [], { ranks: 5, armory: "no", loadout: [] }]) {
    const p = normalizeProfile(junk);
    assert(JSON.stringify(p) === JSON.stringify(newProfile()), `junk ${JSON.stringify(junk)} reads as a clean profile`);
  }
  const p = normalizeProfile({
    ink: 41.9,
    ranks: { edge: 99, reach: 0, rupture: 2, sharp: -1, lore: 1, nonsense: 3 },
    armory: { blade: ["maul", "gun"], quill: "dart", spell: ["spark"] },
    loadout: { blade: "maul", quill: "lance", spell: "spark" },
    bestRoom: 7,
    auto: true,
  });
  assert(p.ink === 41 && p.bestRoom === 7 && p.auto, "numbers are cleaned");
  assert(p.ranks.edge === 3 && p.ranks.rupture === 0 && p.ranks.sharp === 0 && p.ranks.lore === 1, "ranks are capped and a gap ends a path");
  assert(p.armory.blade.join() === "saber,maul" && p.armory.quill.join() === "dart" && p.armory.spell.join() === "ember,spark", "the starters are always owned");
  assert(p.loadout.blade === "maul" && p.loadout.quill === "dart" && p.loadout.spell === "spark", "only owned things are carried");
  const round = normalizeProfile(JSON.parse(JSON.stringify(p)));
  assert(JSON.stringify(round) === JSON.stringify(p), "a saved profile reads back the same");

  assert(normalizeRun(null, p) === null && normalizeRun({ seed: 1, room: 0, hp: 3 }, p) === null && normalizeRun({ seed: 1, room: 2, hp: 0 }, p) === null, "a broken run is dropped");
  const run = normalizeRun({ seed: 5, room: 4, hp: 3, boons: { might: 2, burnblade: 7, junk: 1 }, loadout: { blade: "scythe" }, owed: true, ink: 30 }, p);
  assert(run && run.room === 4 && run.boons.might === 2 && run.boons.burnblade === 1 && run.owed, "a saved run resumes");
  assert(run.loadout.blade === "maul" && !("junk" in run.boons), "unknown things are dropped");
  assert(JSON.stringify(normalizeRun(JSON.parse(JSON.stringify(run)), p)) === JSON.stringify(run), "a saved run reads back the same");
}

// ---- every name the game shows exists in en.json
{
  const en = JSON.parse(readFileSync("locales/en.json", "utf8")).relax.fray as Record<string, Record<string, { name?: string; desc?: string } | string>>;
  const named = (group: string, ids: readonly string[]) => {
    for (const id of ids) {
      const entry = en[group]?.[id];
      assert(entry && typeof entry === "object" && entry.name && entry.desc, `missing relax.fray.${group}.${id}`);
    }
  };
  named("skill", SKILL_IDS);
  named("path", PATHS);
  named("blade", BLADE_IDS);
  named("quill", QUILL_IDS);
  named("spell", SPELL_IDS);
  named("boon", BOON_IDS);
  for (const id of BOSSES) assert(typeof en.boss?.[id] === "string", `missing relax.fray.boss.${id}`);
}

console.log("fray meta selftest ok");
