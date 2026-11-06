/** Allowlisted Assist vault actions + fence parse/execute (always confirm). */

import { invoke } from "@tauri-apps/api/core";

export const ASSIST_ACTION_NAMES = [
  "create_note",
  "open_daily",
  "append_to_note",
  "add_checklist_item",
] as const;

export type AssistActionName = (typeof ASSIST_ACTION_NAMES)[number];

export type AssistActionCall = {
  name: AssistActionName;
  arguments: Record<string, unknown>;
};

export type AssistActionProposal = {
  actions: AssistActionCall[];
  confidence?: number | null;
  reasoning?: string | null;
};

export type AssistActionHandlers = {
  createNote: (title?: string, template?: string) => Promise<void> | void;
  openDaily: () => Promise<void> | void;
  appendToNote: (path: string, markdown: string) => Promise<void> | void;
  addChecklistItem: (
    path: string,
    label: string,
    dueIso?: string | null,
  ) => Promise<void> | void;
};

const MAX_ACTIONS = 3;

const FENCE_RE =
  /```(?:assist-actions|json)?\s*\n([\s\S]*?)```\s*$/i;

export const ASSIST_ACTIONS_SYSTEM_ADDENDUM = `When the user asks you to change the vault (create a note, open today's daily, append text, or add a checklist item), answer briefly in plain language first, then append a single fenced block tagged assist-actions with JSON only:
\`\`\`assist-actions
{"actions":[{"name":"create_note","arguments":{"title":"…"}}],"confidence":0.8,"reasoning":"…"}
\`\`\`
Allowed action names (max ${MAX_ACTIONS}): create_note (title?, template?), open_daily (no args), append_to_note (path, markdown), add_checklist_item (path, label, dueIso?).
Use vault-relative .md paths. Do not invent other tools. If no vault mutation is needed, omit the fence entirely.`;

export function isAssistActionName(name: string): name is AssistActionName {
  return (ASSIST_ACTION_NAMES as readonly string[]).includes(name);
}

function asString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const s = value.trim();
  return s || undefined;
}

export function parseAssistActionsFence(text: string): {
  displayText: string;
  proposal: AssistActionProposal | null;
} {
  const match = text.match(FENCE_RE);
  if (!match) {
    return { displayText: text.trimEnd(), proposal: null };
  }
  const before = text.slice(0, match.index ?? 0).trimEnd();
  let parsed: unknown;
  try {
    parsed = JSON.parse(match[1].trim());
  } catch {
    return { displayText: text.trimEnd(), proposal: null };
  }
  if (!parsed || typeof parsed !== "object") {
    return { displayText: before, proposal: null };
  }
  const obj = parsed as Record<string, unknown>;
  const rawActions = Array.isArray(obj.actions)
    ? obj.actions
    : Array.isArray(obj.function_calls)
      ? obj.function_calls
      : null;
  if (!rawActions) {
    return { displayText: before, proposal: null };
  }
  const actions: AssistActionCall[] = [];
  for (const item of rawActions) {
    if (actions.length >= MAX_ACTIONS) break;
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const name = asString(rec.name);
    if (!name || !isAssistActionName(name)) continue;
    const args =
      rec.arguments && typeof rec.arguments === "object" && !Array.isArray(rec.arguments)
        ? (rec.arguments as Record<string, unknown>)
        : {};
    actions.push({ name, arguments: args });
  }
  if (actions.length === 0) {
    return { displayText: before, proposal: null };
  }
  const confidence =
    typeof obj.confidence === "number" && Number.isFinite(obj.confidence)
      ? obj.confidence
      : null;
  const reasoning = asString(obj.reasoning) ?? null;
  return {
    displayText: before || "(actions proposed)",
    proposal: { actions, confidence, reasoning },
  };
}

export async function executeAssistActions(
  calls: AssistActionCall[],
  handlers: AssistActionHandlers,
): Promise<string[]> {
  const done: string[] = [];
  for (const call of calls.slice(0, MAX_ACTIONS)) {
    switch (call.name) {
      case "create_note": {
        const title = asString(call.arguments.title);
        const template = asString(call.arguments.template);
        await handlers.createNote(title, template);
        done.push("create_note");
        break;
      }
      case "open_daily": {
        await handlers.openDaily();
        done.push("open_daily");
        break;
      }
      case "append_to_note": {
        const path = asString(call.arguments.path);
        const markdown = asString(call.arguments.markdown);
        if (!path || !markdown) {
          throw new Error("append_to_note requires path and markdown");
        }
        await handlers.appendToNote(path, markdown);
        done.push("append_to_note");
        break;
      }
      case "add_checklist_item": {
        const path = asString(call.arguments.path);
        const label = asString(call.arguments.label);
        if (!path || !label) {
          throw new Error("add_checklist_item requires path and label");
        }
        const dueIso = asString(call.arguments.dueIso) ?? null;
        await handlers.addChecklistItem(path, label, dueIso);
        done.push("add_checklist_item");
        break;
      }
      default:
        throw new Error(`Unknown assist action: ${(call as AssistActionCall).name}`);
    }
  }
  return done;
}

export async function appendAssistActionLog(entry: {
  tool: string;
  ok: boolean;
  argsSummary?: string;
  error?: string;
}): Promise<void> {
  try {
    await invoke("append_assist_action_log", {
      tool: entry.tool,
      ok: entry.ok,
      argsSummary: entry.argsSummary ?? null,
      error: entry.error ?? null,
    });
  } catch {
    /* best-effort */
  }
}
