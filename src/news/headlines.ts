import { scoreNewsItem, type Profile } from "../profile/profile";
import type { NewsItem } from "./api";

/** Top unread headlines for the Morning brief (#77): muted hidden, profile score, then newest. */
export function topHeadlines(
  items: NewsItem[],
  profile: Profile,
  topicOf: Map<string, string>,
  n: number,
): NewsItem[] {
  return items
    .filter((it) => !it.read)
    .map((it) => ({ it, score: scoreNewsItem(profile, { ...it, topic: topicOf.get(it.feedUrl) ?? "" }) }))
    .filter(({ score }) => score !== -Infinity)
    .sort((a, b) => b.score - a.score || (b.it.published ?? 0) - (a.it.published ?? 0))
    .slice(0, n)
    .map(({ it }) => it);
}

/** Prompt for "Summarize headlines": titles and sources only, no links. */
export function headlinesPrompt(items: NewsItem[]): string {
  const lines = items.map((it) => `- ${it.title} (${it.feedTitle})${it.summary ? ` — ${it.summary.slice(0, 200)}` : ""}`);
  return `Summarize these news headlines for my morning in 3–5 short bullet points. Group related stories. Don't invent details.\n\n${lines.join("\n")}`;
}
