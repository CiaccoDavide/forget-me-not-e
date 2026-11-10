import { StateEffect, StateField } from "@codemirror/state";
import { Decoration, EditorView } from "@codemirror/view";

export const setReadAloudRange = StateEffect.define<{
  from: number;
  to: number;
} | null>();

const mark = Decoration.mark({ class: "cm-read-aloud" });

/** CodeMirror decoration for the sentence currently spoken by Read aloud. */
export const readAloudHighlight = StateField.define({
  create() {
    return Decoration.none;
  },
  update(deco, tr) {
    for (const e of tr.effects) {
      if (e.is(setReadAloudRange)) {
        if (!e.value || e.value.from >= e.value.to) return Decoration.none;
        const docLen = tr.state.doc.length;
        const from = Math.max(0, Math.min(e.value.from, docLen));
        const to = Math.max(from, Math.min(e.value.to, docLen));
        if (from >= to) return Decoration.none;
        return Decoration.set([mark.range(from, to)]);
      }
    }
    return deco.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});
