import { invoke } from "@tauri-apps/api/core";
import { listView } from "../ui/listView";
import { Spinner } from "../ui/Spinner";
import { open } from "@tauri-apps/plugin-dialog";
import {
  ArrowLeft,
  CloudUpload,
  Mic,
  NotebookPen,
  Plus,
  Trash2,
  Type,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AudioCaptureOverlay,
  ensureWhisperModel,
  isTranscribableAudioPath,
  transcribeMediaPath,
} from "../audio";
import { IconBtn } from "../ui/IconBtn";
import { Lightbox, type LightboxSlide } from "../ui/Lightbox";
import { useDialog } from "../ui/useDialog";
import { absVaultPath, revealPath } from "../app/reveal";
import {
  deleteMedia,
  getVaultPath,
  listMediaWithRemote,
  localVault,
  mediaRemoteStatus,
  mediaSrc,
  uploadMediaToS3,
} from "../vault/api";
import type { MediaEntry, MediaRemoteStatus } from "../vault/types";
import {
  appendImageMarkdown,
  formatBytes,
  isAudioMediaPath,
  isImageMediaPath,
  isVideoMediaPath,
  mediaUsageCounts,
} from "./usage";

type Props = {
  activeNotePath: string | null;
  noteContent: string;
  onInsertIntoNote: (nextContent: string) => void;
  onClose: () => void;
  onError: (message: string) => void;
  refreshToken: number;
  /** Open a meeting note created from Library (#118). */
  onOpenNote?: (path: string) => void;
};

function MediaThumb({
  item,
  thumb,
  audioSrc,
  videoSrc,
  onVisible,
  onOpenLightbox,
}: {
  item: MediaEntry;
  thumb?: string;
  audioSrc?: string;
  videoSrc?: string;
  onVisible: (path: string) => void;
  onOpenLightbox?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const asked = useRef(false);

  useEffect(() => {
    asked.current = false;
  }, [item.path]);

  useEffect(() => {
    const needsSrc =
      (isImageMediaPath(item.path) && !thumb) ||
      (isAudioMediaPath(item.path) && !audioSrc) ||
      (isVideoMediaPath(item.path) && !videoSrc);
    if (!needsSrc || asked.current) return;
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        if (asked.current) return;
        asked.current = true;
        onVisible(item.path);
        obs.disconnect();
      },
      { rootMargin: "120px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [item.path, thumb, audioSrc, videoSrc, onVisible]);

  return (
    <div
      className={`media-thumb${thumb && onOpenLightbox ? " preview-lightbox-target" : ""}`}
      ref={ref}
      role={thumb && onOpenLightbox ? "button" : undefined}
      tabIndex={thumb && onOpenLightbox ? 0 : undefined}
      onClick={
        thumb && onOpenLightbox
          ? (e) => {
              e.stopPropagation();
              onOpenLightbox();
            }
          : undefined
      }
      onKeyDown={
        thumb && onOpenLightbox
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onOpenLightbox();
              }
            }
          : undefined
      }
    >
      {thumb ? (
        <img src={thumb} alt={item.name} loading="lazy" />
      ) : videoSrc ? (
        <video
          className="media-video-preview"
          controls
          preload="metadata"
          src={videoSrc}
        />
      ) : audioSrc ? (
        <audio className="media-audio-preview" controls preload="metadata" src={audioSrc} />
      ) : (
        <div className="media-thumb-fallback muted">
          {isImageMediaPath(item.path)
            ? "…"
            : item.name.split(".").pop()?.toUpperCase() || "FILE"}
        </div>
      )}
    </div>
  );
}

export function MediaLibrary({
  activeNotePath,
  noteContent,
  onInsertIntoNote,
  onClose,
  onError,
  refreshToken,
  onOpenNote,
}: Props) {
  const { t } = useTranslation();
  const { confirm, dialog } = useDialog();
  const [items, setItems] = useState<MediaEntry[]>([]);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [audioSrcs, setAudioSrcs] = useState<Record<string, string>>({});
  const [videoSrcs, setVideoSrcs] = useState<Record<string, string>>({});
  const [usage, setUsage] = useState<Map<string, number>>(new Map());
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [txBusyPath, setTxBusyPath] = useState<string | null>(null);
  const [recordOpen, setRecordOpen] = useState(false);
  const [meetingFrom, setMeetingFrom] = useState<{
    path: string;
    label: string;
  } | null>(null);
  const [remote, setRemote] = useState<MediaRemoteStatus | null>(null);
  const [uploadBusyPath, setUploadBusyPath] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [lightbox, setLightbox] = useState<{
    slides: LightboxSlide[];
    index: number;
  } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [list, status] = await Promise.all([
        listMediaWithRemote(),
        mediaRemoteStatus().catch(() => null),
      ]);
      setItems(list);
      setRemote(status);
      setThumbs({});
      setAudioSrcs({});
      setVideoSrcs({});
      setUsage(await mediaUsageCounts(list));
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoaded(true);
    }
  }, [onError]);

  useEffect(() => {
    void refresh();
  }, [refresh, refreshToken]);

  const loadThumb = useCallback(async (path: string) => {
    try {
      const src = await mediaSrc(path);
      if (isImageMediaPath(path)) {
        setThumbs((prev) => (prev[path] ? prev : { ...prev, [path]: src }));
      } else if (isAudioMediaPath(path)) {
        setAudioSrcs((prev) => (prev[path] ? prev : { ...prev, [path]: src }));
      } else if (isVideoMediaPath(path)) {
        setVideoSrcs((prev) => (prev[path] ? prev : { ...prev, [path]: src }));
      }
    } catch {
      // leave missing
    }
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.path.toLowerCase().includes(q),
    );
  }, [items, query]);

  const importFiles = async (files: File[]) => {
    const allowed = files.filter(
      (f) =>
        f.type.startsWith("image/") ||
        f.type.startsWith("audio/") ||
        f.type.startsWith("video/") ||
        f.type === "application/pdf" ||
        /\.(pdf|txt|md|markdown|rtf|csv|json|zip|mp3|wav|ogg|flac|m4a|mp4|webm|mov|m4v|docx?|xlsx?|pptx?|epub)$/i.test(
          f.name,
        ),
    );
    if (allowed.length === 0) return;
    setBusy(true);
    try {
      for (const file of allowed) {
        const buffer = new Uint8Array(await file.arrayBuffer());
        await localVault.importMedia(buffer, file.name);
      }
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async () => {
    const selected = await open({
      multiple: true,
      title: t("media.importMedia"),
      filters: [
        {
          name: t("media.filterDialogName"),
          extensions: [
            "png",
            "jpg",
            "jpeg",
            "gif",
            "webp",
            "svg",
            "bmp",
            "pdf",
            "txt",
            "md",
            "csv",
            "json",
            "zip",
            "mp3",
            "wav",
            "ogg",
            "flac",
            "m4a",
            "mp4",
            "webm",
            "mov",
            "m4v",
            "doc",
            "docx",
            "xls",
            "xlsx",
            "ppt",
            "pptx",
            "epub",
          ],
        },
      ],
    });
    if (!selected) return;
    const paths = Array.isArray(selected) ? selected : [selected];
    setBusy(true);
    try {
      for (const path of paths) {
        await invoke<string>("import_media_path", { path });
      }
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleInsert = (item: MediaEntry) => {
    if (!activeNotePath) {
      onError(t("media.openNoteFirst"));
      return;
    }
    onInsertIntoNote(appendImageMarkdown(noteContent, item.path, item.name));
  };

  const handleTranscribe = async (item: MediaEntry) => {
    if (!isTranscribableAudioPath(item.path)) {
      onError(t("dictation.useAudioFormats"));
      return;
    }
    if (!activeNotePath) {
      onError(t("media.openNoteForTranscript"));
      return;
    }
    setTxBusyPath(item.path);
    try {
      await ensureWhisperModel();
      const text = await transcribeMediaPath(item.path);
      const block = `\n\n[${item.name}](${item.path})\n\n> ${text}\n`;
      onInsertIntoNote(
        noteContent.endsWith("\n") ? `${noteContent}${block.trimStart()}` : `${noteContent}${block}`,
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setTxBusyPath(null);
    }
  };

  const handleUploadS3 = async (item: MediaEntry) => {
    setUploadBusyPath(item.path);
    try {
      await uploadMediaToS3(item.path);
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setUploadBusyPath(null);
    }
  };

  const handleDelete = async (item: MediaEntry) => {
    const refs = usage.get(item.path) ?? 0;
    const msg =
      refs > 0
        ? t("media.deleteConfirmReferenced", {
            name: item.name,
            count: refs,
          })
        : t("media.deleteConfirm", { name: item.name });
    const ok = await confirm(msg, {
      title: t("media.deleteMedia"),
      danger: true,
      confirmLabel: t("common.delete"),
    });
    if (!ok) return;
    try {
      await deleteMedia(item.path);
      await refresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div
      className="editor-pane media-library"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void importFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <div className="editor-title">{t("media.libraryTitle")}</div>
          <span className="muted" style={{ fontSize: "0.8rem" }}>
            {t("common.filesCount", { count: items.length })}
          </span>
        </div>
        <div className="editor-toolbar-right">
          <input
            className="field media-search"
            placeholder={t("media.searchMedia")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy}
            onClick={() => setRecordOpen(true)}
          >
            <Mic size={14} strokeWidth={1.75} aria-hidden />
            {t("media.record")}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void handleImport()}
          >
            <Upload size={14} strokeWidth={1.75} aria-hidden />
            {t("common.import")}
          </button>
          <IconBtn
            icon={ArrowLeft} flipInRtl
            title={t("common.backToNotes")}
            onClick={onClose}
          />
        </div>
      </div>

      {listView(loaded, items.length) === "loading" ? (
        <div className="editor-empty" aria-busy="true">
          <Spinner />
        </div>
      ) : filtered.length === 0 ? (
        <div className="editor-empty">
          <div className="editor-empty-inner">
            <div className="muted">
              {items.length === 0
                ? t("media.noMedia")
                : t("media.noMatches")}
            </div>
            {items.length === 0 && (
              <>
                <div className="editor-empty-hint">
                  {t("media.emptyHint")}
                </div>
                <div className="media-empty-actions">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={busy}
                    onClick={() => setRecordOpen(true)}
                  >
                    {t("media.record")}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={() => void handleImport()}
                  >
                    {t("common.import")}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="media-grid">
          {filtered.map((item) => {
            const refs = usage.get(item.path) ?? 0;
            const canTx = isTranscribableAudioPath(item.path);
            return (
              <article key={item.path} className="media-card">
                <MediaThumb
                  item={item}
                  thumb={thumbs[item.path]}
                  audioSrc={audioSrcs[item.path]}
                  videoSrc={videoSrcs[item.path]}
                  onVisible={(path) => void loadThumb(path)}
                  onOpenLightbox={
                    thumbs[item.path]
                      ? () => {
                          const imageItems = filtered.filter(
                            (x) => thumbs[x.path],
                          );
                          const slides: LightboxSlide[] = imageItems.map(
                            (x) => ({
                              kind: "image",
                              src: thumbs[x.path]!,
                              alt: x.name,
                              mediaPath: x.path,
                            }),
                          );
                          const index = Math.max(
                            0,
                            imageItems.findIndex((x) => x.path === item.path),
                          );
                          setLightbox({ slides, index });
                        }
                      : undefined
                  }
                />
                <div className="media-card-body">
                  <div className="media-card-name" title={item.path}>
                    {item.name}
                  </div>
                  <div className="media-card-meta mono">
                    {formatBytes(item.sizeBytes)}
                    {refs > 0 &&
                      ` · ${t("common.notesCount", { count: refs })}`}
                    {item.remoteUrl
                      ? ` · ${t("media.remoteSynced")}`
                      : ""}
                  </div>
                  {item.remoteUrl && (
                    <a
                      className="media-remote-link muted"
                      href={item.remoteUrl}
                      target="_blank"
                      rel="noreferrer"
                      title={item.remoteUrl}
                    >
                      {t("media.remoteOpen")}
                    </a>
                  )}
                  <div className="media-card-actions">
                    <IconBtn
                      icon={Plus}
                      title={t("media.insertIntoNote")}
                      onClick={() => handleInsert(item)}
                    />
                    {remote?.configured && remote.awsCliPresent && (
                      <IconBtn
                        icon={CloudUpload}
                        title={
                          item.remoteUrl
                            ? t("media.reuploadS3")
                            : t("media.uploadS3")
                        }
                        disabled={uploadBusyPath === item.path || busy}
                        onClick={() => void handleUploadS3(item)}
                      />
                    )}
                    {canTx && (
                      <IconBtn
                        icon={Type}
                        title={t("media.transcribeLocal")}
                        disabled={txBusyPath === item.path}
                        onClick={() => void handleTranscribe(item)}
                      />
                    )}
                    {canTx && (
                      <IconBtn
                        icon={NotebookPen}
                        title={t("meeting.makeMeetingNote")}
                        disabled={Boolean(meetingFrom)}
                        onClick={() =>
                          setMeetingFrom({
                            path: item.path,
                            label: item.name,
                          })
                        }
                      />
                    )}
                    <IconBtn
                      icon={Trash2}
                      title={t("media.deleteMedia")}
                      danger
                      onClick={() => void handleDelete(item)}
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <AudioCaptureOverlay
        open={recordOpen}
        onClose={() => setRecordOpen(false)}
        onInsert={(md) => {
          if (!activeNotePath) {
            onError(t("dictation.openNoteForAudio"));
            setRecordOpen(false);
            return;
          }
          const next = noteContent.endsWith("\n")
            ? `${noteContent}${md}`
            : `${noteContent}\n\n${md}`;
          onInsertIntoNote(next);
          setRecordOpen(false);
        }}
        onError={onError}
        onSavedMedia={() => void refresh()}
      />
      <AudioCaptureOverlay
        open={Boolean(meetingFrom)}
        mode="meeting"
        existingMedia={meetingFrom}
        onClose={() => setMeetingFrom(null)}
        onInsert={() => {
          /* meeting writes its own note */
        }}
        onError={onError}
        onSavedMedia={() => void refresh()}
        onMeetingNoteReady={(path) => {
          setMeetingFrom(null);
          onOpenNote?.(path);
        }}
      />
      <Lightbox
        open={Boolean(lightbox)}
        slides={lightbox?.slides ?? []}
        index={lightbox?.index ?? 0}
        onIndexChange={(i) =>
          setLightbox((cur) => (cur ? { ...cur, index: i } : cur))
        }
        onClose={() => setLightbox(null)}
        onReveal={(mediaPath) => {
          void (async () => {
            const vault = await getVaultPath();
            if (!vault) return;
            await revealPath(absVaultPath(vault, mediaPath));
          })();
        }}
      />
      {dialog}
    </div>
  );
}
