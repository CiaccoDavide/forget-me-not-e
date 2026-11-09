import { ArrowLeft } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { TaskItem } from "../tasks/types";
import type { VaultIndex } from "../meta/types";
import type { NoteEntry } from "../vault/types";
import { IconBtn } from "../ui/IconBtn";
import { ActivityHeatmap } from "./ActivityHeatmap";
import { InsightCharts } from "./Charts";
import { NoteGraph } from "./NoteGraph";
import { TagManager } from "./TagManager";
import { WeeklyFocusChart } from "./WeeklyFocusChart";

type Props = {
  index: VaultIndex;
  notes: NoteEntry[];
  tasks: TaskItem[];
  folders: string[];
  activePath: string | null;
  onOpenNote: (path: string) => void;
  onOpenDaily: (dayKey: string) => void;
  onFilterTag: (tag: string) => void;
  onFilterCategory: (category: string) => void;
  onRenameTag: (from: string) => void;
  onMergeTag: (from: string) => void;
  onClose: () => void;
};

export function InsightView({
  index,
  notes,
  tasks,
  folders,
  activePath,
  onOpenNote,
  onOpenDaily,
  onFilterTag,
  onFilterCategory,
  onRenameTag,
  onMergeTag,
  onClose,
}: Props) {
  const { t } = useTranslation();
  return (
    <div className="editor-pane insight-pane">
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <div className="editor-title">{t("insight.title")}</div>
          <span className="muted" style={{ fontSize: "0.8rem" }}>
            {t("insight.summary", {
              notes: index.notes.length,
              tags: index.tags.length,
              categories: index.categories.length,
            })}
          </span>
        </div>
        <div className="editor-toolbar-right">
          <IconBtn
            icon={ArrowLeft} flipInRtl
            title={t("common.back")}
            onClick={onClose}
          />
        </div>
      </div>

      <div className="insight-body">
        <ActivityHeatmap notes={notes} onOpenDaily={onOpenDaily} />
        <WeeklyFocusChart notesCount={notes.length} />
        <InsightCharts
          tags={index.tags}
          categories={index.categories}
          tasks={tasks}
          onSelectTag={(tag) => {
            onFilterTag(tag);
            onClose();
          }}
          onSelectCategory={(cat) => {
            onFilterCategory(cat);
            onClose();
          }}
        />
        <TagManager
          tags={index.tags}
          onRename={onRenameTag}
          onMerge={onMergeTag}
          onSelect={(tag) => {
            onFilterTag(tag);
            onClose();
          }}
        />
        <NoteGraph
          notes={index.notes}
          edges={index.edges}
          tasks={tasks}
          tags={index.tags}
          folders={folders}
          activePath={activePath}
          onOpenNote={(path) => {
            onOpenNote(path);
            onClose();
          }}
        />
      </div>
    </div>
  );
}
