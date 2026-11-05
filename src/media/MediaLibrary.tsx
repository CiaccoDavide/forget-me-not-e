import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  deleteMedia,
  listMedia,
  localVault,
  mediaSrc,
} from "../vault/api";
import type { MediaEntry } from "../vault/types";
import { appendImageMarkdown, formatBytes, mediaUsageCounts } from "./usage";

type Props = {
  activeNotePath: string | null;
  noteContent: string;
  onInsertIntoNote: (nextContent: string) => void;
  onClose: () => void;
  onError: (message: string) => void;
  refreshToken: number;
};

type ThumbMap = Record<string, string>;

export function MediaLibrary({
  activeNotePath,
  noteContent,
  onInsertIntoNote,
  onClose,
  onError,
  refreshToken,
}: Props) {
  const [items, setItems] = useState<MediaEntry[]>([]);
  const [thumbs, setThumbs] = useState<ThumbMap>({});
  const [usage, setUsage] = useState<Map<string, number>>(new Map());
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const list = await listMedia();
      setItems(list);
      const nextThumbs: ThumbMap = {};
      await Promise.all(
        list.map(async (item) => {
          try {
            nextThumbs[item.path] = await mediaSrc(item.path);
          } catch {
            // leave missing
          }
        }),
      );
      setThumbs(nextThumbs);
      setUsage(await mediaUsageCounts(list));
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  }, [onError]);

  useEffect(() => {
    void refresh();
  }, [refresh, refreshToken]);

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
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) return;
    setBusy(true);
    try {
      for (const file of images) {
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
      title: "Import images",
      filters: [
        {
          name: "Images",
          extensions: ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"],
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
      onError("Open a note before inserting media.");
      return;
    }
    onInsertIntoNote(appendImageMarkdown(noteContent, item.path, item.name));
  };

  const handleDelete = async (item: MediaEntry) => {
    const refs = usage.get(item.path) ?? 0;
    const msg =
      refs > 0
        ? `Delete ${item.name}? Referenced in ${refs} note(s).`
        : `Delete ${item.name}?`;
    if (!window.confirm(msg)) return;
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
          <div className="editor-title">Media library</div>
          <span className="muted" style={{ fontSize: "0.8rem" }}>
            {items.length} file{items.length === 1 ? "" : "s"}
          </span>
        </div>
        <div className="editor-toolbar-right">
          <input
            className="field media-search"
            placeholder="Search media"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void handleImport()}
          >
            Import
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Back to notes
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="editor-empty">
          <div className="muted">
            {items.length === 0
              ? "No media yet. Import or drop images here."
              : "No media matches your search."}
          </div>
        </div>
      ) : (
        <div className="media-grid">
          {filtered.map((item) => {
            const refs = usage.get(item.path) ?? 0;
            return (
              <article key={item.path} className="media-card">
                <div className="media-thumb">
                  {thumbs[item.path] ? (
                    <img src={thumbs[item.path]} alt={item.name} />
                  ) : (
                    <div className="media-thumb-fallback muted">No preview</div>
                  )}
                </div>
                <div className="media-card-body">
                  <div className="media-card-name" title={item.path}>
                    {item.name}
                  </div>
                  <div className="media-card-meta mono">
                    {formatBytes(item.sizeBytes)}
                    {refs > 0 &&
                      ` · ${refs} note${refs === 1 ? "" : "s"}`}
                  </div>
                  <div className="media-card-actions">
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => handleInsert(item)}
                    >
                      Insert
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-danger"
                      onClick={() => void handleDelete(item)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
