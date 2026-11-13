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

/** Most items fed to the News digest; keeps the prompt inside a small local model's context. */
export const NEWS_DIGEST_MAX_ITEMS = 40;

export const NEWS_DIGEST_SYSTEM =
  "You summarize news. Preserve the language of the headlines. Reply with markdown only: a short bullet list grouped by theme, merging stories that cover the same event. Never invent details that are not in the input.";

/** Prompt for the News view digest: newest items across feeds, titles + short blurbs, no links. */
export function newsDigestPrompt(items: NewsItem[], max = NEWS_DIGEST_MAX_ITEMS): string {
  const lines = [...items]
    .sort((a, b) => (b.published ?? 0) - (a.published ?? 0))
    .slice(0, max)
    .map(
      (it) =>
        `- ${it.title} (${it.feedTitle})${it.summary ? ` — ${it.summary.slice(0, 160)}` : ""}`,
    );
  return `Give me one summary of the latest news below, as a digest of the main stories (at most 8 bullets).\n\n${lines.join("\n")}`;
}
