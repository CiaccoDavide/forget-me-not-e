import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NoteEditor } from "../editor/NoteEditor";
import { InsightView } from "../insight/InsightView";
import { MediaLibrary } from "../media/MediaLibrary";
import {
  buildVaultData,
  emptySearchCorpus,
  emptyVaultIndex,
  mergeTagAcrossVault,
  renameTagAcrossVault,
  tagKey,
} from "../meta";
import type { VaultIndex } from "../meta/types";
import { QuickOpen } from "../search/QuickOpen";
import { SearchPanel } from "../search/SearchPanel";
import type { SearchCorpus } from "../search/types";
import {
  cancelAutoSync,
  scheduleAutoSync,
  setAutoSyncEnabled,
  setAutoSyncListener,
  type AutoSyncStatus,
} from "../sync/autoSync";
import { SyncPanel } from "../sync/SyncPanel";
import {
  checkAndNotifyTasks,
  resetNotificationDedupe,
  startTaskNotificationLoop,
} from "../tasks/notifications";
import { scanVaultTasks, upcomingIncomplete } from "../tasks/scan";
import type { TaskItem } from "../tasks/types";
import { UpcomingStrip } from "../tasks/UpcomingStrip";
import {
  closeVault,
  localVault,
  readSettings,
  writeSettings,
} from "../vault/api";
import type { NoteEntry } from "../vault/types";

type Props = {
  vaultPath: string;
  onCloseVault: () => void;
};

type MainMode = "note" | "insight" | "library" | "sync";

export function Workspace({ vaultPath, onCloseVault }: Props) {
  const [notes, setNotes] = useState<NoteEntry[]>([]);
  const [index, setIndex] = useState<VaultIndex>(emptyVaultIndex);
  const [corpus, setCorpus] = useState<SearchCorpus>(emptySearchCorpus);
  const [filter, setFilter] = useState("");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upcoming, setUpcoming] = useState<TaskItem[]>([]);
  const [allTasks, setAllTasks] = useState<TaskItem[]>([]);
  const [mainMode, setMainMode] = useState<MainMode>("note");
  const [mediaRefreshToken, setMediaRefreshToken] = useState(0);
  const [autoSyncOnSave, setAutoSyncOnSave] = useState(false);
  const [autoSyncStatus, setAutoSyncStatus] = useState<AutoSyncStatus>({
    kind: "idle",
  });
  const [quickOpenOpen, setQuickOpenOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [revealLine, setRevealLine] = useState<number | null>(null);
  const saveTimer = useRef<number | null>(null);
  const contentRef = useRef(content);
  const activePathRef = useRef(activePath);
  const dirtyRef = useRef(dirty);
  const autoSyncOnSaveRef = useRef(autoSyncOnSave);

  contentRef.current = content;
  activePathRef.current = activePath;
  dirtyRef.current = dirty;
  autoSyncOnSaveRef.current = autoSyncOnSave;

  const refreshUpcoming = useCallback(async () => {
    try {
      const tasks = await scanVaultTasks();
      setAllTasks(tasks);
      setUpcoming(upcomingIncomplete(tasks));
    } catch {
      // ignore scan errors in the strip
    }
  }, []);

  const refreshIndex = useCallback(async (entries?: NoteEntry[]) => {
    try {
      const data = await buildVaultData(entries);
      setIndex(data.index);
      setCorpus(data.corpus);
    } catch {
      // keep previous index
    }
  }, []);

  const refreshNotes = useCallback(
    async (preferPath?: string | null) => {
      const list = await localVault.listNotes();
      setNotes(list);
      await refreshIndex(list);
      const preferred =
        preferPath && list.some((n) => n.path === preferPath)
          ? preferPath
          : list[0]?.path ?? null;
      return preferred;
    },
    [refreshIndex],
  );

  const openNote = useCallback(
    async (path: string, opts?: { line?: number }) => {
      const text = await localVault.readNote(path);
      setActivePath(path);
      setContent(text);
      setDirty(false);
      setMainMode("note");
      setRevealLine(opts?.line ?? null);
      const settings = await readSettings();
      await writeSettings({
        ...settings,
        lastNote: path,
      });
    },
    [],
  );

  const handleAutoSyncChange = useCallback(async (enabled: boolean) => {
    setAutoSyncOnSave(enabled);
    setAutoSyncEnabled(enabled);
    const settings = await readSettings();
    await writeSettings({
      ...settings,
      autoSyncOnSave: enabled,
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const settings = await readSettings();
        if (!cancelled) {
          const enabled = settings.autoSyncOnSave === true;
          setAutoSyncOnSave(enabled);
          setAutoSyncEnabled(enabled);
        }
        const preferred = await refreshNotes(settings.lastNote ?? null);
        if (!cancelled && preferred) {
          await openNote(preferred);
        }
        if (!cancelled) await refreshUpcoming();
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      }
    })();
    return () => {
      cancelled = true;
      cancelAutoSync();
    };
  }, [openNote, refreshNotes, refreshUpcoming]);

  useEffect(() => {
    let debounce: number | null = null;
    const unlisten = listen("vault-changed", () => {
      if (debounce) window.clearTimeout(debounce);
      debounce = window.setTimeout(() => {
        void refreshNotes(activePathRef.current);
        void refreshUpcoming();
        setMediaRefreshToken((n) => n + 1);
      }, 250);
    });
    return () => {
      void unlisten.then((fn) => fn());
      if (debounce) window.clearTimeout(debounce);
    };
  }, [refreshNotes, refreshUpcoming]);

  useEffect(() => {
    resetNotificationDedupe();
    const stop = startTaskNotificationLoop();
    return () => {
      stop();
      resetNotificationDedupe();
    };
  }, [vaultPath]);

  useEffect(() => {
    const unlisten = listen("reminders-check", () => {
      void checkAndNotifyTasks();
    });
    return () => {
      void unlisten.then((fn) => fn());
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;

      if (e.key.toLowerCase() === "p" && !e.shiftKey) {
        e.preventDefault();
        setSearchOpen(false);
        setQuickOpenOpen((open) => !open);
        return;
      }
      if (e.key.toLowerCase() === "f" && e.shiftKey) {
        e.preventDefault();
        setQuickOpenOpen(false);
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const persist = useCallback(async () => {
    const path = activePathRef.current;
    if (!path || !dirtyRef.current) return;
    setSaving(true);
    try {
      await localVault.writeNote(path, contentRef.current);
      setDirty(false);
      void refreshUpcoming();
      void refreshIndex();
      if (autoSyncOnSaveRef.current) {
        scheduleAutoSync();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }, [refreshIndex, refreshUpcoming]);

  const onContentChange = (value: string) => {
    setContent(value);
    setDirty(true);
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void persist();
    }, 500);
  };

  useEffect(() => {
    setAutoSyncListener(setAutoSyncStatus);
    return () => {
      setAutoSyncListener(null);
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      cancelAutoSync();
      setAutoSyncEnabled(false);
    };
  }, []);

  useEffect(() => {
    setAutoSyncEnabled(autoSyncOnSave);
  }, [autoSyncOnSave]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return notes.filter((n) => {
      const indexed = index.byPath.get(n.path);
      if (tagFilter) {
        const key = tagKey(tagFilter);
        if (!indexed?.tagKeys.includes(key)) return false;
      }
      if (categoryFilter) {
        if (
          (indexed?.category ?? "").toLowerCase() !==
          categoryFilter.toLowerCase()
        ) {
          return false;
        }
      }
      if (!q) return true;
      const hay = `${n.name} ${n.path} ${(indexed?.tags ?? []).join(" ")} ${
        indexed?.category ?? ""
      }`.toLowerCase();
      return hay.includes(q);
    });
  }, [filter, notes, index, tagFilter, categoryFilter]);

  const activeNote = notes.find((n) => n.path === activePath) ?? null;

  const handleNewNote = async () => {
    const name = window.prompt("New note name", "Untitled");
    if (!name) return;
    try {
      await persist();
      const created = await localVault.createNote(name);
      await refreshNotes(created.path);
      await openNote(created.path);
      await refreshUpcoming();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRename = async () => {
    if (!activePath) return;
    const nextName = window.prompt("Rename note to", activePath);
    if (!nextName || nextName === activePath) return;
    try {
      await persist();
      const renamed = await localVault.renameNote(activePath, nextName);
      await refreshNotes(renamed.path);
      await openNote(renamed.path);
      await refreshUpcoming();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDelete = async () => {
    if (!activePath) return;
    if (!window.confirm(`Delete ${activePath}?`)) return;
    try {
      await localVault.deleteNote(activePath);
      const next = await refreshNotes(null);
      if (next) await openNote(next);
      else {
        setActivePath(null);
        setContent("");
        setDirty(false);
      }
      await refreshUpcoming();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleClose = async () => {
    await persist();
    cancelAutoSync();
    setAutoSyncEnabled(false);
    await closeVault();
    onCloseVault();
  };

  const autoSyncHint = useMemo(() => {
    switch (autoSyncStatus.kind) {
      case "scheduled":
        return "Sync soon…";
      case "syncing":
        return "Syncing…";
      case "ok":
        return "Synced";
      case "error":
        return autoSyncStatus.message;
      default:
        return null;
    }
  }, [autoSyncStatus]);

  const handleRenameTag = async (from: string) => {
    const to = window.prompt(`Rename tag “${from}” to`, from);
    if (!to || to.trim() === from) return;
    try {
      await persist();
      await renameTagAcrossVault(from, to.trim());
      await refreshNotes(activePathRef.current);
      if (activePathRef.current) {
        const text = await localVault.readNote(activePathRef.current);
        setContent(text);
        setDirty(false);
      }
      if (tagFilter && tagKey(tagFilter) === tagKey(from)) {
        setTagFilter(to.trim());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleMergeTag = async (from: string) => {
    const into = window.prompt(`Merge tag “${from}” into`);
    if (!into || !into.trim()) return;
    try {
      await persist();
      await mergeTagAcrossVault(from, into.trim());
      await refreshNotes(activePathRef.current);
      if (activePathRef.current) {
        const text = await localVault.readNote(activePathRef.current);
        setContent(text);
        setDirty(false);
      }
      if (tagFilter && tagKey(tagFilter) === tagKey(from)) {
        setTagFilter(into.trim());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const shortPath =
    vaultPath.length > 42 ? `…${vaultPath.slice(-40)}` : vaultPath;

  return (
    <div className="app-shell-main">
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="brand-mark">
            Take me <span>note</span>
          </div>
          <div className="sidebar-toolbar">
            <input
              className="field"
              placeholder="Filter notes"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-icon"
              title="New note"
              onClick={handleNewNote}
            >
              +
            </button>
          </div>
          <div className="mode-segmented">
            <button
              type="button"
              className={mainMode === "insight" ? "active" : ""}
              onClick={() => setMainMode("insight")}
            >
              Insight
            </button>
            <button
              type="button"
              className={mainMode === "library" ? "active" : ""}
              onClick={() => setMainMode("library")}
            >
              Library
            </button>
            <button
              type="button"
              className={mainMode === "sync" ? "active" : ""}
              onClick={() => setMainMode("sync")}
            >
              Sync
            </button>
          </div>
          {(tagFilter || categoryFilter) && (
            <button
              type="button"
              className="clear-filters"
              onClick={() => {
                setTagFilter(null);
                setCategoryFilter(null);
              }}
            >
              Clear filters
            </button>
          )}
          {(index.tags.length > 0 || index.categories.length > 0) && (
            <div className="filter-chips">
              {index.categories.slice(0, 8).map((cat) => (
                <button
                  key={`c-${cat.label}`}
                  type="button"
                  className={`pill ${
                    categoryFilter?.toLowerCase() === cat.label.toLowerCase()
                      ? "active"
                      : ""
                  }`}
                  onClick={() =>
                    setCategoryFilter((cur) =>
                      cur?.toLowerCase() === cat.label.toLowerCase()
                        ? null
                        : cat.label,
                    )
                  }
                >
                  {cat.label}
                </button>
              ))}
              {index.tags.slice(0, 12).map((tag) => (
                <button
                  key={`t-${tag.key}`}
                  type="button"
                  className={`pill ${
                    tagFilter && tagKey(tagFilter) === tag.key ? "active" : ""
                  }`}
                  onClick={() =>
                    setTagFilter((cur) =>
                      cur && tagKey(cur) === tag.key ? null : tag.label,
                    )
                  }
                >
                  #{tag.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="note-list">
          {filtered.map((note) => {
            const meta = index.byPath.get(note.path);
            return (
              <button
                key={note.path}
                type="button"
                className={`note-item ${
                  note.path === activePath && mainMode === "note" ? "active" : ""
                }`}
                onClick={async () => {
                  await persist();
                  await openNote(note.path);
                }}
              >
                <span className="note-item-title">{note.name}</span>
                <span className="note-item-path">{note.path}</span>
                {(meta?.category || (meta?.tags.length ?? 0) > 0) && (
                  <span className="note-item-meta">
                    {meta?.category && (
                      <span className="pill tiny">{meta.category}</span>
                    )}
                    {meta?.tags.slice(0, 3).map((t) => (
                      <span key={t} className="pill tiny">
                        #{t}
                      </span>
                    ))}
                  </span>
                )}
              </button>
            );
          })}
          {filtered.length === 0 && (
            <div
              className="muted"
              style={{ padding: "0.75rem", fontSize: "0.85rem" }}
            >
              No notes match.
            </div>
          )}
        </div>

        <UpcomingStrip
          tasks={upcoming}
          onOpenNote={async (path) => {
            await persist();
            await openNote(path);
          }}
        />

        <div className="sidebar-footer">
          <span className="path" title={vaultPath}>
            {shortPath}
          </span>
          {autoSyncHint && (
            <span
              className="muted"
              style={{ fontSize: "0.72rem" }}
              title={
                autoSyncStatus.kind === "error"
                  ? autoSyncStatus.message
                  : undefined
              }
            >
              {autoSyncHint}
            </span>
          )}
          <button type="button" className="btn btn-ghost" onClick={handleClose}>
            Close
          </button>
        </div>
      </aside>

      {mainMode === "insight" ? (
        <InsightView
          index={index}
          tasks={allTasks}
          activePath={activePath}
          onOpenNote={async (path) => {
            await persist();
            await openNote(path);
          }}
          onFilterTag={setTagFilter}
          onFilterCategory={setCategoryFilter}
          onRenameTag={handleRenameTag}
          onMergeTag={handleMergeTag}
          onClose={() => setMainMode("note")}
        />
      ) : mainMode === "library" ? (
        <MediaLibrary
          activeNotePath={activePath}
          noteContent={content}
          refreshToken={mediaRefreshToken}
          onError={setError}
          onClose={() => setMainMode("note")}
          onInsertIntoNote={(next) => {
            if (!activePath) {
              setError("Open a note before inserting media.");
              return;
            }
            onContentChange(next);
            setMainMode("note");
          }}
        />
      ) : mainMode === "sync" ? (
        <SyncPanel
          onClose={() => setMainMode("note")}
          autoSyncOnSave={autoSyncOnSave}
          onAutoSyncChange={(enabled) => void handleAutoSyncChange(enabled)}
          autoSyncStatus={autoSyncStatus}
        />
      ) : activeNote ? (
        <NoteEditor
          notePath={activeNote.path}
          noteName={activeNote.name}
          content={content}
          onContentChange={onContentChange}
          onSaved={() => {
            setDirty(true);
            if (saveTimer.current) window.clearTimeout(saveTimer.current);
            saveTimer.current = window.setTimeout(() => {
              void persist();
            }, 200);
          }}
          onRename={handleRename}
          onDelete={handleDelete}
          dirty={dirty}
          saving={saving}
          revealLine={revealLine}
          onRevealLineDone={() => setRevealLine(null)}
        />
      ) : (
        <div className="editor-pane">
          <div className="editor-empty">
            <div>
              <div className="brand-mark" style={{ marginBottom: "0.5rem" }}>
                Take me <span>note</span>
              </div>
              <div className="muted">Create a note to start writing.</div>
              <button
                type="button"
                className="btn btn-primary"
                style={{ marginTop: "1rem" }}
                onClick={handleNewNote}
              >
                New note
              </button>
            </div>
          </div>
        </div>
      )}

      {quickOpenOpen && (
        <QuickOpen
          notes={notes}
          onClose={() => setQuickOpenOpen(false)}
          onSelect={(path) => {
            setQuickOpenOpen(false);
            void (async () => {
              await persist();
              await openNote(path);
            })();
          }}
        />
      )}

      {searchOpen && (
        <SearchPanel
          corpus={corpus}
          onClose={() => setSearchOpen(false)}
          onSelect={(path, lineIndex) => {
            setSearchOpen(false);
            void (async () => {
              await persist();
              await openNote(path, { line: lineIndex });
            })();
          }}
        />
      )}

      {error && (
        <div
          style={{
            position: "fixed",
            left: "50%",
            bottom: "1rem",
            transform: "translateX(-50%)",
            background: "var(--panel-solid)",
            border: "1px solid var(--danger)",
            color: "var(--danger)",
            padding: "0.55rem 0.85rem",
            borderRadius: 8,
            zIndex: 6,
            fontSize: "0.85rem",
          }}
        >
          {error}
          <button
            type="button"
            className="btn btn-ghost"
            style={{ marginLeft: "0.5rem" }}
            onClick={() => setError(null)}
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
