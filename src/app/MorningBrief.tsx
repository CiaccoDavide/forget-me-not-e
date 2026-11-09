import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { assistComplete } from "../assist/api";
import type { EventItem } from "../events/types";
import { isQuietHours } from "../tasks/notifications";
import type { TaskItem } from "../tasks/types";
import {
  briefPrioritiesPrompt,
  buildMorningBrief,
  type MorningBriefModel,
} from "./briefModel";

type Props = {
  dayKey: string;
  tasks: TaskItem[];
  events: EventItem[];
  pinnedNotes: string[];
  noteExists: (path: string) => boolean;
  onOpenTask: (notePath: string, lineIndex: number) => void;
  onOpenNote: (path: string) => void;
  onOpenOrCreateDaily: (dayKey: string) => void;
  onDismissToday: () => void;
  onOpenNotes: () => void;
  onInsertIntoDaily: (markdown: string) => Promise<void>;
};

export function MorningBrief({
  dayKey,
  tasks,
  events,
  pinnedNotes,
  noteExists,
  onOpenTask,
  onOpenNote,
  onOpenOrCreateDaily,
  onDismissToday,
  onOpenNotes,
  onInsertIntoDaily,
}: Props) {
  const { t } = useTranslation();
  const model = useMemo(
    () => buildMorningBrief({ dayKey, tasks, events, pinnedNotes }),
    [dayKey, tasks, events, pinnedNotes],
  );
  const quiet = isQuietHours();
  const [proposal, setProposal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [assistError, setAssistError] = useState<string | null>(null);

  const suggest = async () => {
    setBusy(true);
    setAssistError(null);
    try {
      const result = await assistComplete({
        messages: [{ role: "user", content: briefPrioritiesPrompt(model) }],
        system:
          "You are a local planning assistant. Reply with markdown checklist only.",
        maxTokens: 256,
        useWeb: false,
      });
      const text = (result.text ?? "").trim();
      if (!text) throw new Error(t("brief.assistEmpty"));
      setProposal(text);
    } catch (err) {
      setAssistError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="editor-pane morning-brief">
      <div className="morning-brief-inner">
        <div className="shortcuts-header" style={{ padding: "0.85rem 1rem 0" }}>
          <div className="insight-chart-title" id="morning-brief-title">
            {t("brief.title", { day: model.dayKey })}
          </div>
          <div className="sync-row" style={{ gap: "0.35rem", flexWrap: "wrap" }}>
            <button type="button" className="btn" onClick={onOpenNotes}>
              {t("brief.openNotes")}
            </button>
            <button type="button" className="btn btn-primary" onClick={onDismissToday}>
              {t("brief.dismissToday")}
            </button>
          </div>
        </div>
        <p className="muted" style={{ margin: "0.35rem 1rem 0.75rem" }}>
          {t("brief.help")}
        </p>

        <BriefSection title={t("brief.overdue")}>
          {model.overdue.length === 0 ? (
            <p className="muted">{t("brief.empty")}</p>
          ) : (
            <ul className="session-log-list">
              {model.overdue.map((row) => (
                <li key={`${row.notePath}:${row.lineIndex}`}>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ textAlign: "left" }}
                    onClick={() => onOpenTask(row.notePath, row.lineIndex)}
                  >
                    {row.text}
                    <span className="muted mono" style={{ marginInlineStart: "0.45rem" }}>
                      {row.notePath}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </BriefSection>

        <BriefSection title={t("brief.todayEvents")}>
          {model.todayEvents.length === 0 ? (
            <p className="muted">{t("brief.empty")}</p>
          ) : (
            <ul className="session-log-list">
              {model.todayEvents.map((row) => (
                <li key={`${row.notePath}:${row.lineIndex}:${row.startIso}`}>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ textAlign: "left" }}
                    onClick={() => onOpenTask(row.notePath, row.lineIndex)}
                  >
                    <span className="mono muted">{row.startIso}</span>{" "}
                    {row.title}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </BriefSection>

        <BriefSection title={t("brief.pins")}>
          {model.pins.length === 0 ? (
            <p className="muted">{t("brief.empty")}</p>
          ) : (
            <ul className="session-log-list">
              {model.pins.map((path) => (
                <li key={path}>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => onOpenNote(path)}
                  >
                    {path}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </BriefSection>

        <BriefSection title={t("brief.dailies")}>
          <div className="sync-row" style={{ gap: "0.4rem", flexWrap: "wrap" }}>
            <DailyChip
              label={t("brief.yesterday")}
              path={model.yesterdayDaily}
              exists={noteExists(model.yesterdayDaily)}
              onOpen={() =>
                onOpenOrCreateDaily(model.yesterdayDaily.replace(/^Daily\//, "").replace(/\.md$/i, ""))
              }
            />
            <DailyChip
              label={t("brief.today")}
              path={model.todayDaily}
              exists={noteExists(model.todayDaily)}
              onOpen={() => onOpenOrCreateDaily(model.dayKey)}
            />
          </div>
        </BriefSection>

        {!quiet && (
          <BriefSection title={t("brief.priorities")}>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void suggest()}
            >
              {busy ? t("brief.prioritiesBusy") : t("brief.suggestPriorities")}
            </button>
            {assistError && <div className="sync-error">{assistError}</div>}
            {proposal && (
              <div style={{ marginTop: "0.55rem" }}>
                <pre className="whats-new-md">{proposal}</pre>
                <div className="sync-row" style={{ gap: "0.35rem", marginTop: "0.45rem" }}>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void navigator.clipboard.writeText(proposal)}
                  >
                    {t("common.copy")}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      void onInsertIntoDaily(proposal).then(() => setProposal(null));
                    }}
                  >
                    {t("brief.insertDaily")}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setProposal(null)}
                  >
                    {t("common.dismiss")}
                  </button>
                </div>
              </div>
            )}
          </BriefSection>
        )}
      </div>
    </div>
  );
}

function BriefSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="sync-card" style={{ margin: "0 1rem 0.75rem" }}>
      <div className="insight-chart-title">{title}</div>
      {children}
    </section>
  );
}

function DailyChip({
  label,
  path,
  exists,
  onOpen,
}: {
  label: string;
  path: string;
  exists: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  return (
    <button type="button" className="btn" onClick={onOpen}>
      {label}
      <span className="muted" style={{ marginInlineStart: "0.35rem" }}>
        {path}
        {exists ? "" : ` · ${t("brief.create")}`}
      </span>
    </button>
  );
}

export type { MorningBriefModel };
