import { openUrl } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { newsGet, newsMarkRead, newsRefresh, type NewsItem, type NewsSnapshot } from "../news/api";
import { headlinesPrompt, topHeadlines } from "../news/headlines";
import { profileRead } from "../profile/api";
import { EMPTY_PROFILE, parseProfile, type Profile } from "../profile/profile";
import { useTranslation } from "react-i18next";
import { assistComplete } from "../assist/api";
import type { EventItem } from "../events/types";
import { isQuietHours } from "../tasks/notifications";
import type { TaskItem } from "../tasks/types";
import {
  prefsFromAppConfig,
  weatherForecast,
  type WeatherForecast,
} from "../weather/api";
import { WeatherStrip } from "../weather/WeatherStrip";
import {
  briefPrioritiesPrompt,
  briefToSpeakableMarkdown,
  buildMorningBrief,
  type MorningBriefModel,
} from "./briefModel";
import {
  briefSectionColumn,
  moveBriefSection,
  resolveBriefLayout,
  setBriefSectionVisible,
  visibleBriefSectionIds,
  type BriefLayoutPrefs,
  type BriefSectionId,
} from "./briefSections";
import { getAppConfig, setBriefPrefs } from "./config";
import { exportMarkdownAsAudio } from "../tts/exportAudio";
import { startReadAloud, stopReadAloud } from "../tts/ReadAloudBar";
import { readAloudPlayer } from "../tts/player";
import { BriefFunFact, type FunFact } from "../funfact";
import { parseFrontmatter } from "../meta/frontmatter";
import { localVault, readSettings, patchSettings } from "../vault/api";
import {
  buildResurface,
  onThisDayDailyPaths,
  openTaskCount,
  pickRediscover,
  previewFromBody,
  type ResurfaceCard,
  type ResurfaceModel,
} from "./briefResurface";
import { OnboardingHost } from "./onboarding/OnboardingHost";
import type { OnboardingStepId } from "./onboarding/checklist";

type Props = {
  dayKey: string;
  tasks: TaskItem[];
  events: EventItem[];
  pinnedNotes: string[];
  noteExists: (path: string) => boolean;
  onOpenTask: (notePath: string, lineIndex: number) => void;
  onOpenNote: (path: string) => void;
  onOpenOrCreateDaily: (dayKey: string) => void;
  onDismissToday: () => void;
  onOpenNotes: () => void;
  onInsertIntoDaily: (markdown: string) => Promise<void>;
  /** Offer Daily note rollover (Ask dialog). */
  onCarryOverTasks?: () => void;
  onNeedReadAloudVoice?: () => void;
  /** Open Settings weather section (no city yet). */
  onOpenWeatherSettings?: () => void;
  /** Open the Weather mainMode panel. */
  onOpenWeatherPanel?: () => void;
  onError?: (message: string) => void;
  /** Error-severity Vault doctor count for a header badge (#119). */
  vaultDoctorErrors?: number;
  onOpenVaultDoctor?: () => void;
  /** Getting-started checklist (#121). */
  onboardingNotes?: { path: string; name: string }[];
  onboardingCorpusDocs?: { path: string; lines: string[] }[];
  onOnboardingStep?: (id: OnboardingStepId) => void;
};

export function MorningBrief({
  dayKey,
  tasks,
  events,
  pinnedNotes,
  noteExists,
  onOpenTask,
  onOpenNote,
  onOpenOrCreateDaily,
  onDismissToday,
  onOpenNotes,
  onInsertIntoDaily,
  onCarryOverTasks,
  onNeedReadAloudVoice,
  onOpenWeatherSettings,
  onOpenWeatherPanel,
  onError,
  vaultDoctorErrors: vaultDoctorErrorsProp,
  onOpenVaultDoctor,
  onboardingNotes,
  onboardingCorpusDocs,
  onOnboardingStep,
}: Props) {
  const { t } = useTranslation();
  const [layout, setLayout] = useState<BriefLayoutPrefs>(() =>
    resolveBriefLayout(null),
  );
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Partial<Record<BriefSectionId, boolean>>>(
    {},
  );
  const [vaultDoctorErrorsLocal, setVaultDoctorErrorsLocal] = useState(0);
  const vaultDoctorErrors =
    vaultDoctorErrorsProp ?? vaultDoctorErrorsLocal;
  useEffect(() => {
    if (vaultDoctorErrorsProp != null) return;
    let cancelled = false;
    void import("../vault/vaultHealth")
      .then(({ runVaultHealthCheck, countIssues }) =>
        runVaultHealthCheck().then((report) => {
          if (!cancelled) setVaultDoctorErrorsLocal(countIssues(report).errors);
        }),
      )
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [vaultDoctorErrorsProp, dayKey]);
  const model = useMemo(
    () => buildMorningBrief({ dayKey, tasks, events, pinnedNotes }),
    [dayKey, tasks, events, pinnedNotes],
  );
  const [reading, setReading] = useState(false);
  const funFactRef = useRef<FunFact | null>(null);
  const setTodayFact = useCallback((fact: FunFact | null) => {
    funFactRef.current = fact;
  }, []);
  const [exportBusy, setExportBusy] = useState(false);
  const [wxForecast, setWxForecast] = useState<WeatherForecast | null>(null);
  const [wxLoading, setWxLoading] = useState(true);
  const [wxError, setWxError] = useState<string | null>(null);
  const [wxNeedsPlace, setWxNeedsPlace] = useState(false);
  useEffect(() => {
    return readAloudPlayer.onChange((s) => {
      setReading(s.playing || s.paused);
    });
  }, []);
  useEffect(() => {
    let cancelled = false;
    void getAppConfig()
      .then((c) => {
        if (cancelled) return;
        let sections: BriefLayoutPrefs["sections"] | undefined;
        if (c.briefSections) {
          try {
            sections = JSON.parse(c.briefSections) as BriefLayoutPrefs["sections"];
          } catch {
            sections = undefined;
          }
        }
        setLayout(
          resolveBriefLayout({
            sections,
            hideEmpty: c.briefHideEmpty,
          }),
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const persistLayout = useCallback(async (next: BriefLayoutPrefs) => {
    setLayout(next);
    const cfg = await getAppConfig();
    await setBriefPrefs({
      showOnOpen: cfg.briefShowOnOpen,
      dismissedDay: cfg.briefDismissedDay,
      sectionsJson: JSON.stringify(next.sections),
      hideEmpty: next.hideEmpty,
    });
  }, []);

  const sectionTitle = useCallback(
    (id: BriefSectionId) => {
      switch (id) {
        case "weather":
          return t("weather.briefTitle");
        case "funfact":
          return t("funfact.title");
        case "onThisDay":
          return t("brief.onThisDay");
        case "rediscover":
          return t("brief.rediscover");
        case "overdue":
          return t("brief.overdue");
        case "todayEvents":
          return t("brief.todayEvents");
        case "pins":
          return t("brief.pins");
        case "dailies":
          return t("brief.dailies");
        case "headlines":
          return t("brief.headlines");
        case "priorities":
          return t("brief.priorities");
      }
    },
    [t],
  );

  useEffect(() => {
    let cancelled = false;
    setWxLoading(true);
    setWxError(null);
    void getAppConfig()
      .then((c) => {
        const prefs = prefsFromAppConfig(c);
        if (!prefs.enabled) {
          if (!cancelled) {
            setWxNeedsPlace(true);
            setWxForecast(null);
            setWxLoading(false);
          }
          return;
        }
        setWxNeedsPlace(false);
        return weatherForecast(false)
          .then((f) => {
            if (!cancelled) setWxForecast(f);
          })
          .catch((err) => {
            if (!cancelled) {
              setWxError(err instanceof Error ? err.message : String(err));
            }
          })
          .finally(() => {
            if (!cancelled) setWxLoading(false);
          });
      })
      .catch(() => {
        if (!cancelled) {
          setWxNeedsPlace(true);
          setWxLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const quiet = isQuietHours();

  // Headlines (#77): cached feed items ranked by the profile; a background
  // refresh only fetches stale feeds, and only when News is enabled.
  const [news, setNews] = useState<NewsSnapshot | null>(null);
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  useEffect(() => {
    void profileRead().then((text) => setProfile(parseProfile(text))).catch(() => {});
    void newsGet()
      .then((s) => {
        setNews(s);
        if (s.config.enabled && s.config.briefHeadlines) {
          void newsRefresh(false).then(setNews).catch(() => {});
        }
      })
      .catch(() => {});
  }, []);
  const headlines = useMemo(() => {
    if (!news?.config.enabled || !news.config.briefHeadlines) return [];
    const topicOf = new Map(news.config.feeds.map((f) => [f.url, f.topic] as const));
    return topHeadlines(news.items, profile, topicOf, news.config.briefCount);
  }, [news, profile]);
  const openHeadline = (it: NewsItem) => {
    if (it.link) void openUrl(it.link).catch(() => {});
    void newsMarkRead([it.id], true);
    setNews((s) => (s ? { ...s, items: s.items.map((x) => (x.id === it.id ? { ...x, read: true } : x)) } : s));
  };
  const [headlineProposal, setHeadlineProposal] = useState<string | null>(null);
  const [headlineBusy, setHeadlineBusy] = useState(false);
  const summarizeHeadlines = async () => {
    setHeadlineBusy(true);
    setAssistError(null);
    try {
      const result = await assistComplete({
        messages: [{ role: "user", content: headlinesPrompt(headlines) }],
        system: "You summarize news headlines. Reply with a short markdown bullet list only.",
        maxTokens: 320,
        useWeb: false,
      });
      const text = (result.text ?? "").trim();
      if (!text) throw new Error(t("brief.assistEmpty"));
      setHeadlineProposal(text);
    } catch (err) {
      setAssistError(err instanceof Error ? err.message : String(err));
    } finally {
      setHeadlineBusy(false);
    }
  };
  const [proposal, setProposal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [assistError, setAssistError] = useState<string | null>(null);
  const [resurface, setResurface] = useState<ResurfaceModel>({
    onThisDay: [],
    rediscover: [],
  });
  const [resurfaceTick, setResurfaceTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const settings = await readSettings();
        const onThisDayOn = settings.briefOnThisDay !== false;
        const rediscoverOn = settings.briefRediscover === true;
        if (!onThisDayOn && !rediscoverOn) {
          if (!cancelled) setResurface({ onThisDay: [], rediscover: [] });
          return;
        }
        const muted = new Set(
          (settings.briefMutedNotes ?? []).map((p) =>
            p.replace(/\\/g, "/").toLowerCase(),
          ),
        );
        const notes = await localVault.listNotes();
        const exists = (path: string) =>
          notes.some(
            (n) => n.path.replace(/\\/g, "/").toLowerCase() === path.toLowerCase(),
          );
        const byPath = new Map(
          notes.map((n) => [n.path.replace(/\\/g, "/"), n] as const),
        );

        const onThisDayRows: ResurfaceModel["onThisDay"] = [];
        if (onThisDayOn) {
          for (const row of onThisDayDailyPaths(dayKey, exists)) {
            if (muted.has(row.path.toLowerCase())) continue;
            let body = "";
            try {
              body = await localVault.readNote(row.path);
            } catch {
              continue;
            }
            onThisDayRows.push({
              path: row.path,
              label: row.dayKey,
              preview: previewFromBody(body),
              openTasks: openTaskCount(body),
              kind: "on_this_day",
              reason: row.reason,
            });
          }
        }

        let rediscoverRows: ResurfaceModel["rediscover"] = [];
        if (rediscoverOn) {
          const inbound = new Map<string, number>();
          const candidates: Array<{
            path: string;
            modifiedMs: number | null;
            tags: string[];
            inboundLinks: number;
            empty: boolean;
            body: string;
          }> = [];
          const bodies = localVault.readNotes
            ? await localVault.readNotes(notes.map((n) => n.path))
            : await Promise.all(
                notes.map((n) => localVault.readNote(n.path).catch(() => null)),
              );
          for (let i = 0; i < notes.length; i++) {
            const note = notes[i]!;
            const body = bodies[i];
            if (body == null) continue;
            const path = note.path.replace(/\\/g, "/");
            const { meta, body: stripped } = parseFrontmatter(body);
            for (const t of meta.tags) {
              /* tags used below */
              void t;
            }
            // inbound from wiki edges: count targets pointing here later
            candidates.push({
              path,
              modifiedMs: note.modifiedMs ?? null,
              tags: meta.tags,
              inboundLinks: 0,
              empty: !stripped.replace(/^#\s+[^\n]+\n?/, "").trim(),
              body,
            });
          }
          // Rough inbound: scan wiki links cheaply via [[Note]] stems
          for (const c of candidates) {
            const re = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
            let m: RegExpExecArray | null;
            while ((m = re.exec(c.body))) {
              const target = m[1]!.trim().replace(/\\/g, "/").toLowerCase();
              const hit = [...byPath.keys()].find(
                (p) =>
                  p.toLowerCase() === target ||
                  p.toLowerCase() === `${target}.md` ||
                  p.toLowerCase().endsWith(`/${target}.md`) ||
                  p.toLowerCase().endsWith(`/${target}`),
              );
              if (hit) inbound.set(hit, (inbound.get(hit) ?? 0) + 1);
            }
          }
          for (const c of candidates) {
            c.inboundLinks = inbound.get(c.path) ?? 0;
          }
          const interests = profile.interests ?? [];
          const picked = pickRediscover(
            dayKey,
            candidates.map(({ path, modifiedMs, tags, inboundLinks, empty }) => ({
              path,
              modifiedMs,
              tags,
              inboundLinks,
              empty,
            })),
            { muted, interestTags: interests, count: 3 },
          );
          rediscoverRows = picked.map((path) => {
            const c = candidates.find((x) => x.path === path)!;
            return {
              path,
              label: path.replace(/\.md$/i, "").split("/").pop() ?? path,
              preview: previewFromBody(c.body),
              openTasks: openTaskCount(c.body),
              kind: "rediscover" as const,
              reason: t("brief.rediscover"),
            };
          });
        }

        if (!cancelled) {
          setResurface(
            buildResurface({
              today: dayKey,
              onThisDay: onThisDayRows.map((r) => ({
                path: r.path,
                reason: r.reason,
                preview: r.preview,
                openTasks: r.openTasks,
              })),
              rediscover: rediscoverRows.map((r) => ({
                path: r.path,
                preview: r.preview,
                openTasks: r.openTasks,
              })),
              muted,
            }),
          );
        }
      } catch {
        if (!cancelled) setResurface({ onThisDay: [], rediscover: [] });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dayKey, profile.interests, resurfaceTick, t]);

  const muteResurface = async (path: string) => {
    try {
      const settings = await readSettings();
      const muted = new Set(settings.briefMutedNotes ?? []);
      muted.add(path.replace(/\\/g, "/"));
      await patchSettings({ briefMutedNotes: [...muted] });
      setResurfaceTick((n) => n + 1);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : String(err));
    }
  };

  const renderResurfaceCard = (card: ResurfaceCard) => (
    <li key={`${card.kind}:${card.path}`} className="brief-list-item">
      <div style={{ flex: 1, minWidth: 0 }}>
        <button
          type="button"
          className="btn btn-ghost"
          style={{ padding: "0.1rem 0.35rem", fontSize: "0.85rem" }}
          onClick={() => onOpenNote(card.path)}
        >
          {card.label}
        </button>
        <span className="muted" style={{ fontSize: "0.75rem", marginLeft: "0.35rem" }}>
          {card.reason}
          {card.openTasks > 0
            ? ` · ${t("brief.openTasksCount", { count: card.openTasks })}`
            : ""}
        </span>
        {card.preview ? (
          <p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.8rem" }}>
            {card.preview}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        className="btn btn-ghost"
        style={{ padding: "0.1rem 0.35rem", fontSize: "0.75rem" }}
        onClick={() => void muteResurface(card.path)}
      >
        {t("brief.notThisOne")}
      </button>
    </li>
  );

  const speakableMd = () => {
    const order = visibleBriefSectionIds(layout);
    return briefToSpeakableMarkdown(
      model,
      {
        title: t("brief.title", { day: model.dayKey }),
        overdue: t("brief.overdue"),
        todayEvents: t("brief.todayEvents"),
        pins: t("brief.pins"),
        empty: t("brief.empty"),
        onThisDay: t("brief.onThisDay"),
        rediscover: t("brief.rediscover"),
        weather: t("weather.briefTitle"),
        headlines: t("brief.headlines"),
      },
      funFactRef.current
        ? { heading: t("funfact.title"), text: funFactRef.current.text }
        : null,
      resurface,
      order,
      {
        weatherLine: wxForecast
          ? `${Math.round(wxForecast.current.temperature)}°`
          : null,
        headlineTitles: headlines.map((h) => h.title),
      },
    );
  };

  const suggest = async () => {
    setBusy(true);
    setAssistError(null);
    try {
      const result = await assistComplete({
        messages: [{ role: "user", content: briefPrioritiesPrompt(model) }],
        system:
          "You are a local planning assistant. Reply with markdown checklist only.",
        maxTokens: 256,
        useWeb: false,
      });
      const text = (result.text ?? "").trim();
      if (!text) throw new Error(t("brief.assistEmpty"));
      setProposal(text);
    } catch (err) {
      setAssistError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="editor-pane morning-brief">
      <div className="morning-brief-inner">
        <div className="shortcuts-header" style={{ padding: "0.85rem 1rem 0" }}>
          <div className="insight-chart-title" id="morning-brief-title">
            {t("brief.title", { day: model.dayKey })}
          </div>
          <div className="sync-row" style={{ gap: "0.35rem", flexWrap: "wrap" }}>
            {vaultDoctorErrors > 0 && onOpenVaultDoctor ? (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={onOpenVaultDoctor}
              >
                {t("settings.vaultHealthBriefBadge", {
                  count: vaultDoctorErrors,
                })}
              </button>
            ) : null}
            <button type="button" className="btn" onClick={onOpenNotes}>
              {t("brief.openNotes")}
            </button>
            <button
              type="button"
              className="btn"
              aria-label={
                reading ? t("readAloud.stop") : t("brief.readAloud")
              }
              onClick={() => {
                if (reading) {
                  void stopReadAloud();
                  return;
                }
                const md = speakableMd();
                void startReadAloud(md, "note").then((ok) => {
                  if (ok) return;
                  const err = readAloudPlayer.snapshot().error;
                  if (err === "no-voice" || err === "sidecar-missing") {
                    onNeedReadAloudVoice?.();
                    onError?.(t("readAloud.needVoice"));
                  } else if (err === "empty") {
                    onError?.(t("readAloud.empty"));
                  }
                });
              }}
            >
              {reading ? t("readAloud.stop") : t("brief.readAloud")}
            </button>
            <button
              type="button"
              className="btn"
              disabled={exportBusy}
              aria-label={t("readAloud.exportAudio")}
              onClick={() => {
                setExportBusy(true);
                const md = speakableMd();
                void exportMarkdownAsAudio(md, {
                  defaultName: `morning-brief-${model.dayKey}.wav`,
                  labels: {
                    todo: t("readAloud.todo"),
                    done: t("readAloud.done"),
                    codeSkipped: t("readAloud.codeSkipped"),
                    mathSkipped: t("readAloud.mathSkipped"),
                    image: t("readAloud.image"),
                  },
                })
                  .catch((err) => {
                    const msg = err instanceof Error ? err.message : String(err);
                    if (msg === "no-voice" || msg === "sidecar-missing") {
                      onNeedReadAloudVoice?.();
                      onError?.(t("readAloud.needVoice"));
                    } else if (msg === "empty") {
                      onError?.(t("readAloud.empty"));
                    } else if (msg !== "cancelled") {
                      onError?.(msg);
                    }
                  })
                  .finally(() => setExportBusy(false));
              }}
            >
              {exportBusy ? t("common.working") : t("brief.exportAudio")}
            </button>
            <button type="button" className="btn btn-primary" onClick={onDismissToday}>
              {t("brief.dismissToday")}
            </button>
            {onCarryOverTasks ? (
              <button
                type="button"
                className="btn"
                title={t("rollover.briefHelp")}
                onClick={onCarryOverTasks}
              >
                {t("rollover.title")}
              </button>
            ) : null}
          </div>
        </div>
        <p className="muted" style={{ margin: "0.35rem 1rem 0.35rem" }}>
          {t("brief.help")}
        </p>
        <div className="brief-summary muted" style={{ margin: "0 1rem 0.75rem" }}>
          <button type="button" className="btn btn-ghost" onClick={() => {
            document.getElementById("brief-sec-overdue")?.scrollIntoView({ block: "nearest" });
          }}>
            {t("brief.summaryOverdue", { count: model.overdue.length })}
          </button>
          <span aria-hidden>·</span>
          <button type="button" className="btn btn-ghost" onClick={() => {
            document.getElementById("brief-sec-todayEvents")?.scrollIntoView({ block: "nearest" });
          }}>
            {t("brief.summaryEvents", { count: model.todayEvents.length })}
          </button>
          {wxForecast ? (
            <>
              <span aria-hidden>·</span>
              <button type="button" className="btn btn-ghost" onClick={() => {
                document.getElementById("brief-sec-weather")?.scrollIntoView({ block: "nearest" });
              }}>
                {t("brief.summaryWeather", {
                  temp: Math.round(wxForecast.current.temperature),
                })}
              </button>
            </>
          ) : null}
          <button
            type="button"
            className="btn btn-ghost"
            style={{ marginInlineStart: "auto" }}
            onClick={() => setCustomizeOpen((o) => !o)}
          >
            {t("brief.customize")}
          </button>
        </div>

        {customizeOpen ? (
          <section className="sync-card brief-customize" style={{ margin: "0 1rem 0.75rem" }}>
            <div className="insight-chart-title">{t("brief.customizeTitle")}</div>
            <label className="sync-row" style={{ gap: "0.4rem", marginBottom: "0.5rem" }}>
              <input
                type="checkbox"
                checked={layout.hideEmpty}
                onChange={(e) => {
                  void persistLayout({ ...layout, hideEmpty: e.target.checked });
                }}
              />
              {t("brief.hideEmpty")}
            </label>
            <ul className="session-log-list">
              {layout.sections.map((row, index) => (
                <li key={row.id} className="brief-customize-row">
                  <label className="sync-row" style={{ gap: "0.35rem", flex: 1 }}>
                    <input
                      type="checkbox"
                      checked={row.visible}
                      onChange={(e) => {
                        void persistLayout(
                          setBriefSectionVisible(layout, row.id, e.target.checked),
                        );
                      }}
                    />
                    {sectionTitle(row.id)}
                  </label>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={index === 0}
                    aria-label={t("brief.moveUp")}
                    onClick={() => {
                      void persistLayout(moveBriefSection(layout, row.id, -1));
                    }}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={index === layout.sections.length - 1}
                    aria-label={t("brief.moveDown")}
                    onClick={() => {
                      void persistLayout(moveBriefSection(layout, row.id, 1));
                    }}
                  >
                    ↓
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {onboardingNotes && onboardingCorpusDocs && onOnboardingStep ? (
          <div style={{ padding: "0 1rem 0.75rem" }}>
            <OnboardingHost
              notes={onboardingNotes}
              tasks={tasks}
              corpusDocs={onboardingCorpusDocs}
              onStep={onOnboardingStep}
            />
          </div>
        ) : null}

        <div className="brief-grid">
          {visibleBriefSectionIds(layout).map((id) => {
            const title = sectionTitle(id);
            const isCollapsed = collapsed[id] === true;
            const countBadge = (() => {
              switch (id) {
                case "overdue":
                  return model.overdue.length;
                case "todayEvents":
                  return model.todayEvents.length;
                case "pins":
                  return model.pins.length;
                case "onThisDay":
                  return resurface.onThisDay.length;
                case "rediscover":
                  return resurface.rediscover.length;
                case "headlines":
                  return headlines.length;
                default:
                  return null;
              }
            })();
            const empty = (() => {
              switch (id) {
                case "overdue":
                  return model.overdue.length === 0;
                case "todayEvents":
                  return model.todayEvents.length === 0;
                case "pins":
                  return model.pins.length === 0;
                case "onThisDay":
                  return resurface.onThisDay.length === 0;
                case "rediscover":
                  return resurface.rediscover.length === 0;
                case "headlines":
                  return headlines.length === 0;
                case "priorities":
                  return quiet;
                default:
                  return false;
              }
            })();
            if (layout.hideEmpty && empty) return null;
            if (id === "onThisDay" && resurface.onThisDay.length === 0) return null;
            if (id === "rediscover" && resurface.rediscover.length === 0) return null;
            if (id === "headlines" && headlines.length === 0) return null;
            if (id === "priorities" && quiet) return null;

            const body = (() => {
              switch (id) {
                case "weather":
                  return (
                    <WeatherStrip
                      forecast={wxForecast}
                      loading={wxLoading}
                      error={wxError}
                      needsPlace={wxNeedsPlace}
                      onChooseCity={onOpenWeatherSettings}
                      onOpenPanel={wxNeedsPlace ? undefined : onOpenWeatherPanel}
                    />
                  );
                case "funfact":
                  return (
                    <BriefFunFact
                      dayKey={dayKey}
                      wrap={(children) => <>{children}</>}
                      onInsertIntoDaily={onInsertIntoDaily}
                      onTodayFact={setTodayFact}
                      onNeedReadAloudVoice={onNeedReadAloudVoice}
                      onError={onError}
                    />
                  );
                case "onThisDay":
                  return (
                    <ul className="session-log-list">
                      {resurface.onThisDay.map(renderResurfaceCard)}
                    </ul>
                  );
                case "rediscover":
                  return (
                    <ul className="session-log-list">
                      {resurface.rediscover.map(renderResurfaceCard)}
                    </ul>
                  );
                case "overdue":
                  return model.overdue.length === 0 ? (
                    <p className="muted">{t("brief.empty")}</p>
                  ) : (
                    <ul className="session-log-list">
                      {model.overdue.map((row) => (
                        <li key={`${row.notePath}:${row.lineIndex}`}>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{ textAlign: "left" }}
                            onClick={() => onOpenTask(row.notePath, row.lineIndex)}
                          >
                            {row.text}
                            <span className="muted mono" style={{ marginInlineStart: "0.45rem" }}>
                              {row.notePath}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  );
                case "todayEvents":
                  return model.todayEvents.length === 0 ? (
                    <p className="muted">{t("brief.empty")}</p>
                  ) : (
                    <ul className="session-log-list">
                      {model.todayEvents.map((row) => (
                        <li key={`${row.notePath}:${row.lineIndex}:${row.startIso}`}>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{ textAlign: "left" }}
                            onClick={() => onOpenTask(row.notePath, row.lineIndex)}
                          >
                            <span className="mono muted">{row.startIso}</span>{" "}
                            {row.title}
                          </button>
                        </li>
                      ))}
                    </ul>
                  );
                case "pins":
                  return model.pins.length === 0 ? (
                    <p className="muted">{t("brief.empty")}</p>
                  ) : (
                    <ul className="session-log-list">
                      {model.pins.map((path) => (
                        <li key={path}>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={() => onOpenNote(path)}
                          >
                            {path}
                          </button>
                        </li>
                      ))}
                    </ul>
                  );
                case "dailies":
                  return (
                    <div className="sync-row" style={{ gap: "0.4rem", flexWrap: "wrap" }}>
                      <DailyChip
                        label={t("brief.yesterday")}
                        path={model.yesterdayDaily}
                        exists={noteExists(model.yesterdayDaily)}
                        onOpen={() =>
                          onOpenOrCreateDaily(
                            model.yesterdayDaily
                              .replace(/^Daily\//, "")
                              .replace(/\.md$/i, ""),
                          )
                        }
                      />
                      <DailyChip
                        label={t("brief.today")}
                        path={model.todayDaily}
                        exists={noteExists(model.todayDaily)}
                        onOpen={() => onOpenOrCreateDaily(model.dayKey)}
                      />
                    </div>
                  );
                case "headlines":
                  return (
                    <>
                      <ul className="session-log-list">
                        {headlines.map((it) => (
                          <li key={it.id}>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ textAlign: "start" }}
                              onClick={() => openHeadline(it)}
                            >
                              {it.title}
                              <span className="muted" style={{ marginInlineStart: "0.45rem" }}>
                                {it.feedTitle}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                      {!quiet && (
                        <button
                          type="button"
                          className="btn"
                          disabled={headlineBusy}
                          onClick={() => void summarizeHeadlines()}
                        >
                          {headlineBusy
                            ? t("brief.prioritiesBusy")
                            : t("brief.summarizeHeadlines")}
                        </button>
                      )}
                      {headlineProposal && (
                        <div style={{ marginTop: "0.55rem" }}>
                          <pre className="whats-new-md">{headlineProposal}</pre>
                          <div
                            className="sync-row"
                            style={{ gap: "0.35rem", marginTop: "0.45rem" }}
                          >
                            <button
                              type="button"
                              className="btn btn-primary"
                              onClick={() => {
                                void onInsertIntoDaily(headlineProposal).then(() =>
                                  setHeadlineProposal(null),
                                );
                              }}
                            >
                              {t("brief.insertDaily")}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              onClick={() => setHeadlineProposal(null)}
                            >
                              {t("common.dismiss")}
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  );
                case "priorities":
                  return (
                    <>
                      <button
                        type="button"
                        className="btn"
                        disabled={busy}
                        onClick={() => void suggest()}
                      >
                        {busy ? t("brief.prioritiesBusy") : t("brief.suggestPriorities")}
                      </button>
                      {assistError && <div className="sync-error">{assistError}</div>}
                      {proposal && (
                        <div style={{ marginTop: "0.55rem" }}>
                          <pre className="whats-new-md">{proposal}</pre>
                          <div
                            className="sync-row"
                            style={{ gap: "0.35rem", marginTop: "0.45rem" }}
                          >
                            <button
                              type="button"
                              className="btn"
                              onClick={() => void navigator.clipboard.writeText(proposal)}
                            >
                              {t("common.copy")}
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary"
                              onClick={() => {
                                void onInsertIntoDaily(proposal).then(() => setProposal(null));
                              }}
                            >
                              {t("brief.insertDaily")}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              onClick={() => setProposal(null)}
                            >
                              {t("common.dismiss")}
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  );
              }
            })();

            return (
              <BriefSection
                key={id}
                id={id}
                title={title}
                count={countBadge}
                column={briefSectionColumn(id)}
                collapsed={isCollapsed}
                onToggleCollapse={() =>
                  setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }))
                }
              >
                {body}
              </BriefSection>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function BriefSection({
  id,
  title,
  count,
  column,
  collapsed,
  onToggleCollapse,
  children,
}: {
  id: BriefSectionId;
  title: string;
  count?: number | null;
  column: "primary" | "secondary";
  collapsed: boolean;
  onToggleCollapse: () => void;
  children: ReactNode;
}) {
  return (
    <section
      id={`brief-sec-${id}`}
      className={`sync-card brief-section brief-section-${column}`}
      style={{ margin: "0 0 0.75rem" }}
    >
      <div className="brief-section-header">
        <button
          type="button"
          className="btn btn-ghost brief-section-toggle"
          aria-expanded={!collapsed}
          onClick={onToggleCollapse}
        >
          <span className="insight-chart-title" style={{ margin: 0 }}>
            {title}
            {count != null && count > 0 ? (
              <span className="brief-section-badge">{count}</span>
            ) : null}
          </span>
        </button>
      </div>
      {!collapsed ? children : null}
    </section>
  );
}

function DailyChip({
  label,
  path,
  exists,
  onOpen,
}: {
  label: string;
  path: string;
  exists: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  return (
    <button type="button" className="btn" onClick={onOpen}>
      {label}
      <span className="muted" style={{ marginInlineStart: "0.35rem" }}>
        {path}
        {exists ? "" : ` · ${t("brief.create")}`}
      </span>
    </button>
  );
}

export type { MorningBriefModel };
