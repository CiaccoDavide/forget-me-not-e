import { invoke } from "@tauri-apps/api/core";
import { emptyRelaxState, normalizeRelaxState, type RelaxState } from "./stats";

/** Missing, unreadable or corrupt state reads as a clean one (#129). */
export async function readRelaxState(): Promise<RelaxState> {
  try {
    return normalizeRelaxState(await invoke<unknown>("read_relax_state"));
  } catch {
    return emptyRelaxState();
  }
}

export async function writeRelaxState(state: RelaxState): Promise<void> {
  await invoke("write_relax_state", { state });
}
