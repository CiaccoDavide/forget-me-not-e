import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  actionDraftsToMarkdown,
  type MeetingActionDraft,
} from "./meetingNote";
import type { MeetingReviewState } from "./meetingPipeline";

type Props = {
  state: MeetingReviewState;
  busy?: boolean;
  onConfirm: (edits: {
    title: string;
    summary: string;
    actions: MeetingActionDraft[];
  }) => void;
  onDiscardActions: () => void;
};

export function MeetingReview({
  state,
  busy = false,
  onConfirm,
  onDiscardActions,
}: Props) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(state.title);
  const [summary, setSummary] = useState(state.summary);
  const [actions, setActions] = useState<MeetingActionDraft[]>(state.actions);

  const preview = useMemo(() => actionDraftsToMarkdown(actions), [actions]);

  const toggle = (id: string) => {
    setActions((prev) =>
      prev.map((a) => (a.id === id ? { ...a, include: !a.include } : a)),
    );
  };

  const setText = (id: string, text: string) => {
    setActions((prev) =>
      prev.map((a) => (a.id === id ? { ...a, text } : a)),
    );
  };

  const setDue = (id: string, dueIso: string) => {
    setActions((prev) =>
      prev.map((a) =>
        a.id === id ? { ...a, dueIso: dueIso.trim() || undefined } : a,
      ),
    );
  };

  return (
    <div
      className="meeting-review"
      role="region"
      aria-label={t("meeting.reviewTitle")}
    >
      <p className="command-confirm-title">{t("meeting.reviewTitle")}</p>
      <p className="muted voice-extract-help">{t("meeting.reviewHelp")}</p>
      {state.assistUnavailable && (
        <p className="muted">{t("meeting.noAssistModel")}</p>
      )}

      <div className="voice-extract-fields">
        <label className="field-label" htmlFor="meeting-review-title">
          {t("common.title")}
        </label>
        <input
          id="meeting-review-title"
          className="field"
          value={title}
          disabled={busy}
          onChange={(e) => setTitle(e.target.value)}
        />

        <label className="field-label" htmlFor="meeting-review-summary">
          {t("meeting.summary")}
        </label>
        <textarea
          id="meeting-review-summary"
          className="field mono"
          rows={5}
          value={summary}
          disabled={busy}
          onChange={(e) => setSummary(e.target.value)}
          style={{ width: "100%", resize: "vertical" }}
        />

        <div className="field-label">{t("meeting.actionItems")}</div>
        {actions.length === 0 ? (
          <p className="muted">{t("meeting.noActions")}</p>
        ) : (
          <ul className="meeting-action-list">
            {actions.map((a) => (
              <li key={a.id} className="meeting-action-row">
                <label className="meeting-action-check">
                  <input
                    type="checkbox"
                    checked={a.include}
                    disabled={busy}
                    onChange={() => toggle(a.id)}
                  />
                  <span className="visually-hidden">
                    {t("meeting.includeAction")}
                  </span>
                </label>
                <input
                  className="field"
                  value={a.text}
                  disabled={busy || !a.include}
                  onChange={(e) => setText(a.id, e.target.value)}
                  aria-label={t("meeting.actionText")}
                />
                <input
                  className="field mono meeting-action-due"
                  value={a.dueIso ?? ""}
                  disabled={busy || !a.include}
                  placeholder="YYYY-MM-DD"
                  onChange={(e) => setDue(a.id, e.target.value)}
                  aria-label={t("meeting.actionDue")}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      {preview ? (
        <pre className="voice-extract-preview mono muted">{preview}</pre>
      ) : null}

      <div className="command-overlay-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() => onConfirm({ title, summary, actions })}
        >
          {t("meeting.saveNote")}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy}
          onClick={onDiscardActions}
        >
          {t("meeting.saveWithoutActions")}
        </button>
      </div>
    </div>
  );
}
