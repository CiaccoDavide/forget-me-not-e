/**
 * Starter markdown for a new vault (#121). English body; UI chrome is i18n.
 */
import { dailyNotePath } from "../../calendar/dailyNote";
import { dayKey } from "../../calendar/dates";
import { localVault } from "../../vault/api";

export const STARTER_WELCOME = "Welcome.md";
export const STARTER_INBOX = "Inbox.md";

export function welcomeBody(today: string): string {
  return `# Welcome to Forget me not(e)

Your **vault** is a folder of plain markdown on this device. Nothing is uploaded unless you turn on Sync or remote media.

## Try these

- Open today's Daily note: [[Daily/${today}]]
- A task with a due date: - [ ] Try a due task @due(${today})
- Link notes with \`[[Welcome]]\` wiki links
- Insert a flashcard fence (\`tmn-card\`) or a live query (\`tmn-query\`)

\`\`\`tmn-query
path:Daily
limit:5
\`\`\`

\`\`\`tmn-card
What is a vault?
---
A folder of markdown notes you own, on disk.
\`\`\`

## Next

1. Press ⌘P (or Ctrl+P) for Quick open, or ⌘⇧K for the Command overlay
2. Settings → Sync / Backups when you want another device or a zip

Delete this note whenever you like.
`;
}

export function inboxBody(): string {
  return `# Inbox

Capture first, file later. Quick capture and the Command overlay can land here.

- [ ] File this inbox when you're ready
`;
}

export function dailyStarterBody(today: string): string {
  return `# ${today}

## Today

- [ ] Write one line here
`;
}

/** Write Welcome, Inbox, and today's Daily if missing. Returns paths created. */
export async function seedStarterNotes(
  today = dayKey(new Date()),
): Promise<string[]> {
  const created: string[] = [];
  const plans: Array<{ path: string; body: string }> = [
    { path: STARTER_WELCOME, body: welcomeBody(today) },
    { path: STARTER_INBOX, body: inboxBody() },
    { path: dailyNotePath(today), body: dailyStarterBody(today) },
  ];
  for (const plan of plans) {
    try {
      await localVault.createNote(plan.path, null, plan.body);
      created.push(plan.path);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!/already exists/i.test(msg)) throw err;
    }
  }
  return created;
}
