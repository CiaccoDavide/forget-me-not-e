import { BookMarked, Copy, Globe, Send, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { SearchCorpus } from "../search/types";
import { IconBtn } from "../ui/IconBtn";
import {
  assistComplete,
  assistStatus,
  ensureAssistCactus,
  onAssistModelProgress,
  onAssistRuntimeProgress,
  onAssistToken,
  SYSTEM_CHAT,
  SYSTEM_GRAMMAR,
  SYSTEM_SUMMARIZE,
  type AssistChatMessage,
  type AssistStatus,
} from "./api";
import {
  injectVaultContextIntoMessages,
  retrieveVaultContext,
} from "./vaultContext";

export type AssistSeed =
  | {
      kind: "chat";
      prompt?: string;
    }
  | {
      kind: "summarize" | "grammar";
      selection: string;
    };

export type AssistSelectionActions = {
  replaceSelection: (text: string) => void;
  insertBelow: (text: string) => void;
};

type UiMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  selectionAction?: boolean;
  error?: boolean;
  streaming?: boolean;
};

type Props = {
  onClose: () => void;
  seed?: AssistSeed | null;
  onSeedConsumed?: () => void;
  selectionActions?: AssistSelectionActions | null;
  onError?: (message: string) => void;
  corpus?: SearchCorpus | null;
  activeNotePath?: string | null;
};

let msgSeq = 0;
function nextId() {
  msgSeq += 1;
  return `m${msgSeq}`;
}

export function AssistPanel({
  onClose,
  seed = null,
  onSeedConsumed,
  selectionActions = null,
  onError,
  corpus = null,
  activeNotePath = null,
}: Props) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<AssistStatus | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [useWeb, setUseWeb] = useState(false);
  const [useVault, setUseVault] = useState(true);
  const [vaultHint, setVaultHint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const seedHandled = useRef<string | null>(null);

  const refreshStatus = useCallback(async () => {
    try {
      const s = await assistStatus();
      setStatus(s);
      setUseWeb(s.webEnabled);
    } catch (e) {
      onError?.(e instanceof Error ? e.message : String(e));
    }
  }, [onError]);

  useEffect(() => {
    void refreshStatus();
    let unsub1: (() => void) | undefined;
    let unsub2: (() => void) | undefined;
    void onAssistRuntimeProgress((m) => setProgress(m)).then((u) => {
      unsub1 = u;
    });
    void onAssistModelProgress((m) => setProgress(m)).then((u) => {
      unsub2 = u;
    });
    return () => {
      unsub1?.();
      unsub2?.();
    };
  }, [refreshStatus]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, busy]);

  const runCompletion = useCallback(
    async (
      history: AssistChatMessage[],
      system: string,
      opts?: { selectionAction?: boolean },
    ) => {
      setBusy(true);
      setProgress(null);
      setVaultHint(null);
      const streamId = nextId();
      let gotToken = false;
      let unsubToken: (() => void) | undefined;
      setMessages((prev) => [
        ...prev,
        {
          id: streamId,
          role: "assistant",
          content: "",
          selectionAction: opts?.selectionAction,
          streaming: true,
        },
      ]);
      try {
        let s = status ?? (await assistStatus());
        if (!s.ready) {
          if (s.backend === "llama") {
            throw new Error(t("assist.llamaMissing"));
          }
          setInstalling(true);
          s = await ensureAssistCactus();
          setStatus(s);
          setInstalling(false);
          if (!s.ready) throw new Error(t("assist.modelMissing"));
        }
        let payload = history;
        if (useVault && corpus) {
          const lastUser =
            [...history].reverse().find((m) => m.role === "user")?.content ??
            "";
          const vault = retrieveVaultContext(corpus, lastUser, {
            excludePath: activeNotePath,
          });
          if (vault) {
            payload = injectVaultContextIntoMessages(
              history,
              vault,
            ) as AssistChatMessage[];
            setVaultHint(
              t("assist.vaultSnippets", { count: vault.noteCount }),
            );
          }
        }
        unsubToken = await onAssistToken((token) => {
          gotToken = true;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === streamId
                ? { ...m, content: m.content + token, streaming: true }
                : m,
            ),
          );
        });
        const result = await assistComplete({
          messages: payload,
          system,
          useWeb,
          maxTokens: 512,
        });
        const finalText =
          result.text.trim() ||
          (gotToken
            ? ""
            : t("assist.emptyReply"));
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== streamId) return m;
            const content =
              finalText || m.content.trim() || t("assist.emptyReply");
            return { ...m, content, streaming: false };
          }),
        );
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === streamId
              ? {
                  ...m,
                  content: msg,
                  error: true,
                  streaming: false,
                }
              : m,
          ),
        );
        onError?.(msg);
      } finally {
        unsubToken?.();
        setBusy(false);
        setInstalling(false);
        setProgress(null);
        void refreshStatus();
      }
    },
    [
      activeNotePath,
      corpus,
      onError,
      refreshStatus,
      status,
      t,
      useVault,
      useWeb,
    ],
  );

  useEffect(() => {
    if (!seed) return;
    const key =
      seed.kind === "chat"
        ? `chat:${seed.prompt ?? ""}`
        : `${seed.kind}:${seed.selection.slice(0, 80)}`;
    if (seedHandled.current === key) return;
    seedHandled.current = key;

    if (seed.kind === "summarize" || seed.kind === "grammar") {
      const label =
        seed.kind === "summarize"
          ? t("assist.summarizePrompt")
          : t("assist.grammarPrompt");
      const userContent = `${label}\n\n---\n${seed.selection}\n---`;
      setMessages([
        { id: nextId(), role: "user", content: userContent, selectionAction: true },
      ]);
      void runCompletion(
        [{ role: "user", content: userContent }],
        seed.kind === "summarize" ? SYSTEM_SUMMARIZE : SYSTEM_GRAMMAR,
        { selectionAction: true },
      );
    } else if (seed.kind === "chat" && seed.prompt?.trim()) {
      const prompt = seed.prompt.trim();
      setMessages([{ id: nextId(), role: "user", content: prompt }]);
      void runCompletion([{ role: "user", content: prompt }], SYSTEM_CHAT);
    }
    onSeedConsumed?.();
  }, [seed, onSeedConsumed, runCompletion, t]);

  const send = () => {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    const nextHistory: AssistChatMessage[] = [
      ...messages
        .filter((m) => !m.error)
        .map((m) => ({ role: m.role, content: m.content })),
      { role: "user", content: text },
    ];
    setMessages((prev) => [
      ...prev,
      { id: nextId(), role: "user", content: text },
    ]);
    void runCompletion(nextHistory, SYSTEM_CHAT);
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      onError?.(t("assist.copyFailed"));
    }
  };

  return (
    <div className="assist-panel heading-outline">
      <div className="assist-panel-header">
        <div className="heading-outline-title">
          <Sparkles size={12} aria-hidden /> {t("assist.title")}
        </div>
        <IconBtn icon={X} title={t("common.close")} onClick={onClose} />
      </div>
      <p className="assist-meta muted">
        {status
          ? t("assist.backendBadge", {
              backend: status.backend,
              model: status.modelId.split("/").pop() ?? status.modelId,
            })
          : t("assist.loading")}
      </p>
      {!status?.ready && (
        <button
          type="button"
          className="btn"
          disabled={installing || busy}
          onClick={() => {
            setInstalling(true);
            void ensureAssistCactus()
              .then((s) => setStatus(s))
              .catch((e) =>
                onError?.(e instanceof Error ? e.message : String(e)),
              )
              .finally(() => setInstalling(false));
          }}
        >
          {installing ? t("assist.installing") : t("assist.downloadModel")}
        </button>
      )}
      {progress && <p className="assist-progress muted">{progress}</p>}

      <div className="assist-messages" ref={listRef}>
        {messages.length === 0 && (
          <p className="muted assist-empty">{t("assist.empty")}</p>
        )}
        {messages.map((m) => (
          <div
            key={m.id}
            className={`assist-bubble assist-${m.role}${m.error ? " assist-error" : ""}`}
          >
            <div className="assist-bubble-text">{m.content}</div>
            {m.role === "assistant" && !m.error && !m.streaming && (
              <div className="assist-bubble-actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() => void copyText(m.content)}
                >
                  <Copy size={12} aria-hidden /> {t("assist.copy")}
                </button>
                {m.selectionAction && selectionActions && (
                  <>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => selectionActions.insertBelow(m.content)}
                    >
                      {t("assist.insertBelow")}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() =>
                        selectionActions.replaceSelection(m.content)
                      }
                    >
                      {t("assist.replaceSelection")}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        ))}
        {busy &&
          !messages.some((m) => m.streaming && m.content.length > 0) && (
            <p className="muted assist-thinking">{t("assist.thinking")}</p>
          )}
      </div>

      <div className="assist-composer">
        <div className="assist-composer-toggles">
          <label className="assist-web-toggle">
            <input
              type="checkbox"
              checked={useVault}
              onChange={(e) => setUseVault(e.target.checked)}
            />
            <BookMarked size={12} aria-hidden /> {t("assist.useVault")}
          </label>
          <label className="assist-web-toggle">
            <input
              type="checkbox"
              checked={useWeb}
              onChange={(e) => setUseWeb(e.target.checked)}
            />
            <Globe size={12} aria-hidden /> {t("assist.useWeb")}
          </label>
        </div>
        {vaultHint && (
          <p className="muted assist-vault-hint">{vaultHint}</p>
        )}
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={3}
          placeholder={t("assist.placeholder")}
          disabled={busy}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
        />
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !draft.trim()}
          onClick={send}
        >
          <Send size={14} aria-hidden /> {t("assist.send")}
        </button>
      </div>
    </div>
  );
}
