/**
 * Stable colour accents for News topic chips (#160).
 * Known topics get fixed hues; others hash to a hue so chips stay consistent.
 */

const KNOWN: Record<string, number> = {
  world: 210,
  italy: 145,
  tech: 265,
  ai: 300,
  science: 175,
  space: 230,
};

export function topicHue(topic: string): number {
  const key = topic.trim().toLowerCase();
  if (!key) return 0;
  if (KNOWN[key] != null) return KNOWN[key]!;
  let h = 0;
  for (let i = 0; i < key.length; i++) {
    h = (h * 31 + key.charCodeAt(i)) >>> 0;
  }
  return h % 360;
}

/** Inline style for a topic chip (runtime hue — not a static rem spacing value). */
export function topicChipStyle(topic: string): { background: string; borderColor: string; color: string } {
  const hue = topicHue(topic);
  return {
    background: `hsl(${hue} 40% 45% / 0.18)`,
    borderColor: `hsl(${hue} 45% 50% / 0.45)`,
    color: `hsl(${hue} 55% 72%)`,
  };
}
