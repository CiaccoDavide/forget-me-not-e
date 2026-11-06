import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ShortcutTip } from "../app/ShortcutTip";

type Props = {
  notePath: string;
  content: string;
  modifiedMs?: number | null;
  onOpenShortcuts: () => void;
};

function noteStats(content: string) {
  const lines = content.length === 0 ? 0 : content.split("\n").length;
  const trimmed = content.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const chars = content.length;
  return { lines, words, chars };
}

function formatModified(ms: number, locale: string): string {
  try {
    return new Date(ms).toLocaleString(locale, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return new Date(ms).toLocaleString();
  }
}

export function EditorStatusBar({
  notePath,
  content,
  modifiedMs,
  onOpenShortcuts,
}: Props) {
  const { t, i18n } = useTranslation();
  const stats = useMemo(() => noteStats(content), [content]);
  const modified =
    typeof modifiedMs === "number" && Number.isFinite(modifiedMs)
      ? formatModified(modifiedMs, i18n.language)
      : null;

  return (
    <footer className="editor-status-bar" aria-label={t("editor.statusBar")}>
      <div className="editor-status-meta">
        <span className="editor-status-path mono" title={notePath}>
          {notePath}
        </span>
        <span className="editor-status-sep" aria-hidden>
          ·
        </span>
        <span>{t("editor.statusLines", { count: stats.lines })}</span>
        <span className="editor-status-sep" aria-hidden>
          ·
        </span>
        <span>{t("editor.statusWords", { count: stats.words })}</span>
        <span className="editor-status-sep" aria-hidden>
          ·
        </span>
        <span>{t("editor.statusChars", { count: stats.chars })}</span>
        {modified && (
          <>
            <span className="editor-status-sep" aria-hidden>
              ·
            </span>
            <span title={t("common.modified")}>
              {t("editor.statusModified", { when: modified })}
            </span>
          </>
        )}
      </div>
      <ShortcutTip
        className="editor-status-tip"
        onOpenHelp={onOpenShortcuts}
      />
    </footer>
  );
}
