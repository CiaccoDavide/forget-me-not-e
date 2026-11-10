import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "../ui/Modal";
import type { Clip } from "./api";

type Pending = { clip?: Clip | null; error?: string | null };

type Props = {
  onSave: (clip: Clip) => Promise<unknown>;
  onError: (message: string) => void;
};

/**
 * Bookmarklet clips (#33, Tier 2): a `forgetmenote://clip` link can come from
 * any web page, so nothing is written until the user presses Save here.
 */
export function ClipPreview({ onSave, onError }: Props) {
  const { t } = useTranslation();
  const [queue, setQueue] = useState<Clip[]>([]);
  const [busy, setBusy] = useState(false);

  const drain = useCallback(async () => {
    const items = await invoke<Pending[]>("clip_take_pending").catch(() => []);
    const clips: Clip[] = [];
    for (const p of items) {
      if (p.clip) clips.push(p.clip);
      else if (p.error) onError(t("clip.failed", { error: p.error }));
    }
    if (clips.length) setQueue((q) => [...q, ...clips]);
  }, [onError, t]);

  useEffect(() => {
    void drain(); // links that launched the app
    const un = listen("clip-pending", () => void drain());
    return () => {
      void un.then((f) => f());
    };
  }, [drain]);

  const clip = queue[0];
  const next = () => setQueue((q) => q.slice(1));
  if (!clip) return null;

  const excerpt = clip.markdown.length > 600 ? `${clip.markdown.slice(0, 600)}…` : clip.markdown;

  return (
    <Modal open onClose={next} labelledBy="clip-preview-title">
      <div className="insight-chart-title" id="clip-preview-title">
        {t("clip.previewTitle")}
      </div>
      <p className="app-dialog-message">
        <strong>{clip.title || t("clip.untitled")}</strong>
        <br />
        <span className="muted mono" style={{ wordBreak: "break-all" }}>
          {clip.source}
        </span>
      </p>
      <pre className="clip-preview-excerpt">{excerpt}</pre>
      <div className="app-dialog-actions">
        <button type="button" className="btn" onClick={next} disabled={busy}>
          {t("clip.discard")}
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void onSave(clip)
              .catch((e: unknown) => onError(e instanceof Error ? e.message : String(e)))
              .finally(() => {
                setBusy(false);
                next();
              });
          }}
        >
          {t("clip.save")}
        </button>
      </div>
    </Modal>
  );
}
