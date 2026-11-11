import { invoke } from "@tauri-apps/api/core";
import type { CaptureQueued } from "./queue";

export function captureEnqueue(raw: string): Promise<CaptureQueued> {
  return invoke<CaptureQueued>("capture_enqueue", { raw });
}

export function captureListPending(): Promise<CaptureQueued[]> {
  return invoke<CaptureQueued[]>("capture_list_pending");
}

export function captureTakePending(): Promise<CaptureQueued[]> {
  return invoke<CaptureQueued[]>("capture_take_pending");
}

export function captureIngestClipLinks(links: string[]): Promise<void> {
  return invoke("capture_ingest_clip_links", { links });
}
