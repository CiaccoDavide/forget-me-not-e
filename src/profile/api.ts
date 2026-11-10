import { invoke } from "@tauri-apps/api/core";
import { recordSignal, type Signals } from "./profile";

/** Profile storage (#78): `.forgetmenote/profile.md` + opt-in learning counters. */
export type Learning = { enabled: boolean; counts: Signals };

export const profileRead = () => invoke<string>("profile_read");
export const profileWrite = (text: string) => invoke<void>("profile_write", { text });
export const learningRead = () => invoke<Learning>("profile_learning_read");
export const learningWrite = (learning: Learning) => invoke<void>("profile_learning_write", { learning });

/** Count keywords from something the user read or saved — only if learning is on. */
export async function recordProfileSignal(text: string): Promise<void> {
  try {
    const l = await learningRead();
    if (!l.enabled) return;
    await learningWrite({ ...l, counts: recordSignal(l.counts, text) });
  } catch {
    /* learning is best effort */
  }
}
