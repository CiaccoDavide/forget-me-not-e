export type DiffLine =
  | { type: "equal"; text: string }
  | { type: "add"; text: string }
  | { type: "del"; text: string };

const DEFAULT_MAX = 800;

function splitLines(text: string): string[] {
  if (!text) return [];
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
}

/**
 * Line-level LCS diff. Soft-caps each side at `maxLines` for display;
 * `truncated` is true when either input was cut.
 */
export function lineDiff(
  original: string,
  proposed: string,
  opts?: { maxLines?: number },
): { lines: DiffLine[]; truncated: boolean } {
  const max = opts?.maxLines ?? DEFAULT_MAX;
  let a = splitLines(original);
  let b = splitLines(proposed);
  const truncated = a.length > max || b.length > max;
  if (a.length > max) a = a.slice(0, max);
  if (b.length > max) b = b.slice(0, max);

  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () =>
    Array.from({ length: m + 1 }, () => 0),
  );
  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1] + 1
          : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }

  const rev: DiffLine[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
      rev.push({ type: "equal", text: a[i - 1] });
      i -= 1;
      j -= 1;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      rev.push({ type: "add", text: b[j - 1] });
      j -= 1;
    } else {
      rev.push({ type: "del", text: a[i - 1] });
      i -= 1;
    }
  }
  rev.reverse();
  return { lines: rev, truncated };
}
