import { parseFrontmatter } from "../meta/frontmatter";

const PDF_HREF_RE =
  /\[([^\]]*)\]\(([^)\s]+\.pdf)(?:\s+"[^"]*")?\)/i;

/** Resolve linked PDF path from frontmatter `pdf:` or first markdown PDF link. */
export function parsePdfLink(markdown: string): string | null {
  const { meta, body } = parseFrontmatter(markdown);
  const fromFm = meta.extra.pdf;
  if (typeof fromFm === "string" && fromFm.trim()) {
    return fromFm.trim().replace(/\\/g, "/");
  }
  const m = body.match(PDF_HREF_RE);
  if (m?.[2]) return m[2].trim().replace(/\\/g, "/");
  return null;
}
