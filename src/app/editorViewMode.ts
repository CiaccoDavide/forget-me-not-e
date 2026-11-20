/**
 * Phones show one editor view at a time (#198): a saved Split (the
 * default) opens in Edit there; Preview is one tap away.
 */
import type { EditorViewMode } from "../vault/types";
import type { FormFactor } from "./platform";

export function effectiveEditorViewMode(
  mode: EditorViewMode,
  formFactor: FormFactor,
): EditorViewMode {
  return formFactor === "phone" && mode === "split" ? "edit" : mode;
}
