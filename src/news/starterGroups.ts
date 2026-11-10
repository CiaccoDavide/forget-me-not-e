import type { FeedSource } from "./api";

/** Display order for starter feed topics (#97). */
export const STARTER_TOPIC_ORDER = [
  "world",
  "italy",
  "tech",
  "ai",
  "science",
  "space",
] as const;

export type StarterTopicGroup = {
  topic: string;
  feeds: FeedSource[];
};

/** Group starter sources by topic, preserving catalog order within each topic. */
export function groupStarterByTopic(
  feeds: readonly FeedSource[],
): StarterTopicGroup[] {
  const byTopic = new Map<string, FeedSource[]>();
  for (const f of feeds) {
    const topic = f.topic.trim() || "other";
    const list = byTopic.get(topic);
    if (list) list.push(f);
    else byTopic.set(topic, [f]);
  }
  const out: StarterTopicGroup[] = [];
  const seen = new Set<string>();
  for (const topic of STARTER_TOPIC_ORDER) {
    const list = byTopic.get(topic);
    if (!list?.length) continue;
    out.push({ topic, feeds: list });
    seen.add(topic);
  }
  for (const [topic, list] of byTopic) {
    if (seen.has(topic) || !list.length) continue;
    out.push({ topic, feeds: list });
  }
  return out;
}
