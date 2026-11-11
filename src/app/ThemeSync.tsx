import { useEffect } from "react";
import {
  applyTheme,
  formatScheduleHm,
  localNowMinutes,
  parseScheduleHm,
  resolveActiveTheme,
  systemPrefersDark,
  type AppTheme,
  type ThemePolicy,
} from "./appearance";
import { getAppConfig } from "./config";

/**
 * Keeps the document theme aligned with system / schedule policy (#123).
 */
export function ThemeSync() {
  useEffect(() => {
    let cancelled = false;
    let timer: number | null = null;
    let mql: MediaQueryList | null = null;

    const clearTimer = () => {
      if (timer != null) {
        window.clearTimeout(timer);
        timer = null;
      }
    };

    const scheduleNextTick = (lightAt: number, darkAt: number) => {
      clearTimer();
      const now = localNowMinutes();
      const candidates = [lightAt, darkAt]
        .map((t) => (t > now ? t - now : t + 24 * 60 - now))
        .filter((d) => d > 0);
      const mins = Math.min(...candidates, 60);
      timer = window.setTimeout(() => {
        void refresh();
      }, Math.max(15_000, mins * 60_000));
    };

    const refresh = async () => {
      try {
        const cfg = await getAppConfig();
        if (cancelled) return;
        const lightAt = parseScheduleHm(cfg.themeScheduleLightAt) ?? 7 * 60;
        const darkAt = parseScheduleHm(cfg.themeScheduleDarkAt) ?? 19 * 60;
        const active = resolveActiveTheme({
          policy: cfg.themePolicy,
          theme: cfg.theme,
          lightTheme: cfg.themeLight,
          darkTheme: cfg.themeDark,
          prefersDark: systemPrefersDark(),
          nowMinutes: localNowMinutes(),
          scheduleLightAt: lightAt,
          scheduleDarkAt: darkAt,
        });
        applyTheme(active);
        if (cfg.themePolicy === "schedule") {
          scheduleNextTick(lightAt, darkAt);
        } else {
          clearTimer();
        }
      } catch {
        /* ignore */
      }
    };

    void refresh();
    mql = window.matchMedia("(prefers-color-scheme: dark)");
    const onScheme = () => void refresh();
    mql.addEventListener("change", onScheme);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    window.addEventListener("tmn-theme-policy", onFocus);

    return () => {
      cancelled = true;
      clearTimer();
      mql?.removeEventListener("change", onScheme);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("tmn-theme-policy", onFocus);
    };
  }, []);

  return null;
}

/** Apply resolved theme immediately from known policy fields. */
export function applyResolvedAppearance(opts: {
  policy: ThemePolicy;
  theme: AppTheme;
  themeLight: AppTheme;
  themeDark: AppTheme;
  scheduleLightAt: string;
  scheduleDarkAt: string;
}) {
  const lightAt = parseScheduleHm(opts.scheduleLightAt) ?? 7 * 60;
  const darkAt = parseScheduleHm(opts.scheduleDarkAt) ?? 19 * 60;
  applyTheme(
    resolveActiveTheme({
      policy: opts.policy,
      theme: opts.theme,
      lightTheme: opts.themeLight,
      darkTheme: opts.themeDark,
      prefersDark: systemPrefersDark(),
      nowMinutes: localNowMinutes(),
      scheduleLightAt: lightAt,
      scheduleDarkAt: darkAt,
    }),
  );
  window.dispatchEvent(new Event("tmn-theme-policy"));
}

export { formatScheduleHm };
