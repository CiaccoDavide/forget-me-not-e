/**
 * Assist phone tier on Android (#148, ADR-0013). Phones process prompts at
 * 21–62 tok/s, so the vault context and profile shrink; when the app goes
 * to the background mid-reply, the reply stops and Retry resends the turn.
 */

export type AssistBudgets = { vaultChars: number; profileChars: number };

const DESKTOP: AssistBudgets = { vaultChars: 3000, profileChars: 2000 };
const PHONE: AssistBudgets = { vaultChars: 800, profileChars: 600 };

/** Prompt budgets for a platform (`currentPlatform()`). */
export function assistBudgets(platform: string): AssistBudgets {
  return platform === "android" ? PHONE : DESKTOP;
}

type RetryMsg = {
  role: "user" | "assistant";
  content: string;
  error?: boolean;
  stopped?: boolean;
};

/**
 * History to resend for Retry: error replies and a trailing stopped
 * (partial) reply are dropped. Null when the chat doesn't end on an
 * unanswered user turn.
 */
export function retryHistory(
  messages: RetryMsg[],
): { role: "user" | "assistant"; content: string }[] | null {
  const kept = messages.filter((m) => !m.error);
  const last = kept[kept.length - 1];
  if (last?.role === "assistant" && last.stopped) kept.pop();
  if (kept[kept.length - 1]?.role !== "user") return null;
  return kept.map((m) => ({ role: m.role, content: m.content }));
}
