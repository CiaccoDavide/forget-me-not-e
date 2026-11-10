/**
 * Export speakable markdown as a single WAV (#89).
 */
import { invoke } from "@tauri-apps/api/core";
import { pickSavePath } from "../app/pickFile";
import { t } from "../i18n";
import {
  pickDefaultVoice,
  ttsCancel,
  ttsStatus,
  ttsSynthesize,
  ttsWavUrl,
  type TtsVoiceStatus,
} from "./api";
import { readAloudPlayer } from "./player";
import { toSpeakable, type SpeakableLabels } from "./speakable";
import {
  concatDecoded,
  decodeWavPcm,
  encodeDecodedWav,
  type DecodedWav,
} from "./wavConcat";

export type ExportAudioProgress = {
  done: number;
  total: number;
};

export type ExportAudioHandle = {
  cancel: () => void;
};

function bytesToBase64(bytes: Uint8Array): string {
  const chunk = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function loadWav(path: string): Promise<DecodedWav> {
  const res = await fetch(ttsWavUrl(path));
  if (!res.ok) throw new Error(`Failed to read synth WAV (${res.status})`);
  return decodeWavPcm(await res.arrayBuffer());
}

export async function exportMarkdownAsAudio(
  markdown: string,
  opts: {
    defaultName: string;
    labels?: Partial<SpeakableLabels>;
    onProgress?: (p: ExportAudioProgress) => void;
    signal?: { cancelled: boolean };
  },
): Promise<string | null> {
  const prefs = readAloudPlayer.prefsSnapshot();
  let chunks = toSpeakable(markdown, {
    labels: opts.labels,
    readCode: prefs.readCode,
  });
  if (!prefs.pauseParagraphs) {
    chunks = chunks.map((c) => ({
      ...c,
      pauseAfterMs: Math.min(c.pauseAfterMs, 60),
    }));
  }
  if (!chunks.length) throw new Error("empty");

  const status = await ttsStatus();
  if (!status.sidecarPresent) throw new Error("sidecar-missing");
  const voice: TtsVoiceStatus | null = pickDefaultVoice(
    status,
    chunks[0]?.lang,
    prefs.voiceByLang,
  );
  if (!voice) throw new Error("no-voice");
  const speaker =
    prefs.speakerByVoice[voice.id] ?? voice.speakers[0]?.id ?? 0;
  const speed = prefs.speed;

  const dest = await pickSavePath({
    title: t("readAloud.exportTitle"),
    defaultPath: opts.defaultName.endsWith(".wav")
      ? opts.defaultName
      : `${opts.defaultName}.wav`,
    filters: [{ name: "WAV", extensions: ["wav"] }],
  });
  if (!dest) return null;

  const clips: DecodedWav[] = [];
  const pauses: number[] = [];
  const total = chunks.length;
  for (let i = 0; i < chunks.length; i++) {
    if (opts.signal?.cancelled) throw new Error("cancelled");
    const chunk = chunks[i]!;
    const requestId = `export-${Date.now()}-${i}`;
    opts.onProgress?.({ done: i, total });
    try {
      const res = await ttsSynthesize({
        text: chunk.text,
        voiceId: voice.id,
        speaker,
        speed,
        requestId,
      });
      if (opts.signal?.cancelled) {
        void ttsCancel(requestId);
        throw new Error("cancelled");
      }
      clips.push(await loadWav(res.path));
      pauses.push(chunk.pauseAfterMs);
    } catch (e) {
      if (opts.signal?.cancelled) {
        throw new Error("cancelled", { cause: e });
      }
      throw e;
    }
  }
  opts.onProgress?.({ done: total, total });

  const joined = concatDecoded(clips, pauses);
  const bytes = encodeDecodedWav(joined);
  await invoke("write_binary_file", {
    path: dest,
    contentsBase64: bytesToBase64(bytes),
  });
  return dest;
}

export function exportNoteAsAudio(
  noteName: string,
  markdown: string,
  opts?: {
    labels?: Partial<SpeakableLabels>;
    onProgress?: (p: ExportAudioProgress) => void;
    signal?: { cancelled: boolean };
  },
): Promise<string | null> {
  const stem = noteName.replace(/\.md$/i, "") || "note";
  return exportMarkdownAsAudio(markdown, {
    defaultName: `${stem}.wav`,
    labels: opts?.labels,
    onProgress: opts?.onProgress,
    signal: opts?.signal,
  });
}
