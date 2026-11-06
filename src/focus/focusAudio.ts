/**
 * In-app Focus audio via Web Audio (no bundled media assets).
 * Chimes for start/end; optional soft filtered-noise ambient while running.
 */

let ctx: AudioContext | null = null;
let ambientNodes: {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  gain: GainNode;
} | null = null;

function audioCtx(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext();
  }
  return ctx;
}

async function ensureRunning(): Promise<AudioContext> {
  const c = audioCtx();
  if (c.state === "suspended") {
    try {
      await c.resume();
    } catch {
      /* autoplay policy */
    }
  }
  return c;
}

function tone(
  c: AudioContext,
  freq: number,
  startAt: number,
  dur: number,
  peak = 0.12,
): void {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(peak, startAt + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);
  osc.connect(gain);
  gain.connect(c.destination);
  osc.start(startAt);
  osc.stop(startAt + dur + 0.02);
}

/** Short rising chime when a timer starts / resumes. */
export async function playFocusStartChime(): Promise<void> {
  try {
    const c = await ensureRunning();
    const t0 = c.currentTime;
    tone(c, 523.25, t0, 0.12, 0.1);
    tone(c, 659.25, t0 + 0.1, 0.16, 0.1);
  } catch {
    /* ignore */
  }
}

/** Soft two-tone when a phase completes. */
export async function playFocusEndChime(): Promise<void> {
  try {
    const c = await ensureRunning();
    const t0 = c.currentTime;
    tone(c, 659.25, t0, 0.14, 0.11);
    tone(c, 523.25, t0 + 0.14, 0.22, 0.09);
  } catch {
    /* ignore */
  }
}

function makeNoiseBuffer(c: AudioContext, seconds = 2): AudioBuffer {
  const rate = c.sampleRate;
  const len = Math.floor(rate * seconds);
  const buffer = c.createBuffer(1, len, rate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i += 1) {
    data[i] = (Math.random() * 2 - 1) * 0.35;
  }
  return buffer;
}

/** Soft looping filtered noise while any timer is running. */
export async function startFocusAmbient(): Promise<void> {
  if (ambientNodes) return;
  try {
    const c = await ensureRunning();
    const source = c.createBufferSource();
    source.buffer = makeNoiseBuffer(c, 2.5);
    source.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 280;
    filter.Q.value = 0.7;
    const gain = c.createGain();
    gain.gain.value = 0.018;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    source.start();
    ambientNodes = { source, filter, gain };
  } catch {
    ambientNodes = null;
  }
}

export function stopFocusAmbient(): void {
  if (!ambientNodes) return;
  try {
    ambientNodes.source.stop();
    ambientNodes.source.disconnect();
    ambientNodes.filter.disconnect();
    ambientNodes.gain.disconnect();
  } catch {
    /* already stopped */
  }
  ambientNodes = null;
}
