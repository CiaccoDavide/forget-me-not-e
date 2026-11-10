/**
 * Read aloud playback pipeline (#87): speakable chunks → prefetch synth → <audio>.
 */
import {
  pickDefaultVoice,
  ttsCancel,
  ttsStatus,
  ttsSynthesize,
  ttsWavUrl,
  type TtsVoiceStatus,
} from "./api";
import {
  toSpeakable,
  type SpeakableChunk,
  type SpeakableLabels,
} from "./speakable";

export type ReadAloudMode = "note" | "selection" | "fromCursor";

export type TtsPlaybackPrefs = {
  voiceByLang: Record<string, string>;
  speakerByVoice: Record<string, number>;
  speed: number;
  readCode: boolean;
  pauseParagraphs: boolean;
};

export type PlayerSnapshot = {
  playing: boolean;
  paused: boolean;
  speed: number;
  voiceLabel: string | null;
  chunkIndex: number;
  chunkCount: number;
  current: SpeakableChunk | null;
  error: string | null;
};

type Listener = (snap: PlayerSnapshot) => void;

const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

const DEFAULT_PREFS: TtsPlaybackPrefs = {
  voiceByLang: {},
  speakerByVoice: {},
  speed: 1,
  readCode: false,
  pauseParagraphs: true,
};

export class ReadAloudPlayer {
  private chunks: SpeakableChunk[] = [];
  private index = 0;
  private speed = 1;
  private voice: TtsVoiceStatus | null = null;
  private playing = false;
  private paused = false;
  private error: string | null = null;
  private audio: HTMLAudioElement | null = null;
  private prefetch = new Map<number, { path: string; requestId: string }>();
  private inFlight: string | null = null;
  private listeners = new Set<Listener>();
  private labels: Partial<SpeakableLabels> | undefined;
  private generation = 0;
  private prefs: TtsPlaybackPrefs = { ...DEFAULT_PREFS };

  onChange(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.snapshot());
    return () => this.listeners.delete(fn);
  }

  snapshot(): PlayerSnapshot {
    return {
      playing: this.playing,
      paused: this.paused,
      speed: this.speed,
      voiceLabel: this.voice?.label ?? null,
      chunkIndex: this.index,
      chunkCount: this.chunks.length,
      current: this.chunks[this.index] ?? null,
      error: this.error,
    };
  }

  private emit() {
    const snap = this.snapshot();
    for (const fn of this.listeners) fn(snap);
  }

  speeds(): readonly number[] {
    return SPEEDS;
  }

  setLabels(labels: Partial<SpeakableLabels>) {
    this.labels = labels;
  }

  /** Apply Settings defaults; voice/speed changes take effect from the next chunk. */
  setPrefs(partial: Partial<TtsPlaybackPrefs>) {
    const prevVoice = this.prefs.voiceByLang;
    const prevSpeed = this.prefs.speed;
    this.prefs = { ...this.prefs, ...partial };
    if (partial.speed != null) this.setSpeed(partial.speed);
    const voiceChanged =
      partial.voiceByLang != null &&
      JSON.stringify(partial.voiceByLang) !== JSON.stringify(prevVoice);
    const speedChanged = partial.speed != null && partial.speed !== prevSpeed;
    if ((voiceChanged || speedChanged) && this.playing) {
      for (const [, p] of this.prefetch) {
        void ttsCancel(p.requestId);
      }
      this.prefetch.clear();
      void this.refreshVoice(this.chunks[this.index]?.lang);
    }
    this.emit();
  }

  prefsSnapshot(): TtsPlaybackPrefs {
    return { ...this.prefs, voiceByLang: { ...this.prefs.voiceByLang } };
  }

  setSpeed(speed: number) {
    const next = SPEEDS.reduce((best, s) =>
      Math.abs(s - speed) < Math.abs(best - speed) ? s : best,
    );
    if (next === this.speed) return;
    this.speed = next;
    this.prefs = { ...this.prefs, speed: next };
    // Prefetched WAVs used the previous speed — drop them so the next chunk resynthesizes.
    for (const [, p] of this.prefetch) {
      void ttsCancel(p.requestId);
    }
    this.prefetch.clear();
    this.emit();
  }

  private speakerFor(voice: TtsVoiceStatus): number {
    const preferred = this.prefs.speakerByVoice[voice.id];
    if (preferred != null && voice.speakers.some((s) => s.id === preferred)) {
      return preferred;
    }
    return voice.speakers[0]?.id ?? 0;
  }

  private async refreshVoice(lang?: string): Promise<TtsVoiceStatus | null> {
    const status = await ttsStatus();
    if (!status.sidecarPresent) {
      this.error = "sidecar-missing";
      this.emit();
      return null;
    }
    const voice = pickDefaultVoice(status, lang, this.prefs.voiceByLang);
    this.voice = voice;
    if (!voice) {
      this.error = "no-voice";
      this.emit();
      return null;
    }
    this.error = null;
    this.emit();
    return voice;
  }

  async ensureVoice(lang?: string): Promise<TtsVoiceStatus | null> {
    return this.refreshVoice(lang);
  }

  async start(
    markdown: string,
    mode: ReadAloudMode,
    selection?: { from: number; to: number },
  ): Promise<boolean> {
    await this.stop();
    const gen = ++this.generation;
    this.speed = this.prefs.speed;
    const baseOpts = {
      labels: this.labels,
      readCode: this.prefs.readCode,
    };
    const opts =
      mode === "selection" && selection
        ? { ...baseOpts, from: selection.from, to: selection.to }
        : mode === "fromCursor" && selection
          ? { ...baseOpts, from: selection.from }
          : baseOpts;
    let chunks = toSpeakable(markdown, opts);
    if (!this.prefs.pauseParagraphs) {
      chunks = chunks.map((c) => ({
        ...c,
        pauseAfterMs: Math.min(c.pauseAfterMs, 60),
      }));
    }
    this.chunks = chunks;
    this.index = 0;
    if (!this.chunks.length) {
      this.error = "empty";
      this.emit();
      return false;
    }
    const voice = await this.ensureVoice(this.chunks[0]?.lang);
    if (!voice || gen !== this.generation) return false;
    this.playing = true;
    this.paused = false;
    this.error = null;
    this.emit();
    void this.playLoop(gen);
    return true;
  }

  pause() {
    if (!this.playing || this.paused) return;
    this.paused = true;
    this.audio?.pause();
    this.emit();
  }

  resume() {
    if (!this.playing || !this.paused) return;
    this.paused = false;
    void this.audio?.play().catch(() => undefined);
    this.emit();
  }

  async stop() {
    this.generation += 1;
    this.playing = false;
    this.paused = false;
    if (this.inFlight) {
      void ttsCancel(this.inFlight);
      this.inFlight = null;
    }
    for (const [, p] of this.prefetch) {
      void ttsCancel(p.requestId);
    }
    this.prefetch.clear();
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute("src");
      this.audio.load();
      this.audio = null;
    }
    this.chunks = [];
    this.index = 0;
    this.emit();
  }

  async skip(delta: number) {
    if (!this.playing) return;
    const next = Math.max(0, Math.min(this.chunks.length - 1, this.index + delta));
    if (next === this.index) return;
    this.index = next;
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute("src");
    }
    this.paused = false;
    this.emit();
    void this.playLoop(this.generation);
  }

  private async synth(i: number, gen: number): Promise<string | null> {
    const chunk = this.chunks[i];
    const voice = this.voice;
    if (!chunk || !voice || gen !== this.generation) return null;
    const cached = this.prefetch.get(i);
    if (cached) {
      this.prefetch.delete(i);
      return cached.path;
    }
    const requestId = `ra-${gen}-${i}-${Date.now()}`;
    this.inFlight = requestId;
    try {
      const res = await ttsSynthesize({
        text: chunk.text,
        voiceId: voice.id,
        speaker: this.speakerFor(voice),
        speed: this.speed,
        requestId,
      });
      if (gen !== this.generation) {
        void ttsCancel(requestId);
        return null;
      }
      return res.path;
    } catch (e) {
      if (gen === this.generation) {
        this.error = e instanceof Error ? e.message : String(e);
        this.playing = false;
        this.emit();
      }
      return null;
    } finally {
      if (this.inFlight === requestId) this.inFlight = null;
    }
  }

  private prefetchAhead(gen: number) {
    for (let n = 1; n <= 2; n++) {
      const i = this.index + n;
      if (i >= this.chunks.length || this.prefetch.has(i)) continue;
      const chunk = this.chunks[i]!;
      const voice = this.voice;
      if (!voice) continue;
      const requestId = `ra-pf-${gen}-${i}-${Date.now()}`;
      void ttsSynthesize({
        text: chunk.text,
        voiceId: voice.id,
        speaker: this.speakerFor(voice),
        speed: this.speed,
        requestId,
      })
        .then((res) => {
          if (gen !== this.generation) {
            void ttsCancel(requestId);
            return;
          }
          this.prefetch.set(i, { path: res.path, requestId });
        })
        .catch(() => undefined);
    }
  }

  private waitPause(): Promise<void> {
    return new Promise((resolve) => {
      const tick = () => {
        if (!this.playing || this.generation < 0) {
          resolve();
          return;
        }
        if (!this.paused) {
          resolve();
          return;
        }
        window.setTimeout(tick, 80);
      };
      tick();
    });
  }

  private playFile(path: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const audio = this.audio ?? new Audio();
      this.audio = audio;
      const url = ttsWavUrl(path);
      const onEnded = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error("audio playback failed"));
      };
      const cleanup = () => {
        audio.removeEventListener("ended", onEnded);
        audio.removeEventListener("error", onError);
      };
      audio.addEventListener("ended", onEnded);
      audio.addEventListener("error", onError);
      audio.src = url;
      void audio.play().catch(onError);
    });
  }

  private async playLoop(gen: number) {
    while (this.playing && gen === this.generation && this.index < this.chunks.length) {
      await this.waitPause();
      if (!this.playing || gen !== this.generation) return;
      this.emit();
      this.prefetchAhead(gen);
      const path = await this.synth(this.index, gen);
      if (!path || gen !== this.generation || !this.playing) return;
      await this.waitPause();
      if (!this.playing || gen !== this.generation) return;
      try {
        await this.playFile(path);
      } catch (e) {
        if (gen === this.generation) {
          this.error = e instanceof Error ? e.message : String(e);
          this.playing = false;
          this.emit();
        }
        return;
      }
      if (!this.playing || gen !== this.generation) return;
      const pause = this.chunks[this.index]?.pauseAfterMs ?? 0;
      if (pause > 0) await new Promise((r) => window.setTimeout(r, pause));
      this.index += 1;
      this.emit();
    }
    if (gen === this.generation) {
      this.playing = false;
      this.paused = false;
      this.emit();
    }
  }
}

export const readAloudPlayer = new ReadAloudPlayer();
