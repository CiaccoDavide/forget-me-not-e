/** Dictation mic capture — thin wrapper over shared audio graph. */

import { startCaptureGraph } from "../audio/captureGraph";
import { blobToBase64 } from "../audio/wav";

export { blobToBase64 };

export type DictationRecorder = {
  stop: () => Promise<Blob>;
  cancel: () => void;
};

export async function startDictationRecorder(): Promise<DictationRecorder> {
  const graph = await startCaptureGraph();
  return {
    cancel: () => graph.cancel(),
    stop: () => graph.stop(),
  };
}
