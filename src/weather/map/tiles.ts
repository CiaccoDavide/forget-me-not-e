/**
 * Weather map (#157): in-memory tile store in front of the Rust fetcher
 * (which has the disk cache). A few requests at a time, newest first, so
 * the frame on screen wins over frames being preloaded.
 */
import { weatherMapTile } from "../api";

type Entry = { state: "queued" | "loading" | "ready" | "error"; bitmap?: ImageBitmap; at: number };

const MAX_TILES = 420;
const MAX_IN_FLIGHT = 6;
const RETRY_AFTER_MS = 60_000;

const store = new Map<string, Entry>();
const queue: { key: string; run: () => Promise<ArrayBuffer> }[] = [];
const listeners = new Set<() => void>();
let inFlight = 0;

export function tileKey(layer: string, time: number, z: number, x: number, y: number): string {
  return `${layer}/${time}/${z}/${x}/${y}`;
}

/** Called whenever a tile finishes loading, so the map can redraw. */
export function onTileLoaded(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function evict(): void {
  if (store.size <= MAX_TILES) return;
  const old = [...store.entries()]
    .filter(([, e]) => e.state === "ready" || e.state === "error")
    .sort((a, b) => a[1].at - b[1].at)
    .slice(0, store.size - MAX_TILES);
  for (const [key, entry] of old) {
    entry.bitmap?.close();
    store.delete(key);
  }
}

function pump(): void {
  while (inFlight < MAX_IN_FLIGHT && queue.length > 0) {
    const job = queue.pop()!;
    const entry = store.get(job.key);
    if (!entry || entry.state !== "queued") continue;
    entry.state = "loading";
    inFlight += 1;
    job
      .run()
      .then((bytes) => createImageBitmap(new Blob([bytes], { type: "image/png" })))
      .then((bitmap) => {
        entry.bitmap = bitmap;
        entry.state = "ready";
      })
      .catch(() => {
        entry.state = "error";
      })
      .finally(() => {
        entry.at = Date.now();
        inFlight -= 1;
        evict();
        for (const fn of listeners) fn();
        pump();
      });
  }
}

/** The tile if it is loaded; otherwise starts loading it and returns null. */
export function getTile(layer: string, time: number, z: number, x: number, y: number): ImageBitmap | null {
  const key = tileKey(layer, time, z, x, y);
  const entry = store.get(key);
  if (entry) {
    if (entry.state === "ready") {
      entry.at = Date.now();
      return entry.bitmap ?? null;
    }
    if (entry.state !== "error" || Date.now() - entry.at < RETRY_AFTER_MS) return null;
  }
  store.set(key, { state: "queued", at: Date.now() });
  queue.push({ key, run: () => weatherMapTile(layer, time, z, x, y) });
  // Forget stale requests that never started (the user scrubbed past them).
  if (queue.length > 160) {
    for (const dropped of queue.splice(0, queue.length - 160)) store.delete(dropped.key);
  }
  pump();
  return null;
}

/** Drop everything (the map was turned off). */
export function clearTiles(): void {
  for (const entry of store.values()) entry.bitmap?.close();
  store.clear();
  queue.length = 0;
}
