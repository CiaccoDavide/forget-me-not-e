import type { AudioNotePhase } from "./useAudioNote";

export type DismissSource = "backdrop" | "escape";
export type DismissAction = "close" | "stop" | "ignore";

/**
 * What a backdrop click or Escape does in the audio capture overlay (#59).
 * A stray click never discards a recording; Escape while recording stops and
 * saves it; nothing interrupts saving/transcribing.
 */
export function overlayDismissAction(phase: AudioNotePhase, source: DismissSource): DismissAction {
  switch (phase) {
    case "recording":
      return source === "escape" ? "stop" : "ignore";
    case "saving":
    case "transcribing":
      return "ignore";
    default:
      return "close";
  }
}
