/**
 * Getting-started checklist progress (#121).
 */
import { createWikiResolver, parseWikiLinks } from "../../meta/wiki";

export type OnboardingStepId =
  | "write"
  | "link"
  | "due"
  | "commands"
  | "backup";

export type OnboardingProgress = {
  write: boolean;
  link: boolean;
  due: boolean;
  commands: boolean;
  backup: boolean;
};

export const ONBOARDING_STEPS: OnboardingStepId[] = [
  "write",
  "link",
  "due",
  "commands",
  "backup",
];

export function progressFromSignals(opts: {
  noteCount: number;
  hasResolvingWiki: boolean;
  hasDueTask: boolean;
  usedCommands: boolean;
  hasBackupOrSync: boolean;
}): OnboardingProgress {
  return {
    write: opts.noteCount > 0,
    link: opts.hasResolvingWiki,
    due: opts.hasDueTask,
    commands: opts.usedCommands,
    backup: opts.hasBackupOrSync,
  };
}

export function allStepsDone(p: OnboardingProgress): boolean {
  return ONBOARDING_STEPS.every((id) => p[id]);
}

/** True when any note contains a wiki link that resolves to a different note. */
export function hasResolvingWikiLink(
  docs: readonly { path: string; lines: string[] }[],
  notes: readonly { path: string; name: string }[],
): boolean {
  const resolve = createWikiResolver(notes);
  for (const doc of docs) {
    const body = doc.lines.join("\n");
    const docPath = doc.path.replace(/\\/g, "/").toLowerCase();
    for (const target of parseWikiLinks(body)) {
      const hit = resolve(target);
      if (!hit) continue;
      if (hit.replace(/\\/g, "/").toLowerCase() !== docPath) return true;
    }
  }
  return false;
}
