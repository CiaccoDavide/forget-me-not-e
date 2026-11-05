import { ArrowLeft } from "lucide-react";
import type { TaskItem } from "../tasks/types";
import type { VaultIndex } from "../meta/types";
import { IconBtn } from "../ui/IconBtn";
import { InsightCharts } from "./Charts";
import { NoteGraph } from "./NoteGraph";
import { TagManager } from "./TagManager";

type Props = {
  index: VaultIndex;
  tasks: TaskItem[];
  activePath: string | null;
  onOpenNote: (path: string) => void;
  onFilterTag: (tag: string) => void;
  onFilterCategory: (category: string) => void;
  onRenameTag: (from: string) => void;
  onMergeTag: (from: string) => void;
  onClose: () => void;
};

export function InsightView({
  index,
  tasks,
  activePath,
  onOpenNote,
  onFilterTag,
  onFilterCategory,
  onRenameTag,
  onMergeTag,
  onClose,
}: Props) {
  return (
    <div className="editor-pane insight-pane">
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <div className="editor-title">Insight</div>
          <span className="muted" style={{ fontSize: "0.8rem" }}>
            {index.notes.length} notes · {index.tags.length} tags ·{" "}
            {index.categories.length} categories
          </span>
        </div>
        <div className="editor-toolbar-right">
          <IconBtn
            icon={ArrowLeft}
            title="Back to notes"
            onClick={onClose}
          />
        </div>
      </div>

      <div className="insight-body">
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
