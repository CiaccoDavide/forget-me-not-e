/**
 * Read aloud as a media app on Android (#185). `MainActivity` exposes
 * `FmnAndroid.mediaStart/mediaState/mediaStop`: audio focus (calls and other
 * apps pause playback, no auto-resume), headphones unplugged → pause, and a
 * `mediaPlayback` foreground service with a media notification so playback
 * survives screen-off. Notification buttons, media keys and focus loss come
 * back as `window.__fmnMedia("pause" | "resume" | "stop")`.
 * No OS TTS involved (ADR-0008 / ADR-0013).
 */
type PlayState = { playing: boolean; paused: boolean };

export type MediaCall =
  | { kind: "start" }
  | { kind: "state"; playing: boolean }
  | { kind: "stop" };

export type MediaCommand = "pause" | "resume" | "stop";

const active = (s: PlayState) => s.playing || s.paused;
/** Audible: the player keeps `playing` true while paused (player.ts). */
const audible = (s: PlayState) => s.playing && !s.paused;

/** Bridge calls for one player change. */
export function mediaCalls(prev: PlayState, next: PlayState): MediaCall[] {
  if (!active(prev) && active(next)) {
    return audible(next) ? [{ kind: "start" }] : [{ kind: "start" }, { kind: "state", playing: false }];
  }
  if (active(prev) && !active(next)) return [{ kind: "stop" }];
  if (active(next) && audible(prev) !== audible(next)) {
    return [{ kind: "state", playing: audible(next) }];
  }
  return [];
}

/** Validate a command coming back from native code. */
export function mediaCommand(raw: unknown): MediaCommand | null {
  return raw === "pause" || raw === "resume" || raw === "stop" ? raw : null;
}

type MediaBridge = {
  mediaStart(labelsJson: string): void;
  mediaState(playing: boolean): void;
  mediaStop(): void;
};

declare global {
  interface Window {
    __fmnMedia?: (cmd: string) => void;
  }
}

/** Mirror the Read aloud player into the Android media session (no-op elsewhere). */
export async function startAndroidMediaSession(): Promise<void> {
  const bridge = window.FmnAndroid as unknown as Partial<MediaBridge> | undefined;
  if (!bridge?.mediaStart || !bridge.mediaState || !bridge.mediaStop) return;
  const [{ readAloudPlayer }, { t }] = await Promise.all([
    import("./player"),
    import("../i18n"),
  ]);

  window.__fmnMedia = (raw) => {
    const cmd = mediaCommand(raw);
    if (cmd === "pause") readAloudPlayer.pause();
    else if (cmd === "resume") readAloudPlayer.resume();
    else if (cmd === "stop") void readAloudPlayer.stop();
  };

  let prev: PlayState = { playing: false, paused: false };
  readAloudPlayer.onChange((snap) => {
    const next = { playing: snap.playing, paused: snap.paused };
    for (const call of mediaCalls(prev, next)) {
      try {
        if (call.kind === "start") {
          bridge.mediaStart!(
            JSON.stringify({
              title: t("readAloud.readNote"),
              text: t("common.brand"),
              pause: t("readAloud.pause"),
              resume: t("readAloud.resume"),
              stop: t("readAloud.stop"),
            }),
          );
        } else if (call.kind === "state") bridge.mediaState!(call.playing);
        else bridge.mediaStop!();
      } catch {
        /* bridge gone (activity recreated): next change retries */
      }
    }
    prev = next;
  });
}
