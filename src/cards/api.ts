import { invoke } from "@tauri-apps/api/core";
import {
  emptySrsState,
  normalizeSrsFile,
  type SrsStateFile,
} from "./srs";
import { normalizeReviewLog, type ReviewLogEntry } from "./reviewStats";

export async function readSrs(): Promise<SrsStateFile> {
  try {
    const raw = await invoke<unknown>("read_srs");
    return normalizeSrsFile(raw);
  } catch {
    return emptySrsState();
  }
}

export async function writeSrs(file: SrsStateFile): Promise<void> {
  await invoke("write_srs", { file });
}

/** Review log (#111): append-only `.forgetmenote/reviews.jsonl`. */
export async function readReviewLog(): Promise<ReviewLogEntry[]> {
  try {
    return normalizeReviewLog(await invoke<unknown>("read_review_log"));
  } catch {
    return [];
  }
}

export async function appendReviewLog(entry: ReviewLogEntry): Promise<void> {
  await invoke("append_review_log", { entry });
}
