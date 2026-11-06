import { Mic, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { blobToBase64, startDictationRecorder } from "../dictation/recorder";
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
  COMMAND_KEYWORDS,
  COMMAND_TOOLS,
  executeCommandCalls,
  whistleLanguage,
  type CommandHandlers,
} from "./tools";

const HIGH = 0.7;
const MID = 0.35;

type Props = {
  onClose: () => void;
  handlers: CommandHandlers;
  uiLocale: string;
  vaultPath: string | null;
  onMessage?: (msg: string) => void;
  onError?: (msg: string) => void;
};

export function CommandOverlay({
  onClose,
  handlers,
  uiLocale,
  vaultPath,
  onMessage,
  onError,
}: Props) {
  const { t } = useTranslation();
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<Awaited<
    ReturnType<typeof startDictationRecorder>
  > | null>(null);
  const [pending, setPending] = useState<{
    calls: NeedleFunctionCall[];
    reasoning?: string | null;
    confidence?: number | null;
  } | null>(null);

  useFocusTrap(panelRef, true);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  useEffect(() => {
    let stop: (() => void) | undefined;
    void onNeedleRuntimeProgress((msg) => setStatus(msg)).then((fn) => {
      stop = fn;
    });
    return () => stop?.();
  }, []);

  const runCalls = async (calls: NeedleFunctionCall[]) => {
    const names = await executeCommandCalls(calls, handlers);
    onMessage?.(t("commands.ran", { actions: names.join(", ") }));
    onClose();
  };

  const submitText = async (text: string, audioBase64?: string) => {
    const trimmed = text.trim();
    if (!trimmed && !audioBase64) return;
    setBusy(true);
    setPending(null);
    setStatus(t("commands.thinking"));
    try {
      let statusNow = await needleStatus();
      if (!statusNow.ready) {
        setStatus(t("commands.installing"));
        statusNow = await ensureNeedleRuntime();
        if (!statusNow.ready) {
          throw new Error(t("commands.runtimeMissing"));
        }
      }
      setStatus(t("commands.thinking"));
      const result = await needleComplete({
        tools: COMMAND_TOOLS,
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
      if (
        calls.length > 0 &&
        (confidence == null || confidence >= HIGH)
      ) {
        await runCalls(calls);
        return;
      }
      if (
        (calls.length > 0 && confidence != null && confidence >= MID) ||
        suppressed.length > 0
      ) {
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
    }
  };

  const toggleMic = async () => {
    if (recording) {
      setRecording(false);
      setBusy(true);
      setStatus(t("commands.transcribing"));
      try {
        const rec = recorderRef.current;
        recorderRef.current = null;
        if (!rec) return;
        const blob = await rec.stop();
        const b64 = await blobToBase64(blob);
        await submitText(query, b64);
      } catch (e) {
        onError?.(e instanceof Error ? e.message : String(e));
        setBusy(false);
        setStatus(null);
      }
      return;
    }
    try {
      recorderRef.current = await startDictationRecorder();
      setRecording(true);
      setStatus(t("commands.listening"));
    } catch (e) {
      onError?.(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div
      className="palette-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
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
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              {t("common.cancel")}
            </button>
          </div>
        </form>
        {status && (
          <p className="muted command-overlay-status" role="status">
            {status}
          </p>
        )}
        {pending && (
          <div className="command-confirm">
            <p className="command-confirm-title">{t("commands.confirmTitle")}</p>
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
}
