/**
 * Run: npx vite-node src/news/headlines.selftest.ts
 * Morning brief headlines (#77): unread, not muted, profile-ranked, then newest.
 */
import { headlinesPrompt, newsDigestPrompt, topHeadlines } from "./headlines";
import type { NewsItem } from "./api";
import { parseProfile } from "../profile/profile";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const item = (id: string, title: string, published: number, read = false, feedUrl = "f1") => ({
  id,
  feedUrl,
  feedTitle: "Feed",
  title,
  link: `https://ex/${id}`,
  summary: "",
  published,
  read,
});
const profile = parseProfile("## Interests\n- Rust\n\n## Mute\n- football\n");
const items = [
  item("a", "Weather update", 300),
  item("b", "Rust 2.0 released", 100),
  item("c", "Football derby", 400),
  item("d", "Already read Rust news", 500, true),
  item("e", "Markets open", 200),
];
const top = topHeadlines(items, profile, new Map(), 3);
assert(top.map((x) => x.id).join(",") === "b,a,e", `got ${top.map((x) => x.id)}`);
assert(topHeadlines(items, parseProfile(""), new Map(), 2).map((x) => x.id).join(",") === "c,a", "no profile: newest unread");
const prompt = headlinesPrompt(top);
assert(prompt.includes("Rust 2.0 released") && prompt.includes("Feed"), prompt);
assert(!prompt.includes("https://"), "no links sent to the model");
console.log("headlines.selftest: ok");

{
  const mk = (n: number): NewsItem => ({
    id: `d${n}`, feedUrl: "u", feedTitle: "F", title: `T${n}`, summary: "", published: n, read: false,
  });
  const digest = newsDigestPrompt([mk(1), mk(3), mk(2)], 2);
  if (!digest.includes("T3") || !digest.includes("T2") || digest.includes("T1")) {
    throw new Error("newsDigestPrompt must keep the newest N items");
  }
  console.log("headlines.selftest (digest): ok");
}
