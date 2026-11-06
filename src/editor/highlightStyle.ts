import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";

/** Syntax colors follow app palette CSS variables (CM theme="none"). */
const vaultHighlightStyle = HighlightStyle.define([
  { tag: tags.link, color: "var(--cm-link)" },
  { tag: tags.url, color: "var(--cm-url)" },
  { tag: tags.heading, color: "var(--cm-heading)", fontWeight: "bold" },
  { tag: tags.emphasis, color: "var(--cm-emphasis)", fontStyle: "italic" },
  { tag: tags.strong, color: "var(--cm-strong)", fontWeight: "bold" },
  { tag: tags.keyword, color: "var(--cm-keyword)" },
  { tag: tags.string, color: "var(--cm-string)" },
  {
    tag: [tags.monospace, tags.processingInstruction],
    color: "var(--cm-code)",
  },
  { tag: tags.meta, color: "var(--cm-meta)" },
  {
    tag: [tags.atom, tags.bool, tags.labelName],
    color: "var(--cm-keyword)",
  },
  {
    tag: [tags.list, tags.quote],
    color: "var(--cm-list)",
  },
  {
    tag: [tags.comment, tags.lineComment, tags.blockComment],
    color: "var(--cm-meta)",
    fontStyle: "italic",
  },
]);

export const vaultSyntaxHighlighting = syntaxHighlighting(vaultHighlightStyle);
