import { Mic, Square } from "lucide-react";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { LiveListenHud } from "../audio/LiveListenHud";
import {
  startCaptureGraph,
  type CaptureGraph,
  type LevelSnapshot,
} from "../audio/captureGraph";
import { useLiveStt } from "../audio/useLiveStt";
import { blobToBase64 } from "../audio/wav";
import { getAppConfig, setNeedleAutoAllow } from "../app/config";
import { useFocusTrap } from "../ui/useFocusTrap";
import {
  ensureNeedleRuntime,
  needleComplete,
  needleStatus,
  onNeedleRuntimeProgress,
  type NeedleFunctionCall,
} from "./api";
import {
  buildCommandSystemFacts,
  callsIncludeDestructive,
  COMMAND_KEYWORDS,
  availableCommandTools,
  executeCommandCalls,
  whistleLanguage,
  type CommandHandlers,
} from "./tools";

const HIGH = 0.7;
const MID = 0.35;

const ZERO_LEVEL: LevelSnapshot = {
  peak: 0,
  rms: 0,
  peakDb: -80,
  rmsDb: -80,
};

export type CommandOverlayHandle = {
  startListen: () => Promise<void>;
  stopListenAndSubmit: () => Promise<void>;
  cancelListen: () => void;
};

type Props = {
  onClose: () => void;
  handlers: CommandHandlers;
  uiLocale: string;
  vaultPath: string | null;
  onMessage?: (msg: string) => void;
  onError?: (msg: string) => void;
  /** Start listening as soon as the overlay mounts (hold-to-talk). */
  autoStartListen?: boolean;
};

export const CommandOverlay = forwardRef<CommandOverlayHandle, Props>(
  function CommandOverlay(
    {
      onClose,
      handlers,
      uiLocale,
      vaultPath,
      onMessage,
      onError,
      autoStartListen = false,
    },
    ref,
  ) {
    const { t } = useTranslation();
    const panelRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const [query, setQuery] = useState("");
    const [busy, setBusy] = useState(false);
    const [status, setStatus] = useState<string | null>(null);
    const [phase, setPhase] = useState<"idle" | "install" | "think">("idle");
    const [elapsedSec, setElapsedSec] = useState(0);
    const busyStartedRef = useRef<number | null>(null);
    const [recording, setRecording] = useState(false);
    const [level, setLevel] = useState<LevelSnapshot>(ZERO_LEVEL);
    const graphRef = useRef<CaptureGraph | null>(null);
    const levelTimer = useRef<number | null>(null);
    const queryRef = useRef(query);
    queryRef.current = query;
    const {
      liveTranscript,
      pending: livePending,
      attach: attachLive,
      detach: detachLive,
      reset: resetLive,
      getPartial,
    } = useLiveStt();
    const [pending, setPending] = useState<{
      calls: NeedleFunctionCall[];
      reasoning?: string | null;
      confidence?: number | null;
    } | null>(null);
    const [autoAllow, setAutoAllow] = useState(false);
    const autoAllowRef = useRef(false);
    autoAllowRef.current = autoAllow;
    const cancelListenOnEsc = useRef(false);

    useFocusTrap(panelRef, true);

    useEffect(() => {
      let cancelled = false;
      void getAppConfig()
        .then((cfg) => {
          if (!cancelled) setAutoAllow(cfg.needleAutoAllow);
        })
        .catch(() => {
          /* keep default false */
        });
      return () => {
        cancelled = true;
      };
    }, []);

    const persistAutoAllow = useCallback(async (enabled: boolean) => {
      setAutoAllow(enabled);
      try {
        await setNeedleAutoAllow(enabled);
      } catch (e) {
        onError?.(e instanceof Error ? e.message : String(e));
      }
    }, [onError]);

    const clearLevelTick = useCallback(() => {
      if (levelTimer.current != null) {
        window.clearInterval(levelTimer.current);
        levelTimer.current = null;
      }
    }, []);

    const stopGraphOnly = useCallback(async () => {
      clearLevelTick();
      setLevel(ZERO_LEVEL);
      const graph = graphRef.current;
      graphRef.current = null;
      await detachLive();
      resetLive();
      setRecording(false);
      if (!graph) return null;
      try {
        return await graph.stop();
      } catch {
        graph.cancel();
        return null;
      }
    }, [clearLevelTick, detachLive, resetLive]);

    const cancelListen = useCallback(() => {
      clearLevelTick();
      graphRef.current?.cancel();
      graphRef.current = null;
      void detachLive();
      resetLive();
      setRecording(false);
      setLevel(ZERO_LEVEL);
      setStatus(null);
    }, [clearLevelTick, detachLive, resetLive]);

    useEffect(() => {
      inputRef.current?.focus();
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault();
          if (recording) {
            cancelListenOnEsc.current = true;
            cancelListen();
            return;
          }
          onClose();
        }
      };
      window.addEventListener("keydown", onKey, true);
      return () => window.removeEventListener("keydown", onKey, true);
    }, [onClose, recording, cancelListen]);

    useEffect(() => {
      let stop: (() => void) | undefined;
      void onNeedleRuntimeProgress((msg) => {
        // Prefer local elapsed label while thinking; still surface install steps.
        if (phase === "think" && /^Still running/i.test(msg)) return;
        setStatus(msg);
      }).then((fn) => {
        stop = fn;
      });
      return () => stop?.();
    }, [phase]);

    useEffect(() => {
      if (!busy || busyStartedRef.current == null) {
        setElapsedSec(0);
        return;
      }
      const tick = () => {
        const started = busyStartedRef.current;
        if (started == null) return;
        setElapsedSec(Math.floor((Date.now() - started) / 1000));
      };
      tick();
      const id = window.setInterval(tick, 250);
      return () => window.clearInterval(id);
    }, [busy]);

    useEffect(
      () => () => {
        clearLevelTick();
        graphRef.current?.cancel();
        graphRef.current = null;
      },
      [clearLevelTick],
    );

    const runCalls = async (calls: NeedleFunctionCall[]) => {
      const names = await executeCommandCalls(calls, handlers);
      onMessage?.(t("commands.ran", { actions: names.join(", ") }));
      onClose();
    };

    const submitText = useCallback(
      async (text: string, audioBase64?: string) => {
        const trimmed = text.trim();
        if (!trimmed && !audioBase64) return;
        setBusy(true);
        busyStartedRef.current = Date.now();
        setElapsedSec(0);
        setPending(null);
        setPhase("think");
        setStatus(t("commands.thinking"));
        try {
          let statusNow = await needleStatus();
          if (!statusNow.ready) {
            setPhase("install");
            setStatus(t("commands.installing"));
            statusNow = await ensureNeedleRuntime();
            if (!statusNow.ready) {
              throw new Error(t("commands.runtimeMissing"));
            }
          }
          setPhase("think");
          setStatus(t("commands.thinking"));
          const result = await needleComplete({
            tools: availableCommandTools(),
            query: trimmed || undefined,
            audioBase64: audioBase64 ?? null,
            system: buildCommandSystemFacts({ locale: uiLocale, vaultPath }),
            language: whistleLanguage(uiLocale),
            keywords: COMMAND_KEYWORDS,
          });
          if (result.audio_text && !trimmed) {
            setQuery(String(result.audio_text));
          }
          const calls = result.function_calls ?? [];
          const suppressed = result.suppressed_calls ?? [];
          const confidence =
            typeof result.confidence === "number" ? result.confidence : null;

          if (calls.length === 0 && suppressed.length === 0) {
            onError?.(t("commands.refuse"));
            setStatus(null);
            return;
          }

          const effective = calls.length ? calls : suppressed;
          if (calls.length > 0 && (confidence == null || confidence >= HIGH)) {
            await runCalls(calls);
            return;
          }
          if (
            (calls.length > 0 && confidence != null && confidence >= MID) ||
            suppressed.length > 0
          ) {
            if (
              autoAllowRef.current &&
              !callsIncludeDestructive(effective)
            ) {
              await runCalls(effective);
              return;
            }
            setPending({
              calls: effective,
              reasoning: result.reasoning,
              confidence,
            });
            setStatus(null);
            return;
          }
          onError?.(t("commands.refuse"));
          setStatus(null);
        } catch (e) {
          onError?.(e instanceof Error ? e.message : String(e));
          setStatus(null);
        } finally {
          setBusy(false);
          setPhase("idle");
          busyStartedRef.current = null;
          setElapsedSec(0);
        }
      },
      // runCalls closes over handlers/onClose/t — intentional
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [handlers, onClose, onError, onMessage, t, uiLocale, vaultPath],
    );

    const startListen = useCallback(async () => {
      if (recording || busy) return;
      try {
        resetLive();
        const graph = await startCaptureGraph();
        graphRef.current = graph;
        await attachLive(graph, { enabled: true });
        clearLevelTick();
        levelTimer.current = window.setInterval(() => {
          const g = graphRef.current;
          if (g) setLevel(g.getLevel());
        }, 50);
        setRecording(true);
        setStatus(t("commands.listening"));
      } catch (e) {
        clearLevelTick();
        graphRef.current?.cancel();
        graphRef.current = null;
        onError?.(e instanceof Error ? e.message : String(e));
      }
    }, [attachLive, busy, clearLevelTick, recording, resetLive, onError, t]);

    const stopListenAndSubmit = useCallback(async () => {
      if (cancelListenOnEsc.current) {
        cancelListenOnEsc.current = false;
        return;
      }
      if (!recording && !graphRef.current) return;
      setBusy(true);
      setStatus(t("commands.transcribing"));
      try {
        const live = (liveTranscript || getPartial() || "").trim();
        if (live) setQuery(live);
        const blob = await stopGraphOnly();
        const b64 = blob && blob.size >= 500 ? await blobToBase64(blob) : undefined;
        await submitText(live || queryRef.current, b64);
      } catch (e) {
        onError?.(e instanceof Error ? e.message : String(e));
        setBusy(false);
        setStatus(null);
      }
    }, [
      getPartial,
      liveTranscript,
      onError,
      recording,
      stopGraphOnly,
      submitText,
      t,
    ]);

    useImperativeHandle(
      ref,
      () => ({
        startListen,
        stopListenAndSubmit,
        cancelListen,
      }),
      [startListen, stopListenAndSubmit, cancelListen],
    );

    useEffect(() => {
      if (!autoStartListen) return;
      void startListen();
      // only on mount / when autoStartListen flips on
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [autoStartListen]);

    const toggleMic = async () => {
      if (recording) {
        await stopListenAndSubmit();
        return;
      }
      await startListen();
    };

    return (
      <div
        className="palette-overlay"
        role="presentation"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) {
            cancelListen();
            onClose();
          }
        }}
      >
        <div
          ref={panelRef}
          className="palette-panel command-overlay-panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="command-overlay-title"
          tabIndex={-1}
        >
          <div className="insight-chart-title" id="command-overlay-title">
            {t("commands.title")}
          </div>
          <p className="muted command-overlay-help">{t("commands.help")}</p>
          <form
            className="command-overlay-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy && !recording) void submitText(query);
            }}
          >
            <input
              ref={inputRef}
              className="field palette-input"
              value={query}
              disabled={busy || recording}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("commands.placeholder")}
              spellCheck={false}
              autoComplete="off"
            />
            <div className="command-overlay-actions">
              <button
                type="button"
                className={`btn ${recording ? "btn-danger" : ""}`}
                disabled={busy && !recording}
                onClick={() => void toggleMic()}
                title={recording ? t("commands.stopMic") : t("commands.mic")}
              >
                {recording ? <Square size={16} /> : <Mic size={16} />}
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={busy || recording || !query.trim()}
              >
                {t("commands.run")}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  cancelListen();
                  onClose();
                }}
              >
                {t("common.cancel")}
              </button>
            </div>
          </form>
          {recording && (
            <LiveListenHud
              className="command-live-hud"
              graphRef={graphRef}
              level={level}
              active={recording}
              transcript={liveTranscript}
              pending={livePending}
              status={status}
            />
          )}
          {(busy || status) && !recording && (
            <p
              className={`muted command-overlay-status${busy ? " is-busy" : ""}`}
              role="status"
              aria-live="polite"
            >
              {phase === "think" && busy
                ? t("commands.thinkingElapsed", { seconds: elapsedSec })
                : phase === "install" && busy
                  ? status ?? t("commands.installing")
                  : status}
            </p>
          )}
          {pending && (
            <div className="command-confirm">
              <p className="command-confirm-title">
                {t("commands.confirmTitle")}
              </p>
              {pending.reasoning && (
                <p className="muted">{pending.reasoning}</p>
              )}
              <ul className="command-confirm-list">
                {pending.calls.map((c, i) => (
                  <li key={`${c.name}-${i}`}>
                    <code className="mono">{c.name}</code>
                    <span className="muted">
                      {" "}
                      {JSON.stringify(c.arguments ?? {})}
                    </span>
                  </li>
                ))}
              </ul>
              <label className="command-auto-allow">
                <input
                  type="checkbox"
                  checked={autoAllow}
                  disabled={busy}
                  onChange={(e) => {
                    void persistAutoAllow(e.target.checked);
                  }}
                />
                <span>{t("commands.autoAllow")}</span>
              </label>
              <div className="command-overlay-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={() => {
                    void (async () => {
                      setBusy(true);
                      try {
                        await runCalls(pending.calls);
                      } catch (e) {
                        onError?.(
                          e instanceof Error ? e.message : String(e),
                        );
                      } finally {
                        setBusy(false);
                      }
                    })();
                  }}
                >
                  {t("common.confirm")}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setPending(null)}
                >
                  {t("common.cancel")}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  },
);
