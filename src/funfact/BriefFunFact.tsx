/** Morning brief wrapper (#130): owns the Fun fact prefs kept with Relax state. */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { readRelaxState, writeRelaxState } from "../relax/api";
import type { RelaxPrefs } from "../relax/stats";
import type { FunFact } from "./facts";
import { FunFactCard } from "./FunFactCard";

type Props = {
  dayKey: string;
  /** Wraps the card in the brief's section chrome; not rendered when hidden. */
  wrap: (children: ReactNode) => ReactNode;
  onInsertIntoDaily: (markdown: string) => Promise<void>;
  onTodayFact?: (fact: FunFact | null) => void;
  onNeedReadAloudVoice?: () => void;
  onError?: (message: string) => void;
  onOk?: (message: string) => void;
};

export function BriefFunFact({ dayKey, wrap, onTodayFact, onError, ...rest }: Props) {
  const [prefs, setPrefs] = useState<RelaxPrefs | null>(null);

  useEffect(() => {
    let alive = true;
    void readRelaxState().then((s) => {
      if (alive) setPrefs(s.prefs);
    });
    return () => {
      alive = false;
    };
  }, []);

  const hidden = prefs != null && !prefs.funFactOnBrief;
  useEffect(() => {
    if (hidden) onTodayFact?.(null);
  }, [hidden, onTodayFact]);

  const setMuted = useCallback(
    (next: string[]) => {
      setPrefs((p) => (p ? { ...p, mutedFactCategories: next } : p));
      // Read-modify-write so game stats written elsewhere are kept.
      void readRelaxState()
        .then((s) =>
          writeRelaxState({ ...s, prefs: { ...s.prefs, mutedFactCategories: next } }),
        )
        .catch((err) => onError?.(err instanceof Error ? err.message : String(err)));
    },
    [onError],
  );

  // Off = the dataset is never loaded.
  if (!prefs || hidden) return null;
  return wrap(
    <FunFactCard
      dayKey={dayKey}
      mutedCategories={prefs.mutedFactCategories}
      onMutedChange={setMuted}
      onTodayFact={onTodayFact}
      onError={onError}
      {...rest}
    />,
  );
}
