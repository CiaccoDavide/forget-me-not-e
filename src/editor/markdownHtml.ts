import { defaultSchema, type Schema } from "hast-util-sanitize";
import rehypeSanitize from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { mediaSrc } from "../vault/api";

export const sanitizeSchema: Schema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), "input", "span"],
  attributes: {
    ...defaultSchema.attributes,
    input: ["type", "checked", "disabled", "className", "class"],
    span: ["className", "class", "title"],
    li: [...(defaultSchema.attributes?.li ?? []), "className", "class"],
    ul: [...(defaultSchema.attributes?.ul ?? []), "className", "class"],
  },
};

export async function markdownToHtml(markdown: string): Promise<string> {
  if (!markdown.trim()) return "";
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype)
    .use(rehypeSanitize, sanitizeSchema)
    .use(rehypeStringify)
    .process(markdown);
  return String(file);
}

export async function rewriteLocalImageSrcs(html: string): Promise<string> {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const images = Array.from(doc.querySelectorAll("img"));
  await Promise.all(
    images.map(async (img) => {
      const src = img.getAttribute("src");
      if (!src || /^(https?:|data:|asset:|blob:)/i.test(src)) return;
      try {
        img.setAttribute("src", await mediaSrc(src));
      } catch {
        // leave broken path visible
      }
    }),
  );
  return doc.body.innerHTML;
}
