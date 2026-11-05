import { useState } from "react";
import type { TreeNode } from "../vault/tree";

type Props = {
  nodes: TreeNode[];
  activePath: string | null;
  selectedFolderPath: string | null;
  expanded: Set<string>;
  onToggleExpand: (folderPath: string) => void;
  onSelectFolder: (folderPath: string | null) => void;
  onOpenNote: (path: string) => void;
  onMoveNote: (from: string, folderPath: string | null) => void;
  noteMeta?: (
    path: string,
  ) => { category?: string | null; tags?: string[] } | undefined;
};

const NOTE_DRAG = "application/x-forgetmenote-path";

export function NoteTree({
  nodes,
  activePath,
  selectedFolderPath,
  expanded,
  onToggleExpand,
  onSelectFolder,
  onOpenNote,
  onMoveNote,
  noteMeta,
}: Props) {
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  const renderNode = (node: TreeNode, depth: number) => {
    if (node.kind === "folder") {
      const isOpen = expanded.has(node.path);
      const selected = selectedFolderPath === node.path;
      const isDrop = dropTarget === node.path;
      return (
        <div key={`f:${node.path}`} className="tree-branch">
          <div
            className={`tree-row folder${selected ? " selected" : ""}${
              isDrop ? " drop-target" : ""
            }`}
            style={{ paddingLeft: `${0.45 + depth * 0.75}rem` }}
            onClick={() => onSelectFolder(node.path)}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              setDropTarget(node.path);
            }}
            onDragLeave={() =>
              setDropTarget((cur) => (cur === node.path ? null : cur))
            }
            onDrop={(e) => {
              e.preventDefault();
              setDropTarget(null);
              const from = e.dataTransfer.getData(NOTE_DRAG);
              if (from) onMoveNote(from, node.path);
            }}
          >
            <button
              type="button"
              className="tree-chevron"
              aria-label={isOpen ? "Collapse" : "Expand"}
              onClick={(e) => {
                e.stopPropagation();
                onToggleExpand(node.path);
              }}
            >
              {isOpen ? "▾" : "▸"}
            </button>
            <span className="tree-label">{node.name}</span>
          </div>
          {isOpen &&
            node.children.map((child) => renderNode(child, depth + 1))}
        </div>
      );
    }

    const meta = noteMeta?.(node.path);
    return (
      <button
        key={`n:${node.path}`}
        type="button"
        className={`tree-row note${node.path === activePath ? " active" : ""}`}
        style={{ paddingLeft: `${0.45 + depth * 0.75}rem` }}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(NOTE_DRAG, node.path);
          e.dataTransfer.effectAllowed = "move";
        }}
        onClick={() => {
          onSelectFolder(
            node.path.includes("/")
              ? node.path.slice(0, node.path.lastIndexOf("/"))
              : null,
          );
          onOpenNote(node.path);
        }}
      >
        <span className="tree-chevron spacer" />
        <span className="tree-note-body">
          <span className="note-item-title">{node.name}</span>
          {(meta?.category || (meta?.tags?.length ?? 0) > 0) && (
            <span className="note-item-meta">
              {meta?.category && (
                <span className="pill tiny">{meta.category}</span>
              )}
              {meta?.tags?.slice(0, 3).map((t) => (
                <span key={t} className="pill tiny">
                  #{t}
                </span>
              ))}
            </span>
          )}
        </span>
      </button>
    );
  };

  return (
    <div
      className="note-tree"
      onDragOver={(e) => {
        e.preventDefault();
        setDropTarget("");
      }}
      onDragLeave={() => setDropTarget((cur) => (cur === "" ? null : cur))}
      onDrop={(e) => {
        e.preventDefault();
        setDropTarget(null);
        const from = e.dataTransfer.getData(NOTE_DRAG);
        if (from) onMoveNote(from, null);
      }}
    >
      <div
        className={`tree-row root-drop${dropTarget === "" ? " drop-target" : ""}${
          selectedFolderPath === null ? " selected" : ""
        }`}
        onClick={() => onSelectFolder(null)}
      >
        <span className="tree-label muted">Vault root</span>
      </div>
      {nodes.map((n) => renderNode(n, 0))}
    </div>
  );
}
