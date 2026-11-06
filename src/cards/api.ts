import { invoke } from "@tauri-apps/api/core";
import {
  emptySrsState,
  normalizeSrsFile,
  type SrsStateFile,
} from "./srs";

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
