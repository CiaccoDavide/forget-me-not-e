/** Settings → News feeds & Brief headlines (#160). */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { readTextFile, writeTextFile } from "../app/config";
import { pickOpenPath, pickSavePath } from "../app/pickFile";
import { Row } from "../ui/Row";
import {
  newsExportOpml,
  newsGet,
  newsImportOpml,
  newsSetConfig,
  newsStarterPack,
  type FeedSource,
  type NewsSnapshot,
} from "./api";
import { groupStarterByTopic } from "./starterGroups";
import "./news.css";

type Props = {
  onOk?: (msg: string) => void;
  onError?: (msg: string) => void;
};

export function NewsSettings({ onOk, onError }: Props) {
  const { t, i18n } = useTranslation();
  const [snap, setSnap] = useState<NewsSnapshot | null>(null);
  const [starter, setStarter] = useState<FeedSource[]>([]);
  const [newUrl, setNewUrl] = useState("");

  const err = useCallback(
    (e: unknown) => onError?.(e instanceof Error ? e.message : String(e)),
    [onError],
  );

  useEffect(() => {
    void newsGet().then(setSnap).catch(err);
    void newsStarterPack()
      .then(setStarter)
      .catch(() => setStarter([]));
  }, [err]);

  const saveConfig = async (patch: Partial<NewsSnapshot["config"]>) => {
    if (!snap) return;
    try {
      const next = await newsSetConfig({ ...snap.config, ...patch });
      setSnap(next);
      return next;
    } catch (e) {
      err(e);
    }
  };

  const feeds = snap?.config.feeds ?? [];
  const has = (url: string) => feeds.some((f) => f.url === url);
  const starterGroups = useMemo(() => groupStarterByTopic(starter), [starter]);
  const topicLabel = (topic: string) =>
    i18n.exists(`news.topic.${topic}`) ? t(`news.topic.${topic}`) : topic;

  if (!snap) {
    return <p className="tmn-help muted">{t("common.working")}</p>;
  }

  return (
    <div className="news-feeds">
      <div className="tmn-section-title">{t("news.settingsTitle")}</div>
      <label className="assist-web-toggle">
        <input
          type="checkbox"
          checked={snap.config.enabled}
          onChange={(e) => void saveConfig({ enabled: e.target.checked })}
        />
        {t("news.enable")}
      </label>
      <p className="tmn-help muted">{t("news.privacy")}</p>

      <label className="meta-field">
        <span className="meta-label">{t("news.refreshEvery")}</span>
        <select
          className="field"
          value={snap.config.refreshMinutes}
          onChange={(e) =>
            void saveConfig({ refreshMinutes: Number(e.target.value) })
          }
        >
          {[30, 60, 180, 720].map((m) => (
            <option key={m} value={m}>
              {t("news.minutes", { count: m })}
            </option>
          ))}
        </select>
      </label>

      <label className="assist-web-toggle">
        <input
          type="checkbox"
          checked={snap.config.briefHeadlines}
          onChange={(e) =>
            void saveConfig({ briefHeadlines: e.target.checked })
          }
        />
        {t("news.briefHeadlines")}
      </label>
      {snap.config.briefHeadlines && (
        <label className="meta-field">
          <span className="meta-label">{t("news.briefCount")}</span>
          <select
            className="field"
            value={snap.config.briefCount}
            onChange={(e) =>
              void saveConfig({ briefCount: Number(e.target.value) })
            }
          >
            {[3, 5, 8, 10].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="meta-field">
        <span className="meta-label">{t("news.maxThumbSize")}</span>
        <select
          className="field"
          value={snap.config.maxThumbMb ?? 16}
          onChange={(e) =>
            void saveConfig({ maxThumbMb: Number(e.target.value) })
          }
        >
          {[1, 2, 5, 8, 16, 32].map((mb) => (
            <option key={mb} value={mb}>
              {t("news.maxThumbMb", { count: mb })}
            </option>
          ))}
        </select>
      </label>
      <p className="tmn-help muted">{t("news.maxThumbHelp")}</p>

      <div className="tmn-section-title">{t("news.yourFeeds")}</div>
      {feeds.length === 0 && (
        <p className="tmn-help muted">{t("news.noFeeds")}</p>
      )}
      <ul className="hf-model-list">
        {feeds.map((f) => (
          <li key={f.url} className="hf-model-row">
            <span>{f.title || f.url}</span>
            {snap.errors[f.url] && (
              <span className="muted">⚠ {snap.errors[f.url]}</span>
            )}
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() =>
                void saveConfig({
                  feeds: feeds.filter((x) => x.url !== f.url),
                })
              }
            >
              {t("common.delete")}
            </button>
          </li>
        ))}
      </ul>
      <Row gap={2} wrap className="news-feeds-actions">
        <input
          className="field"
          value={newUrl}
          onChange={(e) => setNewUrl(e.target.value)}
          placeholder="https://example.com/feed.xml"
          aria-label={t("news.addUrl")}
        />
        <button
          type="button"
          className="btn"
          disabled={!/^https?:\/\//.test(newUrl.trim())}
          onClick={() => {
            void saveConfig({
              feeds: [
                ...feeds,
                { url: newUrl.trim(), title: "", topic: "" },
              ],
            });
            setNewUrl("");
          }}
        >
          {t("news.add")}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() =>
            void (async () => {
              const path = await pickOpenPath({
                title: t("news.importOpml"),
                filters: [{ name: "OPML", extensions: ["opml", "xml"] }],
              });
              if (!path) return;
              const imported = await newsImportOpml(await readTextFile(path));
              await saveConfig({
                feeds: [...feeds, ...imported.filter((f) => !has(f.url))],
              });
              onOk?.(t("news.imported", { count: imported.length }));
            })().catch(err)
          }
        >
          {t("news.importOpml")}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={feeds.length === 0}
          onClick={() =>
            void (async () => {
              const path = await pickSavePath({
                title: t("news.exportOpml"),
                defaultPath: "feeds.opml",
                filters: [{ name: "OPML", extensions: ["opml"] }],
              });
              if (!path) return;
              await writeTextFile(path, await newsExportOpml());
            })().catch(err)
          }
        >
          {t("news.exportOpml")}
        </button>
      </Row>

      <div className="tmn-section-title">{t("news.starter")}</div>
      <p className="tmn-help muted">{t("news.starterHelp")}</p>
      <div className="news-starter">
        {starterGroups.map((group) => {
          const urls = new Set(group.feeds.map((f) => f.url));
          const followed = group.feeds.filter((f) => has(f.url)).length;
          const allOn = followed === group.feeds.length;
          return (
            <div key={group.topic} className="news-starter-topic">
              <div className="news-starter-topic-head">
                <span className="news-starter-topic-title">
                  {topicLabel(group.topic)}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    void saveConfig({
                      feeds: allOn
                        ? feeds.filter((f) => !urls.has(f.url))
                        : [
                            ...feeds,
                            ...group.feeds.filter((f) => !has(f.url)),
                          ],
                    })
                  }
                >
                  {allOn ? t("news.unfollowTopic") : t("news.followTopic")}
                </button>
              </div>
              <ul className="news-starter-list">
                {group.feeds.map((f) => (
                  <li key={f.url}>
                    <label>
                      <input
                        type="checkbox"
                        checked={has(f.url)}
                        onChange={(e) =>
                          void saveConfig({
                            feeds: e.target.checked
                              ? [...feeds, f]
                              : feeds.filter((x) => x.url !== f.url),
                          })
                        }
                      />{" "}
                      {f.title}
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}
