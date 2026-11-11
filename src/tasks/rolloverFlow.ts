/**
 * Orchestrate Daily note rollover reads/writes (#114).
 */
import { dayKey } from "../calendar/dates";
import { getAppConfig, setRolloverPrefs } from "../app/config";
import { localVault, writeNoteWithSnapshot } from "../vault/api";
import {
  applyRollover,
  collectRolloverCandidates,
  previousDailyPaths,
  type RolloverCandidate,
  type RolloverSourceDoc,
  type RolloverStyle,
} from "./rollover";

export type RolloverScan = {
  todayKey: string;
  todayPath: string;
  todayMarkdown: string;
  sources: RolloverSourceDoc[];
  candidates: RolloverCandidate[];
  style: RolloverStyle;
  mode: "off" | "ask" | "always";
  lookbackDays: number;
  alreadyDoneToday: boolean;
};

export async function scanRollover(opts?: {
  todayKey?: string;
  noteExists?: (path: string) => boolean;
}): Promise<RolloverScan> {
  const cfg = await getAppConfig();
  const today = opts?.todayKey ?? dayKey(new Date());
  const todayPath = `Daily/${today}.md`;
  const lookbackDays = cfg.rolloverLookbackDays;
  const paths = previousDailyPaths(today, lookbackDays);
  const sources: RolloverSourceDoc[] = [];
  for (const path of paths) {
    if (opts?.noteExists && !opts.noteExists(path)) continue;
    try {
      const markdown = await localVault.readNote(path);
      const day = path.slice("Daily/".length, -".md".length);
      sources.push({ dayKey: day, path, markdown });
    } catch {
      // Missing daily notes are fine.
    }
  }
  let todayMarkdown = "";
  try {
    todayMarkdown = await localVault.readNote(todayPath);
  } catch {
    /* today's Daily note may not exist yet */
  }
  const candidates = collectRolloverCandidates(sources, { todayKey: today });
  return {
    todayKey: today,
    todayPath,
    todayMarkdown,
    sources,
    candidates,
    style: cfg.rolloverStyle,
    mode: cfg.rolloverMode,
    lookbackDays,
    alreadyDoneToday: cfg.rolloverDoneDay === today,
  };
}

export async function commitRollover(
  scan: RolloverScan,
  selected: RolloverCandidate[],
  opts?: {
    activePath?: string | null;
    setActiveContent?: (markdown: string) => void;
  },
): Promise<number> {
  if (!selected.length) {
    await markRolloverDone(scan.todayKey, scan);
    return 0;
  }
  const result = applyRollover(scan.todayMarkdown, scan.sources, selected, {
    todayKey: scan.todayKey,
    style: scan.style,
  });
  for (const upd of result.sourceUpdates) {
    await writeNoteWithSnapshot(upd.path, upd.markdown);
  }
  if (
    opts?.activePath === scan.todayPath &&
    opts.setActiveContent &&
    result.todayMarkdown !== scan.todayMarkdown
  ) {
    opts.setActiveContent(result.todayMarkdown);
  } else if (result.todayMarkdown !== scan.todayMarkdown) {
    // Ensure today's note exists before write.
    try {
      await localVault.readNote(scan.todayPath);
    } catch {
      try {
        await localVault.createNote(scan.todayPath);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!/already exists/i.test(msg)) throw err;
      }
    }
    await writeNoteWithSnapshot(scan.todayPath, result.todayMarkdown);
  }
  await markRolloverDone(scan.todayKey, scan);
  return result.carriedCount;
}

async function markRolloverDone(todayKey: string, scan: RolloverScan) {
  await setRolloverPrefs({
    mode: scan.mode,
    lookbackDays: scan.lookbackDays,
    style: scan.style,
    doneDay: todayKey,
  });
}
