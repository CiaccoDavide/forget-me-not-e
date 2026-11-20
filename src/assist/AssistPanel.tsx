import {
  BookMarked,
  Copy,
  Globe,
  History,
  Plus,
  Send,
  Square,
  Sparkles,
  X,
} from "lucide-react";
import { profileRead } from "../profile/api";
import { parseProfile, profilePromptBlock } from "../profile/profile";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { SearchCorpus } from "../search/types";
import { IconBtn } from "../ui/IconBtn";
import { ProgressBar } from "../ui/ProgressBar";
import { parseDownloadProgress } from "../ui/parseDownloadProgress";
import {
  archiveAssistCurrent,
  clearAssistNoteMemory,
  listAssistThreads,
  readAssistCurrent,
  readAssistNoteMemory,
  readAssistThread,
  readSettings,
  writeAssistCurrent,
  writeAssistNoteMemory,
} from "../vault/api";
import type { AssistThread, AssistThreadSummary } from "../vault/types";
import { getAppConfig } from "../app/config";
import { currentPlatform } from "../app/platform";
import { workspaceConfirm } from "../app/downloadGuard";
import {
  heavyRecipeNeedsConfirm,
  powerStopReason,
  readPowerState,
  type PowerStopReason,
} from "./powerGuard";
import { assistBudgets, retryHistory } from "./phoneAssist";
import {
  assistCancel,
  assistComplete,
  assistUnload,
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
  ASSIST_ACTIONS_SYSTEM_ADDENDUM,
  appendAssistActionLog,
  executeAssistActions,
  parseAssistActionsFence,
  type AssistActionHandlers,
  type AssistActionProposal,
} from "./actions";
import { lineDiff } from "./lineDiff";
import { CardDraftPicker } from "./CardDraftPicker";
import type { CardDraft } from "./cardDrafts";
import {
  formatMemoryInject,
  MEMORY_CAP_BYTES,
  truncateMemory,
  utf8ByteLength,
} from "./noteMemory";
import { semanticIndexQuery } from "./semanticIndex";
import {
  injectVaultContextIntoMessages,
  retrieveVaultContext,
} from "./vaultContext";
import "../commands/commands.css";

export type AssistSeed =
  | {
      kind: "chat";
      prompt?: string;
    }
  | {
      kind: "summarize" | "grammar";
      selection: string;
    }
  | {
      kind: "recipe";
      title: string;
      prompt: string;
      body: string;
      selectionAction?: boolean;
      /** Flashcards recipe: fronts already in the note, to skip duplicates (#112). */
      cardFronts?: string[];
      /** Long recipe: on phones it can wait for a charger (#187). */
      heavy?: boolean;
    };

export type AssistSelectionActions = {
  replaceSelection: (text: string) => void;
  insertBelow: (text: string) => void;
  /** Append accepted flashcard drafts to the open note (#112). */
  appendCards?: (cards: CardDraft[]) => void;
};

type UiMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  selectionAction?: boolean;
  /** Source text for line-diff Replace gate (live session only). */
  diffOriginal?: string;
  error?: boolean;
  streaming?: boolean;
  /** Shown under the reply, never sent to the model (#75). */
  note?: string;
  /** Reply was cancelled before it finished (partial text). */
  stopped?: boolean;
  /** Reply holds flashcard drafts; value = fronts the note already has (#112). */
  cardFronts?: string[];
};

type Props = {
  onClose: () => void;
  seed?: AssistSeed | null;
  onSeedConsumed?: () => void;
  selectionActions?: AssistSelectionActions | null;
  onError?: (message: string) => void;
  onMessage?: (message: string) => void;
  corpus?: SearchCorpus | null;
  activeNotePath?: string | null;
  /** Vault mutation handlers; required for Assist actions when enabled. */
  actionHandlers?: AssistActionHandlers | null;
};

let msgSeq = 0;
function nextId() {
  msgSeq += 1;
  return `m${msgSeq}`;
}

function toPersistMessages(messages: UiMessage[]) {
  return messages
    .filter((m) => !m.error && !m.streaming)
    .map((m) => ({
      role: m.role,
      content: m.content,
      selectionAction: m.selectionAction ? true : undefined,
    }));
}

function fromPersistMessages(
  messages: AssistThread["messages"],
): UiMessage[] {
  return messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({
      id: nextId(),
      role: m.role as "user" | "assistant",
      content: m.content,
      selectionAction: m.selectionAction === true,
    }));
}

function buildThread(
  messages: UiMessage[],
  draft: string,
  useWeb: boolean,
  useVault: boolean,
): AssistThread {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    useWeb,
    useVault,
    draft,
    messages: toPersistMessages(messages),
  };
}

export function AssistPanel({
  onClose,
  seed = null,
  onSeedConsumed,
  selectionActions = null,
  onError,
  onMessage,
  corpus = null,
  activeNotePath = null,
  actionHandlers = null,
}: Props) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<AssistStatus | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [useWeb, setUseWeb] = useState(false);
  const [useVault, setUseVault] = useState(true);
  const [vaultHint, setVaultHint] = useState<string | null>(null);
  const [actionsEnabled, setActionsEnabled] = useState(false);
  const [pendingActions, setPendingActions] =
    useState<AssistActionProposal | null>(null);
  const [actionsBusy, setActionsBusy] = useState(false);
  /** Last message is a user turn with no assistant reply (crash mid-answer) (#91). */
  const [interruptedReply, setInterruptedReply] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  busyRef.current = busy;
  /** Why Android stopped the reply (#148 background, #187 heat / battery), to offer Retry. */
  const stopReasonRef = useRef<"background" | PowerStopReason | null>(null);
  const [interruptReason, setInterruptReason] = useState<"background" | PowerStopReason | null>(null);
  const budgets = useMemo(() => assistBudgets(currentPlatform()), []);

  // Android: never hold the model (or keep generating) while the app is
  // hidden; the partial reply stays and Retry resends the turn (#148).
  useEffect(() => {
    if (currentPlatform() !== "android") return;
    const onVisibility = () => {
      if (!document.hidden) return;
      if (busyRef.current) {
        stopReasonRef.current = "background";
        void assistCancel().catch(() => undefined);
      }
      void assistUnload().catch(() => undefined);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // Android: stop cleanly when the phone runs hot or the battery is low
  // (#187), checked as a reply starts and every few seconds while it runs.
  // The partial reply stays and Retry resends the turn.
  useEffect(() => {
    if (!busy || currentPlatform() !== "android") return;
    const check = () => {
      if (stopReasonRef.current) return;
      const reason = powerStopReason(readPowerState());
      if (!reason) return;
      stopReasonRef.current = reason;
      void assistCancel().catch(() => undefined);
    };
    check();
    const id = window.setInterval(check, 3000);
    return () => window.clearInterval(id);
  }, [busy]);
  const [progress, setProgress] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [awaitingFirstToken, setAwaitingFirstToken] = useState(false);
  const busyStartedRef = useRef<number | null>(null);
  const [installing, setInstalling] = useState(false);
  const [persistEnabled, setPersistEnabled] = useState(true);
  const [hydrated, setHydrated] = useState(false);
  const [threads, setThreads] = useState<AssistThreadSummary[]>([]);
  const [threadMenuOpen, setThreadMenuOpen] = useState(false);
  const [reviewedIds, setReviewedIds] = useState<Set<string>>(() => new Set());
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [memoryDraft, setMemoryDraft] = useState("");
  const [memoryTruncated, setMemoryTruncated] = useState(false);
  const [memoryLoadedPath, setMemoryLoadedPath] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const seedHandled = useRef<string | null>(null);
  const persistEnabledRef = useRef(true);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const memorySaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const memoryDraftRef = useRef("");
  memoryDraftRef.current = memoryDraft;

  const memoryBytes = useMemo(
    () => utf8ByteLength(memoryDraft),
    [memoryDraft],
  );

  const persistMemory = useCallback(
    async (path: string, text: string) => {
      const { text: capped, truncated } = truncateMemory(text);
      if (truncated) setMemoryTruncated(true);
      if (capped !== text) setMemoryDraft(capped);
      try {
        if (!capped.trim()) {
          await clearAssistNoteMemory(path);
        } else {
          await writeAssistNoteMemory(path, capped);
        }
      } catch (e) {
        onError?.(e instanceof Error ? e.message : String(e));
      }
    },
    [onError],
  );

  useEffect(() => {
    if (!activeNotePath) {
      setMemoryDraft("");
      setMemoryLoadedPath(null);
      setMemoryTruncated(false);
      return;
    }
    let cancelled = false;
    void readAssistNoteMemory(activeNotePath)
      .then((text) => {
        if (cancelled) return;
        setMemoryDraft(text);
        setMemoryLoadedPath(activeNotePath);
        setMemoryTruncated(false);
      })
      .catch(() => {
        if (cancelled) return;
        setMemoryDraft("");
        setMemoryLoadedPath(activeNotePath);
      });
    return () => {
      cancelled = true;
    };
  }, [activeNotePath]);

  useEffect(() => {
    if (!activeNotePath || memoryLoadedPath !== activeNotePath) return;
    if (memorySaveTimer.current) clearTimeout(memorySaveTimer.current);
    memorySaveTimer.current = setTimeout(() => {
      void persistMemory(activeNotePath, memoryDraftRef.current);
    }, 400);
    return () => {
      if (memorySaveTimer.current) clearTimeout(memorySaveTimer.current);
    };
  }, [memoryDraft, activeNotePath, memoryLoadedPath, persistMemory]);

  const markReviewed = useCallback((id: string) => {
    setReviewedIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const discardProposal = useCallback((id: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== id));
    setReviewedIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const s = await assistStatus();
      setStatus(s);
      return s;
    } catch (e) {
      onError?.(e instanceof Error ? e.message : String(e));
      return null;
    }
  }, [onError]);

  const refreshThreads = useCallback(async () => {
    if (!persistEnabledRef.current) {
      setThreads([]);
      return;
    }
    try {
      setThreads(await listAssistThreads(30));
    } catch {
      setThreads([]);
    }
  }, []);

  const flushSave = useCallback(
    async (
      nextMessages: UiMessage[],
      nextDraft: string,
      nextUseWeb: boolean,
      nextUseVault: boolean,
    ) => {
      if (!persistEnabledRef.current || !hydrated) return;
      try {
        await writeAssistCurrent(
          buildThread(nextMessages, nextDraft, nextUseWeb, nextUseVault),
        );
      } catch (e) {
        onError?.(e instanceof Error ? e.message : String(e));
      }
    },
    [hydrated, onError],
  );

  const applyThread = useCallback((thread: AssistThread) => {
    const next = fromPersistMessages(thread.messages ?? []);
    setMessages(next);
    setDraft(thread.draft ?? "");
    setUseWeb(thread.useWeb === true);
    setUseVault(thread.useVault !== false);
    setVaultHint(null);
    const last = next[next.length - 1];
    setInterruptedReply(Boolean(last && last.role === "user"));
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const s = await refreshStatus();
      let persist: boolean;
      try {
        const settings = await readSettings();
        persist = settings.assistPersistConversations !== false;
      } catch {
        persist = true;
      }
      if (cancelled) return;
      persistEnabledRef.current = persist;
      setPersistEnabled(persist);
      try {
        const cfg = await getAppConfig();
        if (!cancelled) setActionsEnabled(cfg.assistActionsEnabled === true);
      } catch {
        if (!cancelled) setActionsEnabled(false);
      }

      let restored = false;
      if (persist) {
        try {
          const current = await readAssistCurrent();
          if (cancelled) return;
          if (current) {
            applyThread(current);
            restored = true;
          }
          await refreshThreads();
        } catch (e) {
          onError?.(e instanceof Error ? e.message : String(e));
        }
      }
      if (!restored && s) {
        setUseWeb(s.webEnabled);
      }
      if (!cancelled) setHydrated(true);
    })();
    let unsub1: (() => void) | undefined;
    let unsub2: (() => void) | undefined;
    void onAssistRuntimeProgress((m) => {
      if (/^Still running/i.test(m)) return;
      setProgress(m);
    }).then((u) => {
      unsub1 = u;
    });
    void onAssistModelProgress((m) => setProgress(m)).then((u) => {
      unsub2 = u;
    });
    return () => {
      cancelled = true;
      unsub1?.();
      unsub2?.();
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [applyThread, onError, refreshStatus, refreshThreads]);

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

  useEffect(() => {
    if (!persistEnabled || !hydrated) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void flushSave(messages, draft, useWeb, useVault);
    }, 400);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [
    messages,
    draft,
    useWeb,
    useVault,
    persistEnabled,
    hydrated,
    flushSave,
  ]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, busy]);

  const runCompletion = useCallback(
    async (
      history: AssistChatMessage[],
      system: string,
      opts?: { selectionAction?: boolean; diffOriginal?: string; cardFronts?: string[] },
    ) => {
      setBusy(true);
      busyStartedRef.current = Date.now();
      setElapsedSec(0);
      setAwaitingFirstToken(true);
      setProgress(t("assist.thinking"));
      setVaultHint(null);
      setPendingActions(null);
      const streamId = nextId();
      let gotToken = false;
      let unsubToken: (() => void) | undefined;
      let latestMessages: UiMessage[] = [];
      let pendingTokens = "";
      let flushScheduled = false;
      let lastFlush = 0;
      const flushTokens = () => {
        flushScheduled = false;
        if (!pendingTokens) return;
        const chunk = pendingTokens;
        pendingTokens = "";
        lastFlush = Date.now();
        setMessages((prev) => {
          latestMessages = prev.map((m) =>
            m.id === streamId
              ? { ...m, content: m.content + chunk, streaming: true }
              : m,
          );
          return latestMessages;
        });
      };
      const scheduleFlush = () => {
        if (flushScheduled) return;
        flushScheduled = true;
        const since = Date.now() - lastFlush;
        if (since >= 50) {
          requestAnimationFrame(flushTokens);
        } else {
          window.setTimeout(() => requestAnimationFrame(flushTokens), 50 - since);
        }
      };
      setMessages((prev) => {
        latestMessages = [
          ...prev,
          {
            id: streamId,
            role: "assistant",
            content: "",
            selectionAction: opts?.selectionAction,
            diffOriginal: opts?.diffOriginal,
            cardFronts: opts?.cardFronts,
            streaming: true,
          },
        ];
        return latestMessages;
      });
      try {
        let s = status ?? (await assistStatus());
        if (!s.ready) {
          if (s.backend === "llama") {
            throw new Error(t("assist.llamaMissing"));
          }
          setInstalling(true);
          setProgress(t("assist.installing"));
          s = await ensureAssistCactus();
          setStatus(s);
          setInstalling(false);
          if (!s.ready) throw new Error(t("assist.modelMissing"));
        }
        let payload = history;
        if (useVault && corpus) {
          setProgress(t("assist.searchingVault"));
          await Promise.resolve();
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => resolve()),
          );
          const lastUser =
            [...history].reverse().find((m) => m.role === "user")?.content ??
            "";
          // Semantic hits when the opt-in index is on (#110); [] otherwise.
          const semanticHits = await semanticIndexQuery(lastUser, {
            excludePath: activeNotePath,
          }).catch(() => []);
          const vault = retrieveVaultContext(corpus, lastUser, {
            excludePath: activeNotePath,
            semanticHits,
            charBudget: budgets.vaultChars,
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
        setProgress(t("assist.loadingModel"));
        unsubToken = await onAssistToken((token) => {
          if (!gotToken) {
            gotToken = true;
            setAwaitingFirstToken(false);
            setProgress(null);
          }
          pendingTokens += token;
          scheduleFlush();
        });
        const memoryBlock = formatMemoryInject(memoryDraftRef.current);
        let systemWithMemory = memoryBlock
          ? `${system}\n\n${memoryBlock}`
          : system;
        // The user's profile (#78), size-capped; part of the pinned system
        // prompt, so history trimming never drops it (#75).
        const profileBlock = await profileRead()
          .then((text) => profilePromptBlock(parseProfile(text), budgets.profileChars))
          .catch(() => "");
        if (profileBlock) systemWithMemory = `${systemWithMemory}\n\n${profileBlock}`;
        if (actionsEnabled && actionHandlers) {
          systemWithMemory = `${systemWithMemory}\n\n${ASSIST_ACTIONS_SYSTEM_ADDENDUM}`;
        }
        if (!gotToken) setProgress(t("assist.thinking"));
        const result = await assistComplete({
          messages: payload,
          system: systemWithMemory,
          useWeb,
          maxTokens: actionsEnabled ? 768 : 512,
        });
        if (pendingTokens) flushTokens();
        let rawText =
          result.text.trim() ||
          (gotToken
            ? latestMessages.find((m) => m.id === streamId)?.content.trim() ??
              ""
            : "");
        if (!rawText) rawText = t("assist.emptyReply");
        let displayText = rawText;
        let proposal: AssistActionProposal | null = null;
        if (actionsEnabled && actionHandlers) {
          const parsed = parseAssistActionsFence(rawText);
          displayText = parsed.displayText || t("assist.emptyReply");
          proposal = parsed.proposal;
        }
        setMessages((prev) => {
          latestMessages = prev.map((m) => {
            if (m.id !== streamId) return m;
            const reason = stopReasonRef.current;
            const notes = [
              result.trimmed ? t("assist.trimmedNote") : "",
              result.cancelled
                ? reason === "thermal"
                  ? t("assist.stoppedThermal")
                  : reason === "battery"
                    ? t("assist.stoppedBattery")
                    : t("assist.stoppedNote")
                : "",
            ].filter(Boolean);
            return {
              ...m,
              content: displayText,
              streaming: false,
              stopped: result.cancelled || undefined,
              note: notes.length ? notes.join(" ") : undefined,
            };
          });
          return latestMessages;
        });
        if (result.cancelled && stopReasonRef.current) {
          setInterruptReason(stopReasonRef.current);
          setInterruptedReply(true);
        }
        stopReasonRef.current = null;
        if (proposal) setPendingActions(proposal);
      } catch (e) {
        if (pendingTokens) flushTokens();
        const msg = e instanceof Error ? e.message : String(e);
        setMessages((prev) => {
          latestMessages = prev.map((m) =>
            m.id === streamId
              ? {
                  ...m,
                  content: msg,
                  error: true,
                  streaming: false,
                }
              : m,
          );
          return latestMessages;
        });
        onError?.(msg);
      } finally {
        unsubToken?.();
        setBusy(false);
        setInstalling(false);
        setProgress(null);
        setAwaitingFirstToken(false);
        busyStartedRef.current = null;
        setElapsedSec(0);
        void refreshStatus();
        void flushSave(latestMessages, draft, useWeb, useVault);
      }
    },
    [
      actionHandlers,
      actionsEnabled,
      activeNotePath,
      budgets,
      corpus,
      draft,
      flushSave,
      onError,
      refreshStatus,
      status,
      t,
      useVault,
      useWeb,
    ],
  );

  const confirmPendingActions = useCallback(async () => {
    if (!pendingActions || !actionHandlers || actionsBusy) return;
    setActionsBusy(true);
    try {
      const names = await executeAssistActions(
        pendingActions.actions,
        actionHandlers,
      );
      for (const call of pendingActions.actions) {
        void appendAssistActionLog({
          tool: call.name,
          ok: true,
          argsSummary: JSON.stringify(call.arguments).slice(0, 200),
        });
      }
      onMessage?.(
        t("assist.actionsRan", { actions: names.join(", ") }),
      );
      setPendingActions(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      void appendAssistActionLog({
        tool: pendingActions.actions[0]?.name ?? "unknown",
        ok: false,
        error: msg,
      });
      onError?.(msg);
    } finally {
      setActionsBusy(false);
    }
  }, [actionHandlers, actionsBusy, onError, onMessage, pendingActions, t]);

  useEffect(() => {
    if (!seed || !hydrated) return;
    const key =
      seed.kind === "chat"
        ? `chat:${seed.prompt ?? ""}`
        : seed.kind === "recipe"
          ? `recipe:${seed.title}:${seed.prompt.slice(0, 40)}:${seed.body.slice(0, 40)}`
          : `${seed.kind}:${seed.selection.slice(0, 80)}`;
    if (seedHandled.current === key) return;
    seedHandled.current = key;

    if (seed.kind === "summarize" || seed.kind === "grammar") {
      const label =
        seed.kind === "summarize"
          ? t("assist.summarizePrompt")
          : t("assist.grammarPrompt");
      const userContent = `${label}\n\n---\n${seed.selection}\n---`;
      setReviewedIds(new Set());
      setMessages([
        {
          id: nextId(),
          role: "user",
          content: userContent,
          selectionAction: true,
        },
      ]);
      void runCompletion(
        [{ role: "user", content: userContent }],
        seed.kind === "summarize" ? SYSTEM_SUMMARIZE : SYSTEM_GRAMMAR,
        { selectionAction: true, diffOriginal: seed.selection },
      );
    } else if (seed.kind === "recipe") {
      const run = () => {
        const prompt = seed.prompt.trim() || seed.title.trim();
        const body = seed.body.trim();
        const userContent = body
          ? `${prompt}\n\n---\n${body}\n---`
          : prompt;
        const selectionAction = seed.selectionAction === true;
        setReviewedIds(new Set());
        setMessages([
          {
            id: nextId(),
            role: "user",
            content: userContent,
            selectionAction: selectionAction || undefined,
          },
        ]);
        void runCompletion(
          [{ role: "user", content: userContent }],
          SYSTEM_CHAT,
          seed.cardFronts
            ? { cardFronts: seed.cardFronts }
            : selectionAction
              ? { selectionAction: true, diffOriginal: body || undefined }
              : undefined,
        );
      };
      // Phones: a heavy recipe on battery asks first when the user wants
      // long recipes only while charging (#187).
      if (seed.heavy && currentPlatform() === "android") {
        const title = seed.title;
        void (async () => {
          const cfg = await getAppConfig().catch(() => null);
          const power = readPowerState();
          const ask = heavyRecipeNeedsConfirm({
            heavy: true,
            chargingOnly: cfg?.heavyRecipesChargingOnly === true,
            charging: power ? power.charging : null,
          });
          if (
            ask &&
            !(await workspaceConfirm(t("assist.heavyRecipeConfirm", { title }), {
              title: t("assist.heavyRecipeTitle"),
              confirmLabel: t("assist.heavyRecipeRun"),
              cancelLabel: t("common.cancel"),
            }))
          ) {
            seedHandled.current = null; // let the same recipe run next time
            return;
          }
          run();
        })();
      } else {
        run();
      }
    } else if (seed.kind === "chat" && seed.prompt?.trim()) {
      const prompt = seed.prompt.trim();
      setMessages([{ id: nextId(), role: "user", content: prompt }]);
      void runCompletion([{ role: "user", content: prompt }], SYSTEM_CHAT);
    }
    onSeedConsumed?.();
  }, [seed, onSeedConsumed, runCompletion, t, hydrated]);

  const send = () => {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    setInterruptedReply(false);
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

  const retryInterrupted = () => {
    if (busy || !interruptedReply) return;
    const history = retryHistory(messages);
    if (!history) return;
    // Drop a partial reply stopped by backgrounding before asking again.
    const last = messages[messages.length - 1];
    if (last?.role === "assistant" && last.stopped) {
      setMessages((prev) => prev.slice(0, -1));
    }
    setInterruptedReply(false);
    void runCompletion(history as AssistChatMessage[], SYSTEM_CHAT);
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      onError?.(t("assist.copyFailed"));
    }
  };

  const newChat = async () => {
    if (busy) return;
    try {
      if (persistEnabled) {
        await flushSave(messages, draft, useWeb, useVault);
        await archiveAssistCurrent();
        await refreshThreads();
      }
      setMessages([]);
      setDraft("");
      setVaultHint(null);
      setInterruptedReply(false);
      setThreadMenuOpen(false);
    } catch (e) {
      onError?.(e instanceof Error ? e.message : String(e));
    }
  };

  const resumeThread = async (id: string) => {
    if (busy || !persistEnabled) return;
    try {
      await flushSave(messages, draft, useWeb, useVault);
      await archiveAssistCurrent();
      const thread = await readAssistThread(id);
      applyThread(thread);
      await writeAssistCurrent({
        version: 1,
        updatedAt: new Date().toISOString(),
        title: thread.title ?? undefined,
        useWeb: thread.useWeb === true,
        useVault: thread.useVault !== false,
        draft: thread.draft ?? "",
        messages: (thread.messages ?? []).map((m) => ({
          role: m.role,
          content: m.content,
          selectionAction: m.selectionAction ? true : undefined,
        })),
      });
      await refreshThreads();
      setThreadMenuOpen(false);
    } catch (e) {
      onError?.(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="assist-panel heading-outline">
      <div className="assist-panel-header">
        <div className="heading-outline-title">
          <Sparkles size={12} aria-hidden /> {t("assist.title")}
        </div>
        <div className="assist-panel-actions">
          {persistEnabled && (
            <>
              <IconBtn
                icon={Plus}
                title={t("assist.newChat")}
                onClick={() => void newChat()}
                disabled={busy}
              />
              <div className="assist-threads-wrap">
                <IconBtn
                  icon={History}
                  title={t("assist.threads")}
                  onClick={() => {
                    setThreadMenuOpen((o) => !o);
                    void refreshThreads();
                  }}
                  disabled={busy}
                />
                {threadMenuOpen && (
                  <div className="assist-threads-menu">
                    {threads.length === 0 ? (
                      <p className="muted">{t("assist.noThreads")}</p>
                    ) : (
                      threads.map((th) => (
                        <button
                          key={th.id}
                          type="button"
                          className="assist-threads-item"
                          onClick={() => void resumeThread(th.id)}
                        >
                          <span className="assist-threads-title">
                            {th.title || t("assist.threads")}
                          </span>
                          <span className="muted assist-threads-meta">
                            {th.messageCount}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </>
          )}
          <IconBtn icon={X} title={t("common.close")} onClick={onClose} />
        </div>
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
      {progress &&
        !(
          busy &&
          !messages.some((m) => m.streaming && m.content.length > 0)
        ) &&
        (installing || parseDownloadProgress(progress)?.ratio != null || /download|MB|%/i.test(progress) ? (
          <ProgressBar className="assist-progress" label={progress} />
        ) : (
          <p className="assist-progress muted">{progress}</p>
        ))}

      <div className="assist-memory">
        <button
          type="button"
          className="assist-memory-toggle"
          onClick={() => setMemoryOpen((o) => !o)}
          aria-expanded={memoryOpen}
        >
          <BookMarked size={12} aria-hidden /> {t("assist.memoryTitle")}
          <span className="muted assist-memory-meta">
            {activeNotePath
              ? t("assist.memoryBytes", {
                  used: memoryBytes,
                  max: MEMORY_CAP_BYTES,
                })
              : t("assist.memoryEmptyNote")}
          </span>
        </button>
        {memoryOpen && (
          <div className="assist-memory-body">
            {!activeNotePath ? (
              <p className="muted assist-memory-hint">
                {t("assist.memoryEmptyNote")}
              </p>
            ) : (
              <>
                <p className="muted assist-memory-hint">
                  {t("assist.memoryHelp")}
                </p>
                <textarea
                  className="assist-memory-input"
                  value={memoryDraft}
                  rows={4}
                  disabled={busy}
                  placeholder={t("assist.memoryHelp")}
                  onChange={(e) => {
                    const next = e.target.value;
                    const { text, truncated } = truncateMemory(next);
                    setMemoryDraft(text);
                    setMemoryTruncated(truncated);
                  }}
                  onBlur={() => {
                    if (activeNotePath) {
                      void persistMemory(activeNotePath, memoryDraft);
                    }
                  }}
                />
                {memoryTruncated && (
                  <p className="assist-memory-warn muted">
                    {t("assist.memoryTruncated")}
                  </p>
                )}
                <div className="assist-memory-actions">
                  <button
                    type="button"
                    className="btn"
                    disabled={busy || !memoryDraft.trim()}
                    onClick={() => {
                      setMemoryDraft("");
                      setMemoryTruncated(false);
                      if (activeNotePath) {
                        void clearAssistNoteMemory(activeNotePath).catch((e) =>
                          onError?.(
                            e instanceof Error ? e.message : String(e),
                          ),
                        );
                      }
                    }}
                  >
                    {t("assist.memoryClear")}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      <div className="assist-messages" ref={listRef}>
        {messages.length === 0 && (
          <p className="muted assist-empty">{t("assist.empty")}</p>
        )}
        {interruptedReply && !busy && (
          <div className="assist-interrupted" role="status">
            <p className="muted">
              {!messages[messages.length - 1]?.stopped
                ? t("assist.noReplyInterrupted")
                : interruptReason === "thermal"
                  ? t("assist.stoppedThermal")
                  : interruptReason === "battery"
                    ? t("assist.stoppedBattery")
                    : t("assist.stoppedInBackground")}
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={retryInterrupted}
            >
              {t("assist.retry")}
            </button>
          </div>
        )}
        {messages.map((m) => (
          <div
            key={m.id}
            className={`assist-bubble assist-${m.role}${m.error ? " assist-error" : ""}`}
          >
            <div className="assist-bubble-text">{m.content}</div>
            {m.note && <div className="assist-bubble-note muted">{m.note}</div>}
            {m.role === "assistant" && !m.error && !m.streaming && m.cardFronts && (
              <CardDraftPicker
                reply={m.content}
                existingFronts={m.cardFronts}
                onInsert={selectionActions?.appendCards}
              />
            )}
            {m.role === "assistant" &&
              !m.error &&
              !m.streaming &&
              m.selectionAction &&
              m.diffOriginal != null && (
                <AssistDiffBlock
                  messageId={m.id}
                  original={m.diffOriginal}
                  proposed={m.content}
                  reviewed={reviewedIds.has(m.id)}
                  onReviewed={() => markReviewed(m.id)}
                />
              )}
            {m.role === "assistant" && !m.error && !m.streaming && (
              <div className="assist-bubble-actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() => void copyText(m.content)}
                >
                  <Copy size={12} aria-hidden /> {t("assist.copy")}
                </button>
                {m.selectionAction &&
                  m.diffOriginal != null &&
                  selectionActions && (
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
                      disabled={!reviewedIds.has(m.id)}
                      title={
                        reviewedIds.has(m.id)
                          ? undefined
                          : t("assist.replaceNeedsReview")
                      }
                      onClick={() => {
                        if (!reviewedIds.has(m.id)) return;
                        selectionActions.replaceSelection(m.content);
                      }}
                    >
                      {t("assist.replaceSelection")}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => discardProposal(m.id)}
                    >
                      {t("assist.discardProposal")}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        ))}
        {busy &&
          !messages.some((m) => m.streaming && m.content.length > 0) && (
            <div className="assist-thinking" role="status" aria-live="polite">
              <p className="muted">
                {progress ?? t("assist.thinking")}
              </p>
              {awaitingFirstToken && (
                <p className="muted assist-thinking-elapsed">
                  {t("assist.thinkingElapsed", { seconds: elapsedSec })}
                </p>
              )}
            </div>
          )}
      </div>

      {pendingActions && (
        <div className="command-confirm assist-actions-confirm">
          <p className="command-confirm-title">{t("assist.actionsConfirmTitle")}</p>
          {pendingActions.reasoning && (
            <p className="muted">{pendingActions.reasoning}</p>
          )}
          <ul className="command-confirm-list">
            {pendingActions.actions.map((c, i) => (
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
              disabled={actionsBusy || busy}
              onClick={() => void confirmPendingActions()}
            >
              {t("common.confirm")}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={actionsBusy}
              onClick={() => setPendingActions(null)}
            >
              {t("common.cancel")}
            </button>
          </div>
        </div>
      )}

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
        {busy ? (
          // Stops the running generation; the partial reply is kept (#72).
          <button type="button" className="btn" onClick={() => void assistCancel()}>
            <Square size={14} aria-hidden /> {t("assist.stop")}
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            disabled={!draft.trim()}
            onClick={send}
          >
            <Send size={14} aria-hidden /> {t("assist.send")}
          </button>
        )}
      </div>
    </div>
  );
}

function AssistDiffBlock({
  messageId,
  original,
  proposed,
  reviewed,
  onReviewed,
}: {
  messageId: string;
  original: string;
  proposed: string;
  reviewed: boolean;
  onReviewed: () => void;
}) {
  const { t } = useTranslation();
  const { lines, truncated } = useMemo(
    () => lineDiff(original, proposed),
    [original, proposed],
  );

  return (
    <div
      className={`assist-diff${reviewed ? " assist-diff-reviewed" : ""}`}
      tabIndex={0}
      role="region"
      aria-label={t("assist.diffTitle")}
      onFocus={onReviewed}
      onClick={onReviewed}
      data-message-id={messageId}
    >
      <div className="assist-diff-label muted">{t("assist.diffTitle")}</div>
      {truncated && (
        <p className="assist-diff-truncated muted">{t("assist.diffTruncated")}</p>
      )}
      <pre className="assist-diff-body">
        {lines.map((line, i) => (
          <div
            key={`${line.type}-${i}`}
            className={`assist-diff-line assist-diff-${line.type}`}
            aria-label={
              line.type === "add"
                ? t("assist.diffAdd")
                : line.type === "del"
                  ? t("assist.diffDel")
                  : undefined
            }
          >
            <span className="assist-diff-marker" aria-hidden>
              {line.type === "add" ? "+" : line.type === "del" ? "−" : " "}
            </span>
            <span className="assist-diff-text">{line.text || " "}</span>
          </div>
        ))}
      </pre>
    </div>
  );
}
