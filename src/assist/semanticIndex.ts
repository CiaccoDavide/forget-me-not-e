/** Opt-in semantic vault index (#110, ADR-0014). Rust: `src-tauri/src/embeddings.rs`. */
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { SimilarNote } from "../meta/relatedNotes";
import type { SemanticHit } from "./vaultContext";

export type SemanticIndexStatus = {
  enabled: boolean;
  modelReady: boolean;
  sidecarReady: boolean;
  building: boolean;
  notes: number;
  chunks: number;
  modelLabel: string;
  sizeBytes: number;
  ramGb: number | null;
};

export type SemanticIndexProgress =
  | { phase: "download"; done: number; total: number | null }
  | { phase: "index"; done: number; total: number }
  | { phase: "idle" };

export function semanticIndexStatus(): Promise<SemanticIndexStatus> {
  return invoke<SemanticIndexStatus>("semantic_index_status");
}

/** Download the embedding model. Only call on an explicit user action. */
export async function semanticIndexDownload(): Promise<SemanticIndexStatus> {
  // Phones on mobile data ask before the download (#186).
  const status = await semanticIndexStatus().catch(() => null);
  if (!status?.modelReady) {
    const [{ guardModelDownload }, { t }] = await Promise.all([
      import("../app/downloadGuard"),
      import("../i18n"),
    ]);
    await guardModelDownload(
      t("downloads.semanticModel", { name: status?.modelLabel ?? "" }),
      status?.sizeBytes,
    );
  }
  return invoke<SemanticIndexStatus>("semantic_index_download");
}

/** Embed new/changed notes, drop deleted ones. No-op when off or not ready. */
export function semanticIndexSync(): Promise<SemanticIndexStatus> {
  return invoke<SemanticIndexStatus>("semantic_index_sync");
}

export function semanticIndexCancel(): Promise<void> {
  return invoke("semantic_index_cancel");
}

/** Empty when the feature is off or nothing is indexed yet. */
export function semanticIndexQuery(
  query: string,
  opts?: { limit?: number; excludePath?: string | null },
): Promise<SemanticHit[]> {
  return invoke<SemanticHit[]>("semantic_index_query", {
    query,
    limit: opts?.limit ?? null,
    excludePath: opts?.excludePath ?? null,
  });
}

/** Notes with similar content, for Related notes (#183). [] when off. */
export function semanticIndexSimilarNotes(
  path: string,
  limit?: number,
): Promise<SimilarNote[]> {
  return invoke<SimilarNote[]>("semantic_index_similar_notes", {
    path,
    limit: limit ?? null,
  });
}

/** Delete this vault's index files (feature turned off). */
export function semanticIndexClear(): Promise<void> {
  return invoke("semantic_index_clear");
}

export function semanticIndexDeleteModel(): Promise<void> {
  return invoke("semantic_index_delete_model");
}

export function onSemanticIndexProgress(
  cb: (p: SemanticIndexProgress) => void,
): Promise<UnlistenFn> {
  return listen<SemanticIndexProgress>("semantic-index-progress", (e) => cb(e.payload));
}

/** Machines at or below this much RAM get a warning when enabling. */
export const LOW_RAM_GB = 8;
