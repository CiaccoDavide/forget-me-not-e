import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { BOOKMARKLET } from "./bookmarklet";

/** Settings → Capture: drag-to-bookmarks link + copy button (#33). */
export function BookmarkletLink({ onCopied }: { onCopied: (msg: string) => void }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLAnchorElement>(null);
  // React 19 refuses javascript: hrefs as props; set it on the element.
  useEffect(() => {
    ref.current?.setAttribute("href", BOOKMARKLET);
  }, []);
  return (
    <div style={{ marginTop: "0.75rem" }}>
      <div className="meta-label">{t("clip.bookmarkletTitle")}</div>
      <p className="sync-help muted">{t("clip.bookmarkletHelp")}</p>
      <div className="sync-row" style={{ gap: "0.5rem", flexWrap: "wrap" }}>
        <a ref={ref} className="btn" onClick={(e) => e.preventDefault()} draggable>
          {t("clip.bookmarkletLink")}
        </a>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            void navigator.clipboard.writeText(BOOKMARKLET).then(() => onCopied(t("clip.bookmarkletCopied")));
          }}
        >
          {t("clip.copyBookmarklet")}
        </button>
      </div>
    </div>
  );
}
