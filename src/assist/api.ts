import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type AssistBackend = "cactus" | "llama";

export type AssistStatus = {
  ready: boolean;
  backend: AssistBackend | string;
  cactusReady: boolean;
  llamaReady: boolean;
  llamaEnabled: boolean;
  modelId: string;
  cactusModelId: string;
  llamaModel: string;
  cactusBundle: string | null;
  llamaModelPath: string | null;
  llamaSidecarPresent: boolean;
  webEnabled: boolean;
  assistDir: string;
};

export type AssistCatalogEntry = {
  id: string;
  backend: AssistBackend | string;
  label: string;
  description: string;
  url?: string | null;
  minBytes?: number | null;
  maxBytes?: number | null;
  /** GGUF models (#73): size, RAM needed, license, fit on this machine. */
  sizeBytes?: number | null;
  minRamGb?: number | null;
  license?: string | null;
  fits?: boolean;
  recommended?: boolean;
};

export type AssistHardware = {
  ramBytes?: number | null;
  ramGb?: number | null;
  appleSilicon: boolean;
  recommendedModel: string;
};

/** This machine's memory and the suggested GGUF model (#73). */
export function assistHardware(): Promise<AssistHardware> {
  return invoke<AssistHardware>("assist_hardware");
}

/** "2.7 GB" / "530 MB". */
export function formatModelSize(bytes?: number | null): string {
  if (!bytes) return "";
  const gb = bytes / 1024 ** 3;
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`;
}

export type AssistChatMessage = {
  role: "system" | "user" | "assistant" | string;
  content: string;
};

export type AssistCompleteResult = {
  text: string;
  backend: string;
  modelId: string;
  webContext?: string | null;
};

export function assistStatus(): Promise<AssistStatus> {
  return invoke<AssistStatus>("assist_status");
}

export function assistCatalog(): Promise<AssistCatalogEntry[]> {
  return invoke<AssistCatalogEntry[]>("assist_catalog");
}

export function ensureAssistCactus(): Promise<AssistStatus> {
  return invoke<AssistStatus>("ensure_assist_cactus");
}

export function ensureAssistLlama(): Promise<AssistStatus> {
  return invoke<AssistStatus>("ensure_assist_llama");
}

export function assistSetPrefs(opts: {
  backend?: AssistBackend | string | null;
  modelId?: string | null;
  webEnabled?: boolean | null;
  llamaEnabled?: boolean | null;
  llamaModel?: string | null;
}): Promise<AssistStatus> {
  return invoke<AssistStatus>("assist_set_prefs", {
    backend: opts.backend ?? null,
    modelId: opts.modelId ?? null,
    webEnabled: opts.webEnabled ?? null,
    llamaEnabled: opts.llamaEnabled ?? null,
    llamaModel: opts.llamaModel ?? null,
  });
}

/** Stop the current Assist generation (llama-server engine), #72. */
export function assistCancel(): Promise<void> {
  return invoke("assist_cancel");
}

export function assistComplete(opts: {
  messages: AssistChatMessage[];
  system?: string | null;
  maxTokens?: number;
  useWeb?: boolean;
}): Promise<AssistCompleteResult> {
  return invoke<AssistCompleteResult>("assist_complete", {
    request: {
      messages: opts.messages,
      system: opts.system ?? null,
      maxTokens: opts.maxTokens ?? null,
      useWeb: opts.useWeb ?? null,
    },
  });
}

export async function onAssistRuntimeProgress(
  handler: (message: string) => void,
): Promise<() => void> {
  const un = await listen<string>("assist-runtime-progress", (ev) => {
    handler(ev.payload);
  });
  return () => {
    void un();
  };
}

export async function onAssistModelProgress(
  handler: (message: string) => void,
): Promise<() => void> {
  const un = await listen<string>("assist-model-progress", (ev) => {
    handler(ev.payload);
  });
  return () => {
    void un();
  };
}

/** Live token deltas while `assist_complete` is running. */
export async function onAssistToken(
  handler: (token: string) => void,
): Promise<() => void> {
  const un = await listen<string>("assist-token", (ev) => {
    handler(ev.payload);
  });
  return () => {
    void un();
  };
}

export const SYSTEM_CHAT =
  "You are a concise helpful assistant inside a local notes app. Prefer short clear answers. When vault context (local notes) is provided, ground answers in those snippets and cite note paths when helpful; do not invent paths or content. When web context is provided, use it and mention uncertainty. Do not invent tool calls or XML.";

export const SYSTEM_SUMMARIZE =
  "Summarize the user's selected note text. Preserve the source language. Prefer short bullets or one short paragraph. Output only the summary.";

export const SYSTEM_GRAMMAR =
  "Fix grammar, spelling, and clarity of the user's selected note text. Preserve meaning and language. Output only the corrected text with no commentary.";
