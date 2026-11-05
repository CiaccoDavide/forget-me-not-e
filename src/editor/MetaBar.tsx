import { ChevronDown, ChevronUp, Tags } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { parseFrontmatter, setFrontmatter, tagKey } from "../meta/frontmatter";

type Props = {
  content: string;
  onContentChange: (value: string) => void;
};

export function MetaBar({ content, onContentChange }: Props) {
  const meta = useMemo(() => parseFrontmatter(content).meta, [content]);
  const [draftTag, setDraftTag] = useState("");
  const hasMeta =
    Boolean(meta.category?.trim()) || meta.tags.length > 0;
  const [open, setOpen] = useState(hasMeta);

  useEffect(() => {
    if (hasMeta) setOpen(true);
  }, [hasMeta]);

  const setCategory = (category: string) => {
    onContentChange(setFrontmatter(content, { category: category || null }));
  };

  const addTag = () => {
    const label = draftTag.trim();
    if (!label) return;
    if (meta.tags.some((t) => tagKey(t) === tagKey(label))) {
      setDraftTag("");
      return;
    }
    onContentChange(setFrontmatter(content, { tags: [...meta.tags, label] }));
    setDraftTag("");
  };

  const removeTag = (label: string) => {
    onContentChange(
      setFrontmatter(content, {
        tags: meta.tags.filter((t) => tagKey(t) !== tagKey(label)),
      }),
    );
  };

  return (
    <div className={`meta-bar${open ? " open" : ""}`}>
      <button
        type="button"
        className="meta-bar-toggle"
        aria-expanded={open}
        title="Metadata"
        onClick={() => setOpen((v) => !v)}
      >
        <Tags size={14} strokeWidth={1.75} aria-hidden />
        <span>Metadata</span>
        {hasMeta && !open && (
          <span className="muted meta-bar-summary">
            {[meta.category, ...meta.tags.map((t) => `#${t}`)]
              .filter(Boolean)
              .join(" · ")}
          </span>
        )}
        <span className="meta-bar-caret" aria-hidden>
          {open ? (
            <ChevronUp size={14} strokeWidth={1.75} />
          ) : (
            <ChevronDown size={14} strokeWidth={1.75} />
          )}
        </span>
      </button>
      {open && (
        <div className="meta-bar-body">
          <input
            className="field meta-input"
            value={meta.category ?? ""}
            placeholder="Category"
            aria-label="Category"
            onChange={(e) => setCategory(e.target.value)}
          />
          <div className="meta-tag-row">
            {meta.tags.map((tag) => (
              <button
                key={tagKey(tag)}
                type="button"
                className="pill"
                title="Remove tag"
                onClick={() => removeTag(tag)}
              >
                {tag}
                <span aria-hidden>×</span>
              </button>
            ))}
            <input
              className="field meta-input meta-tag-input"
              value={draftTag}
              placeholder="Add tag"
              aria-label="Add tag"
              onChange={(e) => setDraftTag(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addTag();
                }
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
