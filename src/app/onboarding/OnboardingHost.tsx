import { useCallback, useEffect, useMemo, useState } from "react";
import { getAppConfig } from "../config";
import { githubGetStatus } from "../../sync/api";
import { patchSettings, readSettings } from "../../vault/api";
import {
  hasResolvingWikiLink,
  progressFromSignals,
  type OnboardingProgress,
  type OnboardingStepId,
} from "./checklist";
import { GettingStartedCard } from "./GettingStartedCard";

type NoteLike = { path: string; name: string };
type DocLike = { path: string; lines: string[] };
type TaskLike = { due: Date | null; dueIso?: string | null };

type Props = {
  notes: NoteLike[];
  tasks: TaskLike[];
  corpusDocs: DocLike[];
  onStep: (id: OnboardingStepId) => void;
};

export function OnboardingHost({ notes, tasks, corpusDocs, onStep }: Props) {
  const [dismissed, setDismissed] = useState<boolean | null>(null);
  const [usedCommands, setUsedCommands] = useState(false);
  const [hasBackupOrSync, setHasBackupOrSync] = useState(false);
  const [tick, setTick] = useState(0);

  const refreshPrefs = useCallback(() => {
    void (async () => {
      try {
        const s = await readSettings();
        setDismissed(s.onboardingDismissed === true);
        setUsedCommands(s.onboardingUsedCommands === true);
      } catch {
        setDismissed(true);
      }
    })();
  }, []);

  useEffect(() => {
    refreshPrefs();
    const onPrefs = () => refreshPrefs();
    window.addEventListener("tmn-onboarding-prefs", onPrefs);
    return () => window.removeEventListener("tmn-onboarding-prefs", onPrefs);
  }, [refreshPrefs, tick]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [cfg, gh] = await Promise.all([
          getAppConfig(),
          githubGetStatus().catch(() => null),
        ]);
        if (cancelled) return;
        setHasBackupOrSync(
          cfg.backupEnabled === true || Boolean(gh?.remote?.trim()),
        );
      } catch {
        if (!cancelled) setHasBackupOrSync(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [notes.length, tick]);

  const progress: OnboardingProgress = useMemo(
    () =>
      progressFromSignals({
        noteCount: notes.length,
        hasResolvingWiki: hasResolvingWikiLink(corpusDocs, notes),
        hasDueTask: tasks.some((t) => t.due != null || Boolean(t.dueIso)),
        usedCommands,
        hasBackupOrSync,
      }),
    [notes, corpusDocs, tasks, usedCommands, hasBackupOrSync],
  );

  if (dismissed !== false) return null;

  return (
    <GettingStartedCard
      progress={progress}
      onDismiss={() => {
        setDismissed(true);
        void patchSettings({ onboardingDismissed: true })
          .then(() => window.dispatchEvent(new Event("tmn-onboarding-prefs")))
          .catch(() => {
          setDismissed(false);
        });
      }}
      onStep={(id) => {
        onStep(id);
        setTick((n) => n + 1);
      }}
    />
  );
}

/** Persist that Quick open / Command overlay was used (#121). */
export async function markOnboardingCommandsUsed(): Promise<void> {
  try {
    const s = await readSettings();
    if (s.onboardingUsedCommands) return;
    await patchSettings({ onboardingUsedCommands: true });
    window.dispatchEvent(new Event("tmn-onboarding-prefs"));
  } catch {
    // ignore — vault may not be open yet
  }
}
