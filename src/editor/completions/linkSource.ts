/** CodeMirror completion source for wiki links, headings and tags (#105). */
import type { Completion, CompletionContext, CompletionResult } from "@codemirror/autocomplete";
import type { EditorView } from "@codemirror/view";
import { t } from "../../i18n";
import type { VaultIndex } from "../../meta/types";
import { createWikiResolver } from "../../meta/wiki";
import { localVault } from "../../vault/api";
import { parseHeadings } from "../parseHeadings";
import {
  canCreate,
  detectCompletion,
  rankByPrefix,
  wikiOptions,
  type NoteRef,
} from "./linkContext";

export type LinkCompletionData = {
  notes: readonly NoteRef[];
  index: VaultIndex | null;
  currentPath: string | null;
};

/** Replace the typed text and close the link, reusing an existing `]]`. */
function closeLink(text: string) {
  return (view: EditorView, _c: Completion, from: number, to: number) => {
    const hasClose = view.state.sliceDoc(to, to + 2) === "]]";
    const insert = hasClose ? text : `${text}]]`;
    view.dispatch({
      changes: { from, to, insert },
      selection: { anchor: from + text.length + 2 },
      userEvent: "input.complete",
    });
  };
}

export function linkCompletionSource(getData: () => LinkCompletionData) {
  // Headings of the note being linked, cached while its link is being typed.
  let cached: { path: string; headings: string[] } | null = null;

  return async (ctx: CompletionContext): Promise<CompletionResult | null> => {
    const doc = ctx.state.doc.toString();
    const req = detectCompletion(doc, ctx.pos);
    if (!req) return null;
    const { notes, index, currentPath } = getData();

    if (req.kind === "wiki") {
      const options: Completion[] = wikiOptions(notes, req.query, currentPath).map((o, i) => ({
        label: o.label,
        detail: o.detail || undefined,
        apply: closeLink(o.insert),
        boost: 50 - i,
      }));
      if (canCreate(notes, req.query)) {
        const title = req.query.trim();
        options.push({
          label: title,
          detail: t("editor.completeCreate"),
          apply: closeLink(title),
          boost: -99,
        });
      }
      // Ranking is ours (fuzzy); don't let CodeMirror re-filter by prefix.
      return { from: req.from, options, filter: false };
    }

    if (req.kind === "heading") {
      const path = createWikiResolver(notes)(req.note);
      if (!path) return null;
      if (cached?.path !== path) {
        try {
          const body = path === currentPath ? doc : await localVault.readNote(path);
          cached = { path, headings: parseHeadings(body).map((h) => h.text) };
        } catch {
          return null;
        }
      }
      if (ctx.aborted) return null;
      const q = req.query.toLowerCase();
      const options = cached.headings
        .filter((h) => !q || h.toLowerCase().includes(q))
        .map((h, i) => ({ label: h, apply: closeLink(h), boost: 50 - i }));
      return options.length ? { from: req.from, options, filter: false } : null;
    }

    if (!index) return null;
    if (req.kind === "category") {
      const options = rankByPrefix(index.categories, req.query).map((c, i) => ({
        label: c.label,
        detail: String(c.count),
        boost: 50 - i,
      }));
      return options.length ? { from: req.from, options, filter: false } : null;
    }

    // Body `#` with nothing typed yet only opens when asked for (Ctrl-Space)
    // or right after typing the `#`.
    const options = rankByPrefix(index.tags, req.query).map((tag, i) => ({
      label: tag.label,
      detail: String(tag.count),
      boost: 50 - i,
    }));
    return options.length ? { from: req.from, options, filter: false } : null;
  };
}
