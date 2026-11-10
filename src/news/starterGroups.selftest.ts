/**
 * Run: npx vite-node src/news/starterGroups.selftest.ts
 */
import { groupStarterByTopic } from "./starterGroups";
import type { FeedSource } from "./api";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const f = (topic: string, title: string, url: string): FeedSource => ({
  topic,
  title,
  url,
});

const pack = [
  f("science", "Nature", "https://a/nature"),
  f("world", "BBC", "https://a/bbc"),
  f("space", "NASA", "https://a/nasa"),
  f("world", "NPR", "https://a/npr"),
  f("space", "ESA", "https://a/esa"),
  f("odd", "Custom", "https://a/odd"),
];

const groups = groupStarterByTopic(pack);
assert(
  groups.map((g) => g.topic).join(",") === "world,science,space,odd",
  "topic order + leftovers",
);
assert(
  groups[0].feeds.map((x) => x.title).join(",") === "BBC,NPR",
  "keeps catalog order in topic",
);
assert(groupStarterByTopic([]).length === 0, "empty");

console.log("starterGroups.selftest: ok");
