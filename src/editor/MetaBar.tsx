import { useMemo, useState } from "react";
import { parseFrontmatter, setFrontmatter, tagKey } from "../meta/frontmatter";

type Props = {
  content: string;
  onContentChange: (value: string) => void;
};

export function MetaBar({ content, onContentChange }: Props) {
  const meta = useMemo(() => parseFrontmatter(content).meta, [content]);
  const [draftTag, setDraftTag] = useState("");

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
    <div className="meta-bar">
      <label className="meta-field">
        <span className="meta-label">Category</span>
        <input
          className="field meta-input"
          value={meta.category ?? ""}
          placeholder="None"
          onChange={(e) => setCategory(e.target.value)}
        />
      </label>
      <div className="meta-tags">
        <span className="meta-label">Tags</span>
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
            onChange={(e) => setDraftTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addTag();
              }
            }}
          />
          <button type="button" className="btn btn-ghost" onClick={addTag}>
            Add
          </button>
        </div>
      </div>
    </div>
  );
}
