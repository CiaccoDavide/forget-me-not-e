import { openUrl } from "@tauri-apps/plugin-opener";
import { ArrowLeft, RefreshCw, Rss } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { readTextFile, writeTextFile } from "../app/config";
import { pickOpenPath, pickSavePath } from "../app/pickFile";
import { IconBtn } from "../ui/IconBtn";
import { Spinner } from "../ui/Spinner";
import { profileRead, recordProfileSignal } from "../profile/api";
import { EMPTY_PROFILE, parseProfile, scoreNewsItem, type Profile } from "../profile/profile";
import { quickCapture } from "../vault/api";
import {
  newsExportOpml,
  newsGet,
  newsImportOpml,
  newsMarkRead,
  newsRefresh,
  newsSetConfig,
  newsStarterPack,
  type FeedSource,
  type NewsItem,
  type NewsSnapshot,
} from "./api";
import { groupStarterByTopic } from "./starterGroups";

type Props = {
  onClose: () => void;
  onError: (message: string) => void;
  onOk: (message: string) => void;
  /** Clip the full article into Clippings/ (#33). */
  onClipArticle?: (url: string) => Promise<void> | void;
};

/** News main mode (#76): skim feeds, open, mark read, save to Inbox. */
export function NewsView({ onClose, onError, onOk, onClipArticle }: Props) {
  const { t, i18n } = useTranslation();
  const [snap, setSnap] = useState<NewsSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [showFeeds, setShowFeeds] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(true);
  const [feedFilter, setFeedFilter] = useState("");
  const [starter, setStarter] = useState<FeedSource[]>([]);
  const [newUrl, setNewUrl] = useState("");

  const err = useCallback((e: unknown) => onError(e instanceof Error ? e.message : String(e)), [onError]);

  const refresh = useCallback(
    async (force: boolean) => {
      setBusy(true);
      try {
        setSnap(await newsRefresh(force));
      } catch (e) {
        err(e);
      } finally {
        setBusy(false);
      }
    },
    [err],
  );

  useEffect(() => {
    void newsGet()
      .then((s) => {
        setSnap(s);
        if (s.config.enabled) void refresh(false);
        else setShowFeeds(true);
      })
      .catch(err);
    void newsStarterPack().then(setStarter).catch(() => setStarter([]));
  }, [err, refresh]);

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

  const dateFmt = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }),
    [i18n.language],
  );

  // Profile (#78): muted topics are hidden, matches get a badge.
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  useEffect(() => {
    void profileRead()
      .then((text) => setProfile(parseProfile(text)))
      .catch(() => {});
  }, []);
  const topicOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const f of snap?.config.feeds ?? []) m.set(f.url, f.topic);
    return m;
  }, [snap]);
  const scored = (snap?.items ?? []).map((it) => ({
    it,
    score: scoreNewsItem(profile, { ...it, topic: topicOf.get(it.feedUrl) ?? "" }),
  }));
  const items = scored
    .filter(
      ({ it, score }) =>
        score !== -Infinity && (!unreadOnly || !it.read) && (!feedFilter || it.feedUrl === feedFilter),
    )
    .map(({ it, score }) => ({ ...it, forYou: score > 0 }));

  const setRead = async (it: NewsItem, read: boolean) => {
    await newsMarkRead([it.id], read).catch(err);
    setSnap((s) =>
      s ? { ...s, items: s.items.map((x) => (x.id === it.id ? { ...x, read } : x)) } : s,
    );
  };

  const open = async (it: NewsItem) => {
    if (it.link) await openUrl(it.link).catch(err);
    void setRead(it, true);
    void recordProfileSignal(it.title); // only counts if learning is on (#78)
  };

  const saveToInbox = async (it: NewsItem) => {
    const text = `[${it.title}](${it.link ?? ""}) — ${it.feedTitle}${it.summary ? `\n> ${it.summary}` : ""}`;
    try {
      await quickCapture(text, "news");
      void recordProfileSignal(it.title);
      onOk(t("news.savedToInbox"));
    } catch (e) {
      err(e);
    }
  };

  const feeds = snap?.config.feeds ?? [];
  const has = (url: string) => feeds.some((f) => f.url === url);
  const starterGroups = useMemo(() => groupStarterByTopic(starter), [starter]);
  const topicLabel = (topic: string) =>
    i18n.exists(`news.topic.${topic}`)
      ? t(`news.topic.${topic}`)
      : topic;

  return (
    <div className="editor-pane news-pane">
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <IconBtn icon={ArrowLeft} flipInRtl title={t("common.back")} onClick={onClose} />
          <div className="editor-title">{t("news.title")}</div>
        </div>
        <div className="editor-toolbar-right">
          <IconBtn
            icon={RefreshCw}
            title={t("news.refresh")}
            disabled={busy || !snap?.config.enabled}
            onClick={() => void refresh(true)}
          />
          <IconBtn
            icon={Rss}
            title={t("news.feeds")}
            active={showFeeds}
            onClick={() => setShowFeeds((v) => !v)}
          />
        </div>
      </div>

      <div className="news-body" aria-busy={busy}>
        {showFeeds && snap && (
          <section className="news-feeds">
            <label className="assist-web-toggle">
              <input
                type="checkbox"
                checked={snap.config.enabled}
                onChange={(e) => {
                  void saveConfig({ enabled: e.target.checked }).then((s) => {
                    if (s?.config.enabled) void refresh(true);
                  });
                }}
              />
              {t("news.enable")}
            </label>
            <p className="sync-help muted">{t("news.privacy")}</p>

            <label className="meta-field">
              <span className="meta-label">{t("news.refreshEvery")}</span>
              <select
                className="field"
                value={snap.config.refreshMinutes}
                onChange={(e) => void saveConfig({ refreshMinutes: Number(e.target.value) })}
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
                onChange={(e) => void saveConfig({ briefHeadlines: e.target.checked })}
              />
              {t("news.briefHeadlines")}
            </label>
            {snap.config.briefHeadlines && (
              <label className="meta-field">
                <span className="meta-label">{t("news.briefCount")}</span>
                <select
                  className="field"
                  value={snap.config.briefCount}
                  onChange={(e) => void saveConfig({ briefCount: Number(e.target.value) })}
                >
                  {[3, 5, 8, 10].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="insight-chart-title">{t("news.yourFeeds")}</div>
            {feeds.length === 0 && <p className="sync-help muted">{t("news.noFeeds")}</p>}
            <ul className="hf-model-list">
              {feeds.map((f) => (
                <li key={f.url} className="hf-model-row">
                  <span>{f.title || f.url}</span>
                  {snap.errors[f.url] && <span className="muted">⚠ {snap.errors[f.url]}</span>}
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => void saveConfig({ feeds: feeds.filter((x) => x.url !== f.url) })}
                  >
                    {t("common.delete")}
                  </button>
                </li>
              ))}
            </ul>
            <div className="sync-row" style={{ gap: "0.4rem", flexWrap: "wrap" }}>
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
                  void saveConfig({ feeds: [...feeds, { url: newUrl.trim(), title: "", topic: "" }] });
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
                    const path = await pickOpenPath({ title: t("news.importOpml"), filters: [{ name: "OPML", extensions: ["opml", "xml"] }] });
                    if (!path) return;
                    const imported = await newsImportOpml(await readTextFile(path));
                    await saveConfig({ feeds: [...feeds, ...imported.filter((f) => !has(f.url))] });
                    onOk(t("news.imported", { count: imported.length }));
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
                    const path = await pickSavePath({ title: t("news.exportOpml"), defaultPath: "feeds.opml", filters: [{ name: "OPML", extensions: ["opml"] }] });
                    if (!path) return;
                    await writeTextFile(path, await newsExportOpml());
                  })().catch(err)
                }
              >
                {t("news.exportOpml")}
              </button>
            </div>

            <div className="insight-chart-title" style={{ marginTop: "0.75rem" }}>
              {t("news.starter")}
            </div>
            <p className="sync-help muted">{t("news.starterHelp")}</p>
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
                        {allOn
                          ? t("news.unfollowTopic")
                          : t("news.followTopic")}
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
          </section>
        )}

        {snap?.config.enabled && (
          <>
            <div className="sync-row news-filters" style={{ gap: "0.5rem", flexWrap: "wrap" }}>
              <label className="assist-web-toggle">
                <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} />
                {t("news.unreadOnly")}
              </label>
              <select className="field" value={feedFilter} onChange={(e) => setFeedFilter(e.target.value)} aria-label={t("news.feeds")}>
                <option value="">{t("news.allFeeds")}</option>
                {feeds.map((f) => (
                  <option key={f.url} value={f.url}>
                    {f.title || f.url}
                  </option>
                ))}
              </select>
            </div>
            {busy && items.length === 0 ? (
              <Spinner />
            ) : items.length === 0 ? (
              <p className="sync-help muted">{feeds.length ? t("news.empty") : t("news.noFeeds")}</p>
            ) : (
              <ul className="news-list">
                {items.map((it) => (
                  <li key={it.id} className={`news-item${it.read ? " read" : ""}`}>
                    <button type="button" className="news-item-title" onClick={() => void open(it)}>
                      {it.title || it.link}
                    </button>
                    {it.forYou && <span className="news-for-you" title={t("news.forYou")}>★</span>}
                    <div className="news-item-meta muted">
                      {it.feedTitle}
                      {it.published ? ` · ${dateFmt.format(new Date(it.published * 1000))}` : ""}
                    </div>
                    {it.summary && <p className="news-item-summary">{it.summary}</p>}
                    <div className="news-item-actions">
                      <button type="button" className="btn btn-ghost" onClick={() => void setRead(it, !it.read)}>
                        {it.read ? t("news.markUnread") : t("news.markRead")}
                      </button>
                      <button type="button" className="btn btn-ghost" onClick={() => void saveToInbox(it)}>
                        {t("news.saveToInbox")}
                      </button>
                      {onClipArticle && it.link && (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => {
                            void setRead(it, true);
                            void onClipArticle(it.link!);
                          }}
                        >
                          {t("news.clipArticle")}
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
}
