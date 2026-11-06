import { Handle, Position, type NodeProps } from "@xyflow/react";
import { memo } from "react";
import { useTranslation } from "react-i18next";
import {
  STICKY_COLORS,
  STICKY_FILL,
  type StickyColor,
} from "./types";

export type StickyNodeData = {
  text: string;
  color: StickyColor;
  connectMode?: boolean;
  onTextChange?: (id: string, text: string) => void;
  onColorChange?: (id: string, color: StickyColor) => void;
};

function StickyNodeInner({ id, data, selected }: NodeProps) {
  const { t } = useTranslation();
  const d = data as StickyNodeData;
  const fill = STICKY_FILL[d.color] ?? STICKY_FILL.yellow;

  return (
    <div
      className={`canvas-sticky${selected ? " selected" : ""}`}
      style={{ background: fill }}
    >
      <Handle
        type="target"
        position={Position.Left}
        className={d.connectMode ? "canvas-handle visible" : "canvas-handle"}
      />
      <textarea
        className="canvas-sticky-text"
        value={d.text}
        placeholder={t("canvas.stickyPlaceholder")}
        onChange={(e) => d.onTextChange?.(id, e.target.value)}
        onPointerDown={(e) => e.stopPropagation()}
        rows={4}
      />
      <div
        className="canvas-sticky-colors"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {STICKY_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            className={`canvas-color-dot${d.color === c ? " active" : ""}`}
            style={{ background: STICKY_FILL[c] }}
            aria-label={c}
            onClick={() => d.onColorChange?.(id, c)}
          />
        ))}
      </div>
      <Handle
        type="source"
        position={Position.Right}
        className={d.connectMode ? "canvas-handle visible" : "canvas-handle"}
      />
    </div>
  );
}

export const StickyNode = memo(StickyNodeInner);
