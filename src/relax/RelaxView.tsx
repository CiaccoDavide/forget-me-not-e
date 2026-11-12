/** Relax mainMode (#129): hub of small offline games, plus the game frame. */
import { ArrowLeft, Gamepad2 } from "lucide-react";
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { FunFactCard } from "../funfact/FunFactCard";
import { IconBtn } from "../ui/IconBtn";
import { Spinner } from "../ui/Spinner";
import { readRelaxState, writeRelaxState } from "./api";
import { getAcceptedBreak, setAcceptedBreak } from "./breakOffer";
import { GameFrame } from "./GameFrame";
import { RELAX_GAMES, findRelaxGame, formatBest, type RelaxGame } from "./registry";
import {
  emptyRelaxState,
  gameStats,
  localDayKey,
  recordResult,
  withGame,
  type GameResult,
  type GameStats,
  type RelaxState,
} from "./stats";
import "./relax.css";

type Props = {
  onClose: () => void;
  onOpenFocus: () => void;
  onInsertIntoDaily: (markdown: string) => Promise<void>;
  onNeedReadAloudVoice?: () => void;
  onOk?: (message: string) => void;
  onError?: (message: string) => void;
};

const lazyCache = new Map<string, ReturnType<typeof lazy>>();
function lazyGame(game: RelaxGame) {
  let cmp = lazyCache.get(game.id);
  if (!cmp) {
    cmp = lazy(game.load);
    lazyCache.set(game.id, cmp);
  }
  return cmp;
}

export function RelaxView({
  onClose,
  onOpenFocus,
  onInsertIntoDaily,
  onNeedReadAloudVoice,
  onOk,
  onError,
}: Props) {
  const { t } = useTranslation();
  const [state, setState] = useState<RelaxState>(emptyRelaxState);
  const [loaded, setLoaded] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [showHowTo, setShowHowTo] = useState(false);
  const [status, setStatus] = useState("");
  const [round, setRound] = useState(0);
  const [fresh, setFresh] = useState(false);
  const [breakOver, setBreakOver] = useState(false);
  const [burst, setBurst] = useState(0);
  const celebrate = useCallback(() => setBurst((n) => n + 1), []);
  const stateRef = useRef(state);

  useEffect(() => {
    let alive = true;
    void readRelaxState().then((s) => {
      if (!alive) return;
      stateRef.current = s;
      setState(s);
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  const update = useCallback(
    (fn: (prev: RelaxState) => RelaxState) => {
      const next = fn(stateRef.current);
      stateRef.current = next;
      setState(next);
      writeRelaxState(next).catch((err) =>
        onError?.(err instanceof Error ? err.message : String(err)),
      );
    },
    [onError],
  );

  // Opened from a Focus break offer: say when the break is over.
  useEffect(() => {
    const endsAt = getAcceptedBreak();
    if (endsAt == null) return;
    const id = window.setTimeout(
      () => {
        setAcceptedBreak(null);
        setBreakOver(true);
      },
      Math.max(0, endsAt - Date.now()),
    );
    return () => window.clearTimeout(id);
  }, []);

  const active = findRelaxGame(activeId);
  const Game = useMemo(() => (active ? lazyGame(active) : null), [active]);
  // Stats handed to the game are a snapshot taken when the round starts, so
  // saving progress does not re-render the game with its own echo.
  const roundStats = useMemo<GameStats>(
    () => (activeId ? gameStats(stateRef.current, activeId) : gameStats(emptyRelaxState(), "")),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeId, round],
  );

  const openGame = (id: string) => {
    setStatus("");
    setPaused(false);
    setShowHowTo(false);
    setFresh(false);
    setBurst(0);
    setRound((n) => n + 1);
    setActiveId(id);
  };

  const saveProgress = useCallback(
    (progress: unknown) => {
      if (!activeId) return;
      update((prev) =>
        withGame(prev, activeId, {
          ...gameStats(prev, activeId),
          progress: progress ?? null,
        }),
      );
    },
    [activeId, update],
  );

  const reportResult = useCallback(
    (result: GameResult) => {
      if (!activeId) return;
      update((prev) =>
        withGame(prev, activeId, recordResult(gameStats(prev, activeId), result)),
      );
    },
    [activeId, update],
  );

  const breakBanner = breakOver ? (
    <div className="relax-break-over" role="status">
      <span>{t("relax.breakOver")}</span>
      <button type="button" className="btn btn-primary" onClick={onOpenFocus}>
        {t("relax.breakOverBackToFocus")}
      </button>
      <button type="button" className="btn btn-ghost" onClick={() => setBreakOver(false)}>
        {t("common.dismiss")}
      </button>
    </div>
  ) : null;

  if (active && Game) {
    const live = gameStats(state, active.id);
    const frameFacts = [
      live.best != null ? t("relax.statsBest", { value: formatBest(active, live.best) }) : "",
      live.streak > 0 ? t("relax.statsStreak", { count: live.streak }) : "",
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      <>
        {breakBanner}
        <GameFrame
          title={t(active.titleKey)}
          status={status}
          facts={frameFacts}
          burst={burst}
          howTo={t(active.howToKey)}
          showHowTo={showHowTo}
          onToggleHowTo={setShowHowTo}
          paused={paused}
          onPausedChange={setPaused}
          onRestart={() => {
            setFresh(true);
            setBurst(0);
            setStatus("");
            setPaused(false);
            setRound((n) => n + 1);
          }}
          onBack={() => setActiveId(null)}
        >
          <Suspense fallback={<Spinner />}>
            <Game
              key={`${active.id}:${round}`}
              paused={paused}
              fresh={fresh}
              stats={roundStats}
              saveProgress={saveProgress}
              reportResult={reportResult}
              setStatus={setStatus}
              celebrate={celebrate}
            />
          </Suspense>
        </GameFrame>
      </>
    );
  }

  return (
    <div className="editor-pane tmn-pane relax-pane">
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <div className="editor-title">{t("relax.title")}</div>
        </div>
        <div className="editor-toolbar-right">
          <IconBtn icon={ArrowLeft} flipInRtl title={t("common.back")} onClick={onClose} />
        </div>
      </div>
      <div className="tmn-pane-body relax-hub">
        {breakBanner}
        <p className="tmn-help muted">{t("relax.help")}</p>
        <div className="relax-hub-main">
          {loaded ? (
            <section className="tmn-card relax-funfact">
              <div className="tmn-section-title">{t("funfact.title")}</div>
              <FunFactCard
                dayKey={localDayKey()}
                mutedCategories={state.prefs.mutedFactCategories}
                onMutedChange={(next) =>
                  update((prev) => ({
                    ...prev,
                    prefs: { ...prev.prefs, mutedFactCategories: next },
                  }))
                }
                onInsertIntoDaily={onInsertIntoDaily}
                onNeedReadAloudVoice={onNeedReadAloudVoice}
                onOk={onOk}
                onError={onError}
              />
            </section>
          ) : null}
          {RELAX_GAMES.length === 0 ? (
            <div className="relax-empty muted">
              <Gamepad2 size={28} aria-hidden />
              <p>{t("relax.noGames")}</p>
            </div>
          ) : (
            <ul className="relax-grid">
              {RELAX_GAMES.map((game) => {
                const stats = gameStats(state, game.id);
                const Icon = game.icon;
                const facts: string[] = [];
                if (stats.best != null) facts.push(t("relax.statsBest", { value: formatBest(game, stats.best) }));
                if (stats.streak > 0) facts.push(t("relax.statsStreak", { count: stats.streak }));
                if (stats.plays > 0) facts.push(t("relax.statsPlays", { count: stats.plays }));
                return (
                  <li key={game.id} className="tmn-card relax-card">
                    <div className="relax-card-head">
                      <Icon size={20} aria-hidden />
                      <div className="relax-card-title">{t(game.titleKey)}</div>
                    </div>
                    <p className="muted relax-card-blurb">{t(game.blurbKey)}</p>
                    <p className="muted relax-card-stats">
                      {facts.length > 0 ? facts.join(" · ") : t("relax.statsNone")}
                    </p>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={!loaded}
                      onClick={() => openGame(game.id)}
                    >
                      {stats.progress != null ? t("relax.continue") : t("relax.play")}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <section className="tmn-card relax-prefs">
          <label className="tmn-check">
            <input
              type="checkbox"
              checked={state.prefs.offerOnBreak}
              disabled={!loaded}
              onChange={(e) =>
                update((prev) => ({
                  ...prev,
                  prefs: { ...prev.prefs, offerOnBreak: e.target.checked },
                }))
              }
            />
            <span>{t("relax.offerOnBreak")}</span>
          </label>
          <p className="tmn-help muted">{t("relax.offerOnBreakHelp")}</p>
          <label className="tmn-check">
            <input
              type="checkbox"
              checked={state.prefs.funFactOnBrief}
              disabled={!loaded}
              onChange={(e) =>
                update((prev) => ({
                  ...prev,
                  prefs: { ...prev.prefs, funFactOnBrief: e.target.checked },
                }))
              }
            />
            <span>{t("funfact.showOnBrief")}</span>
          </label>
        </section>
      </div>
    </div>
  );
}
