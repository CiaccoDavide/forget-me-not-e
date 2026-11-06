import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type NeedleStatus = {
  ready: boolean;
  needlePresent: boolean;
  whistlePresent: boolean;
  runtimeDir: string;
  pythonPresent: boolean;
};

export type NeedleFunctionCall = {
  name: string;
  arguments: Record<string, unknown>;
};

export type NeedleCompleteResult = {
  type?: string;
  success?: boolean;
  function_calls?: NeedleFunctionCall[];
  suppressed_calls?: NeedleFunctionCall[];
  reasoning?: string | null;
  confidence?: number | null;
  audio_text?: string | null;
  error?: string | null;
};

export function needleStatus(): Promise<NeedleStatus> {
  return invoke<NeedleStatus>("needle_status");
}

export function ensureNeedleRuntime(): Promise<NeedleStatus> {
  return invoke<NeedleStatus>("ensure_needle_runtime");
}

export function needleTranscribe(opts: {
  audioBase64: string;
  language?: string | null;
  keywords?: string[];
}): Promise<{ text?: string; language?: string }> {
  return invoke("needle_transcribe", {
    audioBase64: opts.audioBase64,
    language: opts.language ?? null,
    keywords: opts.keywords ?? null,
  });
}

export function needleComplete(opts: {
  tools: unknown;
  query?: string;
  system?: string | null;
  audioBase64?: string | null;
  language?: string | null;
  keywords?: string[];
}): Promise<NeedleCompleteResult> {
  return invoke<NeedleCompleteResult>("needle_complete", {
    tools: opts.tools,
    query: opts.query ?? null,
    system: opts.system ?? null,
    audioBase64: opts.audioBase64 ?? null,
    language: opts.language ?? null,
    keywords: opts.keywords ?? null,
  });
}

export async function onNeedleRuntimeProgress(
  handler: (message: string) => void,
): Promise<() => void> {
  const un = await listen<string>("needle-runtime-progress", (ev) => {
    handler(ev.payload);
  });
  return () => {
    void un();
  };
}
