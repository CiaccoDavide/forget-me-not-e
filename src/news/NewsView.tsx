import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ArrowLeft, RefreshCw, Settings, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { IconBtn } from "../ui/IconBtn";
import { ProgressBar } from "../ui/ProgressBar";
import { Row } from "../ui/Row";
import { Spinner } from "../ui/Spinner";
import { profileRead, recordProfileSignal } from "../profile/api";
import { EMPTY_PROFILE, parseProfile, scoreNewsItem, type Profile } from "../profile/profile";
import { assistComplete } from "../assist";
import { quickCapture } from "../vault/api";
import {
  newsGet,
  newsMarkRead,
  newsRefresh,
  type NewsItem,
  type NewsSnapshot,
} from "./api";
import { NEWS_DIGEST_SYSTEM, newsDigestPrompt } from "./headlines";
import { NewsThumb } from "./NewsThumb";
import { topicChipStyle } from "./topicColor";
import "./news.css";

type ThumbProgress = { done: number; total: number };

type Props = {
  onClose: () => void;
  onError: (message: string) => void;
  onOk: (message: string) => void;
  /** Clip the full article into Clippings/ (#33). */
  onClipArticle?: (url: string) => Promise<void> | void;
  /** Open Settings → News feeds (#160). */
  onOpenSettings?: () => void;
};

/** News main mode (#76 / #160): skim cards only; feed config lives in Settings. */
export function NewsView({
  onClose,
  onError,
  onOk,
  onClipArticle,
  onOpenSettings,
}: Props) {
  const { t, i18n } = useTranslation();
  const [snap, setSnap] = useState<NewsSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [thumbProgress, setThumbProgress] = useState<ThumbProgress | null>(null);
  const [unreadOnly, setUnreadOnly] = useState(true);
  const [feedFilter, setFeedFilter] = useState("");

  const err = useCallback(
    (e: unknown) => onError(e instanceof Error ? e.message : String(e)),
    [onError],
  );

  const refresh = useCallback(
    async (force: boolean) => {
      setBusy(true);
      try {
        setSnap(await newsRefresh(force));
      } catch (e) {
        err(e);
      } finally {
        setBusy(false);
        setThumbProgress(null);
      }
    },
    [err],
  );

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void listen<ThumbProgress>("news-thumb-progress", (e) => {
      const { done, total } = e.payload;
      setThumbProgress(total > 0 ? { done, total } : null);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    void newsGet()
      .then((s) => {
        setSnap(s);
        if (s.config.enabled) void refresh(false);
      })
      .catch(err);
  }, [err, refresh]);

  const dateFmt = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language, {
        dateStyle: "medium",
        timeStyle: "short",
      }),
    [i18n.language],
  );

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
    score: scoreNewsItem(profile, {
      ...it,
      topic: topicOf.get(it.feedUrl) ?? "",
    }),
  }));
  const items = scored
    .filter(
      ({ it, score }) =>
        score !== -Infinity &&
        (!unreadOnly || !it.read) &&
        (!feedFilter || it.feedUrl === feedFilter),
    )
    .map(({ it, score }) => ({ ...it, forYou: score > 0 }));

  const [digest, setDigest] = useState<string | null>(null);
  const [digestBusy, setDigestBusy] = useState(false);
  const summarize = async () => {
    setDigestBusy(true);
    try {
      const result = await assistComplete({
        messages: [{ role: "user", content: newsDigestPrompt(items) }],
        system: NEWS_DIGEST_SYSTEM,
        maxTokens: 600,
        useWeb: false,
      });
      const text = (result.text ?? "").trim();
      if (!text) throw new Error(t("news.summaryEmpty"));
      setDigest(text);
    } catch (e) {
      err(e);
    } finally {
      setDigestBusy(false);
    }
  };

  const setRead = async (it: NewsItem, read: boolean) => {
    await newsMarkRead([it.id], read).catch(err);
    setSnap((s) =>
      s
        ? {
            ...s,
            items: s.items.map((x) => (x.id === it.id ? { ...x, read } : x)),
          }
        : s,
    );
  };

  const open = async (it: NewsItem) => {
    if (it.link) await openUrl(it.link).catch(err);
    void setRead(it, true);
    void recordProfileSignal(it.title);
  };

  const saveToInbox = async (it: NewsItem) => {
    const text = `[${it.title}](${it.link ?? ""}) — ${it.feedTitle}${
      it.summary ? `\n> ${it.summary}` : ""
    }`;
    try {
      await quickCapture(text, "news");
      void recordProfileSignal(it.title);
      onOk(t("news.savedToInbox"));
    } catch (e) {
      err(e);
    }
  };

  const feeds = snap?.config.feeds ?? [];
  const topicLabel = (topic: string) =>
    i18n.exists(`news.topic.${topic}`) ? t(`news.topic.${topic}`) : topic;

  return (
    <div className="editor-pane news-pane">
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <IconBtn
            icon={ArrowLeft}
            flipInRtl
            title={t("common.back")}
            onClick={onClose}
          />
          <div className="editor-title">{t("news.title")}</div>
        </div>
        <div className="editor-toolbar-right">
          <IconBtn
            icon={Sparkles}
            title={digestBusy ? t("news.summarizing") : t("news.summarize")}
            disabled={digestBusy || items.length === 0 || !snap?.config.enabled}
            onClick={() => void summarize()}
          />
          <IconBtn
            icon={RefreshCw}
            title={t("news.refresh")}
            disabled={busy || !snap?.config.enabled}
            onClick={() => void refresh(true)}
          />
          {onOpenSettings ? (
            <IconBtn
              icon={Settings}
              title={t("news.openSettings")}
              onClick={onOpenSettings}
            />
          ) : null}
        </div>
      </div>

      <div className="news-body" aria-busy={busy}>
        {!snap ? (
          <Spinner />
        ) : !snap.config.enabled ? (
          <div className="news-empty-setup">
            <p className="tmn-help muted">{t("news.disabledHint")}</p>
            {onOpenSettings ? (
              <button type="button" className="btn btn-primary" onClick={onOpenSettings}>
                {t("news.openSettings")}
              </button>
            ) : null}
          </div>
        ) : (
          <>
            {thumbProgress ? (
              <ProgressBar
                className="news-thumb-progress"
                label={t("news.thumbsProgress", {
                  done: thumbProgress.done,
                  total: thumbProgress.total,
                })}
                ratio={
                  thumbProgress.total > 0
                    ? thumbProgress.done / thumbProgress.total
                    : null
                }
              />
            ) : null}
            <Row gap={3} wrap className="news-filters">
              <label className="assist-web-toggle">
                <input
                  type="checkbox"
                  checked={unreadOnly}
                  onChange={(e) => setUnreadOnly(e.target.checked)}
                />
                {t("news.unreadOnly")}
              </label>
              <select
                className="field"
                value={feedFilter}
                onChange={(e) => setFeedFilter(e.target.value)}
                aria-label={t("news.feeds")}
              >
                <option value="">{t("news.allFeeds")}</option>
                {feeds.map((f) => (
                  <option key={f.url} value={f.url}>
                    {f.title || f.url}
                  </option>
                ))}
              </select>
            </Row>
            {digestBusy ? (
              <Row gap={2} className="news-digest-busy muted">
                <Spinner />
                <span>{t("news.summarizing")}</span>
              </Row>
            ) : null}
            {digest ? (
              <section className="news-digest" aria-label={t("news.summaryTitle")}>
                <h2 className="news-digest-title">{t("news.summaryTitle")}</h2>
                <pre className="whats-new-md">{digest}</pre>
                <Row gap={2} className="news-digest-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      void quickCapture(digest, "news")
                        .then(() => onOk(t("news.savedToInbox")))
                        .catch(err);
                    }}
                  >
                    {t("news.saveToInbox")}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setDigest(null)}
                  >
                    {t("common.dismiss")}
                  </button>
                </Row>
              </section>
            ) : null}
            {busy && items.length === 0 ? (
              <Spinner />
            ) : items.length === 0 ? (
              <p className="tmn-help muted">
                {feeds.length ? t("news.empty") : t("news.noFeeds")}
              </p>
            ) : (
              <ul className="news-grid">
                {items.map((it) => {
                  const topic = topicOf.get(it.feedUrl)?.trim() ?? "";
                  return (
                    <li
                      key={it.id}
                      className={`news-card${it.read ? " read" : ""}`}
                    >
                      <NewsThumb
                        path={it.imagePath}
                        ariaLabel={it.title || it.link || t("common.open")}
                        onOpen={() => void open(it)}
                      />
                      <button
                        type="button"
                        className="news-card-title"
                        onClick={() => void open(it)}
                      >
                        {it.title || it.link}
                      </button>
                      <div className="news-card-meta muted">
                        {topic ? (
                          <span
                            className="news-topic-chip"
                            style={topicChipStyle(topic)}
                          >
                            {topicLabel(topic)}
                          </span>
                        ) : null}
                        {it.forYou ? (
                          <span className="news-for-you" title={t("news.forYou")}>
                            ★
                          </span>
                        ) : null}
                        <span>{it.feedTitle}</span>
                        {it.published ? (
                          <span>
                            · {dateFmt.format(new Date(it.published * 1000))}
                          </span>
                        ) : null}
                      </div>
                      {it.summary ? (
                        <p className="news-card-summary">{it.summary}</p>
                      ) : null}
                      <div className="news-card-actions">
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => void setRead(it, !it.read)}
                        >
                          {it.read ? t("news.markUnread") : t("news.markRead")}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => void saveToInbox(it)}
                        >
                          {t("news.saveToInbox")}
                        </button>
                        {onClipArticle && it.link ? (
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
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
}
