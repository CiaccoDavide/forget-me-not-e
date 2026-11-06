import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  proposalToMarkdown,
  type VoiceStructureProposal,
} from "./voiceExtract";

type Props = {
  proposal: VoiceStructureProposal;
  busy?: boolean;
  onInsert: (markdown: string, proposal: VoiceStructureProposal) => void;
  onReplace: (markdown: string, proposal: VoiceStructureProposal) => void;
  onDiscard: () => void;
};

export function VoiceExtractConfirm({
  proposal: initial,
  busy = false,
  onInsert,
  onReplace,
  onDiscard,
}: Props) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(initial.title ?? "");
  const [tags, setTags] = useState(initial.tags.join(", "));
  const [dueIso, setDueIso] = useState(initial.dueIso ?? "");
  const [eventIso, setEventIso] = useState(initial.eventIso ?? "");
  const [eventTitle, setEventTitle] = useState(initial.eventTitle ?? "");
  const [body, setBody] = useState(initial.body ?? "");

  const draft: VoiceStructureProposal = useMemo(
    () => ({
      title: title.trim() || undefined,
      tags: tags
        .split(/[,#\s]+/)
        .map((s) => s.trim().replace(/^#/, ""))
        .filter(Boolean),
      dueIso: dueIso.trim() || undefined,
      eventIso: eventIso.trim() || undefined,
      eventTitle: eventTitle.trim() || undefined,
      body: body.trim() || undefined,
    }),
    [body, dueIso, eventIso, eventTitle, tags, title],
  );

  const preview = useMemo(() => proposalToMarkdown(draft), [draft]);

  return (
    <div className="voice-extract-confirm" role="region" aria-label={t("dictation.extractTitle")}>
      <p className="command-confirm-title">{t("dictation.extractTitle")}</p>
      <p className="muted voice-extract-help">{t("dictation.extractHelp")}</p>
      <div className="voice-extract-fields">
        <label className="field-label" htmlFor="voice-extract-title">
          {t("common.title")}
        </label>
        <input
          id="voice-extract-title"
          className="field"
          value={title}
          disabled={busy}
          onChange={(e) => setTitle(e.target.value)}
        />
        <label className="field-label" htmlFor="voice-extract-tags">
          {t("dictation.extractTags")}
        </label>
        <input
          id="voice-extract-tags"
          className="field"
          value={tags}
          disabled={busy}
          placeholder={t("dictation.extractTagsPlaceholder")}
          onChange={(e) => setTags(e.target.value)}
        />
        <label className="field-label" htmlFor="voice-extract-due">
          {t("dictation.extractDue")}
        </label>
        <input
          id="voice-extract-due"
          className="field mono"
          value={dueIso}
          disabled={busy}
          placeholder="YYYY-MM-DD HH:MM"
          onChange={(e) => setDueIso(e.target.value)}
        />
        <label className="field-label" htmlFor="voice-extract-event">
          {t("dictation.extractEvent")}
        </label>
        <div className="voice-extract-event-row">
          <input
            id="voice-extract-event"
            className="field mono"
            value={eventIso}
            disabled={busy}
            placeholder="YYYY-MM-DD HH:MM"
            onChange={(e) => setEventIso(e.target.value)}
          />
          <input
            className="field"
            value={eventTitle}
            disabled={busy}
            placeholder={t("common.title")}
            aria-label={t("dictation.extractEventTitle")}
            onChange={(e) => setEventTitle(e.target.value)}
          />
        </div>
        <label className="field-label" htmlFor="voice-extract-body">
          {t("dictation.extractBody")}
        </label>
        <textarea
          id="voice-extract-body"
          className="field mono"
          rows={4}
          value={body}
          disabled={busy}
          onChange={(e) => setBody(e.target.value)}
          style={{ width: "100%", resize: "vertical" }}
        />
      </div>
      {preview ? (
        <pre className="voice-extract-preview mono muted">{preview}</pre>
      ) : (
        <p className="muted">{t("dictation.extractEmptyPreview")}</p>
      )}
      <div className="command-overlay-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !preview}
          onClick={() => onInsert(preview, draft)}
        >
          {t("dictation.extractInsert")}
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy || !preview}
          onClick={() => onReplace(preview, draft)}
        >
          {t("dictation.extractReplace")}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy}
          onClick={onDiscard}
        >
          {t("dictation.extractDiscard")}
        </button>
      </div>
    </div>
  );
}
