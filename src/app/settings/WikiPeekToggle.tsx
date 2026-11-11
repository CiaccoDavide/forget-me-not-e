/** Settings toggle for the wiki link peek (#107). Self-contained. */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { WIKI_PEEK_PREF_EVENT } from "../../editor/WikiPeek";
import { getAppConfig, setWikiPeekEnabled } from "../config";

export function WikiPeekToggle({ onError }: { onError?: (message: string) => void }) {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(true);

  useEffect(() => {
    let alive = true;
    void getAppConfig()
      .then((c) => {
        if (alive) setEnabled(c.wikiPeekEnabled !== false);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  return (
    <label className="sync-check settings-mt">
      <input
        type="checkbox"
        checked={enabled}
        onChange={(e) => {
          const next = e.target.checked;
          setEnabled(next);
          setWikiPeekEnabled(next)
            .then(() => window.dispatchEvent(new Event(WIKI_PEEK_PREF_EVENT)))
            .catch((err) => {
              setEnabled(!next);
              onError?.(err instanceof Error ? err.message : String(err));
            });
        }}
      />
      {t("settings.wikiPeek")}
    </label>
  );
}
