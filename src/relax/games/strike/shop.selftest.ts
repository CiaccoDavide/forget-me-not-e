/**
 * Run: npx --yes vite-node src/relax/games/strike/shop.selftest.ts
 * Inkstrike (#180): purchases persist, gold does not; loadout slots; checkpoints.
 */
import { ITEM_IDS, RELIC_IDS, BASE_SLOTS, MAX_SLOTS, SKILL_IDS, derive, nextSlotRoom, slotsFor } from "./content";
import { MEND, PRICES, buy, mendPrice, newProfile, normalizeProfile, reachCheckpoint, rollOffers, startRooms, statPrice, toggleEquip } from "./shop";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

let p = newProfile();
assert(p.owned.skills.join() === "volley" && p.loadout.skills.join() === "volley" && p.checkpoint === 1, "a new ball knows one skill");
assert(SKILL_IDS.length >= 10 && ITEM_IDS.length >= 10 && RELIC_IDS.length >= 10, "10+ skills, items and relics");

// Offers: something new, a stat, a mend — and always the same for a seed.
const offers = rollOffers({ rng: 5 }, p, 3);
assert(offers.length === 3 && offers[2]!.kind === "mend" && offers[1]!.kind === "stat", "three offers");
assert(["skill", "item", "relic"].includes(offers[0]!.kind), "the first offer is something not owned yet");
assert(JSON.stringify(rollOffers({ rng: 5 }, p, 3)) === JSON.stringify(offers), "offers are deterministic");
for (let seed = 1; seed < 300; seed += 1) {
  const o = rollOffers({ rng: seed }, p, 2)[0]!;
  if (o.kind === "skill") assert(!p.owned.skills.includes(o.id), "never offers what you own");
}

// Buying: gold goes, the thing stays and is worn if there is room.
const purse = { gold: 100, hp: 6 };
assert(!buy(p, { gold: 5, hp: 6 }, { kind: "skill", id: "arc", price: PRICES.skill }), "no gold, no deal");
assert(buy(p, purse, { kind: "skill", id: "arc", price: PRICES.skill }), "bought a skill");
assert(purse.gold === 100 - PRICES.skill && p.owned.skills.includes("arc") && p.loadout.skills.includes("arc"), "owned and equipped");
assert(!buy(p, purse, { kind: "skill", id: "arc", price: 1 }), "cannot buy it twice");

purse.gold = 500;
const power = derive(p.loadout).power;
assert(statPrice(0) < statPrice(1) && statPrice(1) < statPrice(9), "stat upgrades get dearer");
assert(buy(p, purse, { kind: "stat", stat: "power", price: statPrice(0) }) && derive(p.loadout).power === power + 1, "power upgrade");
const hpBefore = purse.hp;
assert(buy(p, purse, { kind: "stat", stat: "hp", price: statPrice(0) }) && purse.hp === hpBefore + 2, "more maximum health is health gained");
assert(buy(p, purse, { kind: "mend", price: mendPrice(3) }) && purse.hp === Math.min(derive(p.loadout).maxHp, hpBefore + 2 + MEND), "mend");
purse.hp = derive(p.loadout).maxHp;
assert(!buy(p, purse, { kind: "mend", price: 1 }), "no mend at full health");
assert(buy(p, purse, { kind: "relic", id: "glass", price: PRICES.relic }) && purse.hp === derive(p.loadout).maxHp, "glass ball trims health to the new maximum");

// Slots.
p = newProfile();
p.owned.skills = [...SKILL_IDS];
p.loadout.skills = [];
for (const id of SKILL_IDS.slice(0, BASE_SLOTS.skills)) assert(toggleEquip(p, "skills", id), "equip");
assert(!toggleEquip(p, "skills", SKILL_IDS[BASE_SLOTS.skills]!), "slots are limited");
assert(toggleEquip(p, "skills", SKILL_IDS[0]!) && p.loadout.skills.length === BASE_SLOTS.skills - 1, "toggling again unequips");
assert(!toggleEquip(p, "items", "powder"), "cannot equip what is not owned");
// A fourth skill bought with full slots is owned but stays on the shelf.
p.loadout.skills = SKILL_IDS.slice(0, 3);
p.owned.skills = SKILL_IDS.slice(0, 3);
buy(p, { gold: 999, hp: 5 }, { kind: "skill", id: SKILL_IDS[3]!, price: 10 });
assert(p.owned.skills.length === 4 && p.loadout.skills.length === 3, "full slots: bought, not worn");

// The profile survives a save; gold is not part of it.
const saved = JSON.parse(JSON.stringify(p)) as unknown;
assert(JSON.stringify(normalizeProfile(saved)) === JSON.stringify(p), "profile round-trips");
assert(!("gold" in (saved as object)), "gold is never saved with the profile");
const broken = normalizeProfile({ owned: { skills: ["nope", "arc"] }, loadout: { skills: ["arc", "arc", "burst"], levels: { power: -3, hp: "x" } }, checkpoint: 8 });
assert(broken.owned.skills.join() === "volley,arc" && broken.loadout.skills.join() === "arc", "bad data is cleaned");
assert(broken.loadout.levels.power === 0 && broken.checkpoint === 6, "levels and checkpoint are sane");
assert(JSON.stringify(normalizeProfile(null)) === JSON.stringify(newProfile()), "nothing saved → a new ball");

// Checkpoints after bosses.
p = newProfile();
reachCheckpoint(p, 4);
assert(p.checkpoint === 1 && p.bestRoom === 4 && startRooms(p).join() === "1", "no checkpoint before the boss");
reachCheckpoint(p, 5);
reachCheckpoint(p, 10);
reachCheckpoint(p, 7);
assert(startRooms(p).join() === "1,6,11" && JSON.stringify([p.checkpoint, p.bestRoom]) === "[11,10]", "each boss opens the next start");

// Slots grow with depth: each boss beaten opens one more, in turn, up to the caps.
assert(JSON.stringify(slotsFor(0)) === JSON.stringify(BASE_SLOTS) && JSON.stringify(slotsFor(4)) === JSON.stringify(BASE_SLOTS), "no boss, base slots");
assert(JSON.stringify(slotsFor(5)) === '{"skills":4,"items":2,"relics":3}', "the first boss opens a skill slot");
assert(JSON.stringify(slotsFor(10)) === '{"skills":4,"items":2,"relics":4}', "the second a relic slot");
assert(JSON.stringify(slotsFor(19)) === '{"skills":4,"items":3,"relics":4}', "the third an item slot");
assert(JSON.stringify(slotsFor(45)) === JSON.stringify(MAX_SLOTS) && JSON.stringify(slotsFor(500)) === JSON.stringify(MAX_SLOTS), "slots stop at the caps");
assert(nextSlotRoom(0) === 5 && nextSlotRoom(7) === 10 && nextSlotRoom(44) === 45 && nextSlotRoom(45) === null, "the next slot is at the next boss");
p = newProfile();
p.owned.skills = [...SKILL_IDS];
p.loadout.skills = SKILL_IDS.slice(0, 3);
assert(reachCheckpoint(p, 4) === null && !toggleEquip(p, "skills", SKILL_IDS[3]!), "no new slot before the boss");
assert(reachCheckpoint(p, 5) === "skills" && toggleEquip(p, "skills", SKILL_IDS[3]!) && p.loadout.skills.length === 4, "beating the boss opens a skill slot");
assert(reachCheckpoint(p, 5) === null && !toggleEquip(p, "skills", SKILL_IDS[4]!), "beating it again opens nothing");
assert(reachCheckpoint(p, 10) === "relics", "the next boss opens a relic slot");
const trimmed = normalizeProfile({ ...JSON.parse(JSON.stringify(p)), bestRoom: 0 });
assert(trimmed.loadout.skills.length === 3, "a saved loadout is trimmed to the slots open");

console.log("strike shop selftest ok");
