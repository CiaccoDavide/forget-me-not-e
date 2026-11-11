/** Parse free-text download status into a bar ratio (#158 / #168). */

export type ParsedDownloadProgress = {
  label: string;
  /** 0..1 when total known; null = indeterminate. */
  ratio: number | null;
  done?: number;
  total?: number;
};

const BYTES_PAIR =
  /(\d+(?:\.\d+)?)\s*(B|KB|MB|GB|KiB|MiB|GiB)\s*\/\s*(\d+(?:\.\d+)?)\s*(B|KB|MB|GB|KiB|MiB|GiB)/i;
/** Unitless byte pairs from Rust emitters, e.g. `Lexicon 123 / 456` (#168). */
const RAW_PAIR = /(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/;
const PCT = /(\d+(?:\.\d+)?)\s*%/;

function unitToBytes(n: number, unit: string): number {
  const u = unit.toLowerCase();
  if (u === "b") return n;
  if (u === "kb" || u === "kib") return n * 1024;
  if (u === "mb" || u === "mib") return n * 1024 * 1024;
  if (u === "gb" || u === "gib") return n * 1024 * 1024 * 1024;
  return n;
}

function ratioFromPair(done: number, total: number): number | null {
  if (!(total > 0) || !Number.isFinite(done) || !Number.isFinite(total)) return null;
  return Math.min(1, Math.max(0, done / total));
}

export function parseDownloadProgress(
  message: string | null | undefined,
): ParsedDownloadProgress | null {
  const label = (message ?? "").trim();
  if (!label) return null;
  const pair = BYTES_PAIR.exec(label);
  if (pair) {
    const done = unitToBytes(Number(pair[1]), pair[2]!);
    const total = unitToBytes(Number(pair[3]), pair[4]!);
    const ratio = ratioFromPair(done, total);
    if (ratio != null) {
      return { label, ratio, done, total };
    }
  }
  const raw = RAW_PAIR.exec(label);
  if (raw) {
    const done = Number(raw[1]);
    const total = Number(raw[2]);
    const ratio = ratioFromPair(done, total);
    if (ratio != null) {
      return { label, ratio, done, total };
    }
  }
  const pct = PCT.exec(label);
  if (pct) {
    const p = Number(pct[1]);
    if (Number.isFinite(p)) {
      return { label, ratio: Math.min(1, Math.max(0, p / 100)) };
    }
  }
  return { label, ratio: null };
}
