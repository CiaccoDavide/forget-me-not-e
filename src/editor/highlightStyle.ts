import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";

/** Overrides defaultHighlightStyle link/url colors (too dark on dark theme). */
const vaultHighlightStyle = HighlightStyle.define([
  { tag: tags.link, color: "var(--cm-link)" },
  { tag: tags.url, color: "var(--cm-url)" },
]);

export const vaultSyntaxHighlighting = syntaxHighlighting(vaultHighlightStyle);
