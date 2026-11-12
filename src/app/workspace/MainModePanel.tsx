/* eslint-disable @typescript-eslint/no-explicit-any */
/** Main-mode panel switch extracted from Workspace (#80). */
import { BoardView } from "../../board/BoardView";
import { BrandMark } from "../../ui/BrandMark";
import { CalendarView } from "../../calendar/CalendarView";
import { CanvasBoard } from "../../canvas";
import { ErrorBoundary } from "../../ui/ErrorBoundary";
import { FocusPanel } from "../../focus/FocusPanel";
import { InsightView } from "../../insight/InsightView";
import { MediaLibrary } from "../../media/MediaLibrary";
import { MorningBrief } from "../MorningBrief";
import { NewsView } from "../../news/NewsView";
import { NoteEditor } from "../../editor/NoteEditor";
import { WeatherView } from "../../weather/WeatherView";
import { RelaxView } from "../../relax";
import { ReviewPanel, collectCardsFromDocs } from "../../cards";
import { SettingsPanel } from "../SettingsPanel";
import { SyncPanel } from "../../sync/SyncPanel";
import { TrashPanel } from "../TrashPanel";
import { dailyNotePath } from "../../calendar/dailyNote";
import { dayKey } from "../../calendar/dates";
import { folderAncestorPaths } from "../../vault/breadcrumb";
import { hasCanvasFence, replaceCanvasFence, emptyCanvasDoc } from "../../canvas";
import { joinFolder } from "../../vault/tree";
import { localVault } from "../../vault/api";
import { setBriefPrefs } from "../config";
import { useWorkspaceCtx } from "./WorkspaceCtx";
import { OnboardingHost } from "../onboarding/OnboardingHost";
import type { OnboardingStepId } from "../onboarding/checklist";
import { STARTER_WELCOME } from "../onboarding/starterNotes";

export function MainModePanel() {
    const {
    activeNote, activePath, activePathRef, allEvents, allTasks,
    assistOpenRequest, assistRecipes, autoSyncOnSave, autoSyncStatus, boardOpen,
    calendarTasks, clipWebPage, commandOpen, content, corpus,
    createWikiNote, defaultNoteTemplateId, dirty, dirtyRef, editorSpellcheck,
    editorViewMode, fileInboxChunk, focusLaunch, folders, fontSize,
    gitUserEmail, gitUserName, handleAutoSyncChange, handleBoardSetCardDue, handleCreateTimedEvent,
    handleDailyNoteRef, handleDelete, handleDuplicate, handleEditorPrefsChange, handleGitIdentityChange,
    handleLinkedTaskComplete, handleMergeTag, handleNewNote, handleNoteTemplateChange, handleNoteTemplatesChange,
    handleReadableChange, handleRename, handleRenameTag, handleRevealNote, handleUpdateTimedEvent,
    handleViewModeChange, handleWrapUnlinked, handleZenChange, handleZenTypewriterChange, inboxPath,
    index, mainMode, mediaRefreshToken, noteTemplate, noteTemplates,
    notes, notesRef, onContentChange, openNote, openOrCreateDailyNote, offerRollover,
    openOrCreateWeeklyNote, persist, pinnedNotes, readableMode, refreshAssistRecipes,
    refreshNotes, refreshUpcoming, revealCursor, revealLine, saveDebounceMs, saveTimer,
    saving, selectedFolderPath, setBoardOpen, setCategoryFilter, setContent,
    setDirty, setEditorSpellcheck, setError, setExpandedFolders, setFocusLaunch,
    setMainMode, setMediaRefreshToken, setOkMsg, pushUndo, setQuickOpenOpen, setQuickOpenCommands, setRevealCursor, setRevealLine, setSelectedFolderPath,
    setSettingsFocusSection, setShortcutsOpen, setSyncConflictSession, setTagFilter, setTaskBoard,
    settingsFocusSection, showInFolderLabel, syncConflictSession, t, tabWidth,
    togglePinnedNote, vaultPath, zenMode, zenTypewriter,
    allowSplit, onPhoneBackToNotes,
  } = useWorkspaceCtx();
  const insertIntoDaily = async (markdown: string) => {
    const key = dayKey(new Date());
    const path = dailyNotePath(key);
    await persist();
    const exists = notesRef.current.some((n: any) => n.path === path);
    if (!exists) {
      try {
        const { createNoteFromTemplate } = await import(
          "../../templates/createFromTemplate"
        );
        await createNoteFromTemplate({
          path,
          purpose: "daily",
          dayKey: key,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!/already exists/i.test(msg)) throw err;
      }
    }
    const body = await localVault.readNote(path);
    const next = body.endsWith("\n")
      ? `${body}\n${markdown.trim()}\n`
      : `${body}\n\n${markdown.trim()}\n`;
    await localVault.writeNote(path, next);
    await refreshNotes(path);
    await openNote(path);
    setMainMode("note");
  };

  const handleOnboardingStep = (id: OnboardingStepId) => {
    if (id === "write") {
      void openOrCreateDailyNote(dayKey(new Date()));
      return;
    }
    if (id === "link") {
      const welcome = notes.find(
        (n: any) => n.path.replace(/\\/g, "/") === STARTER_WELCOME,
      );
      if (welcome) {
        void (async () => {
          await persist();
          await openNote(welcome.path);
          setMainMode("note");
        })();
      } else {
        void handleNewNote();
      }
      return;
    }
    if (id === "due") {
      const welcome = notes.find(
        (n: any) => n.path.replace(/\\/g, "/") === STARTER_WELCOME,
      );
      if (welcome) {
        void (async () => {
          await persist();
          await openNote(welcome.path);
          setMainMode("note");
        })();
      } else {
        void openOrCreateDailyNote(dayKey(new Date()));
      }
      return;
    }
    if (id === "commands") {
      setMainMode("note");
      setQuickOpenCommands(false);
      setQuickOpenOpen(true);
      return;
    }
    if (id === "backup") {
      setMainMode("sync");
    }
  };

  return (
      <ErrorBoundary area={`panel:${mainMode}`} resetKeys={[mainMode, activePath]}>
      {mainMode === "brief" ? (
        <MorningBrief
          dayKey={dayKey(new Date())}
          tasks={allTasks}
          events={allEvents}
          pinnedNotes={pinnedNotes}
          noteExists={(path) => notes.some((n: any) => n.path === path)}
          onOpenTask={(notePath, lineIndex) => {
            void (async () => {
              await persist();
              await openNote(notePath, { line: lineIndex });
              setMainMode("note");
            })();
          }}
          onOpenNote={(path) => {
            void (async () => {
              await persist();
              await openNote(path);
              setMainMode("note");
            })();
          }}
          onOpenOrCreateDaily={(key) => {
            void openOrCreateDailyNote(key);
          }}
          onDismissToday={() => {
            const today = dayKey(new Date());
            void setBriefPrefs({ showOnOpen: true, dismissedDay: today })
              .then(() => setMainMode("note"))
              .catch((err) =>
                setError(err instanceof Error ? err.message : String(err)),
              );
          }}
          onOpenNotes={() => setMainMode("note")}
          onCarryOverTasks={() => {
            void offerRollover({ forceAsk: true });
          }}
          onNeedReadAloudVoice={() => {
            setSettingsFocusSection("readAloud");
            setMainMode("settings");
          }}
          onOpenWeatherSettings={() => {
            setSettingsFocusSection("weather");
            setMainMode("settings");
          }}
          onOpenWeatherPanel={() => setMainMode("weather")}
          onOpenNewsPanel={() => setMainMode("news")}
          onOpenVaultDoctor={() => {
            setSettingsFocusSection("vaultHealth");
            setMainMode("settings");
          }}
          onError={setError}
          onInsertIntoDaily={insertIntoDaily}
          onboardingNotes={notes}
          onboardingCorpusDocs={corpus.docs}
          onOnboardingStep={handleOnboardingStep}
        />
      ) : mainMode === "insight" ? (
        <InsightView
          index={index}
          notes={notes}
          tasks={allTasks}
          folders={folders}
          activePath={activePath}
          onOpenNote={async (path) => {
            await persist();
            await openNote(path);
          }}
          onOpenDaily={(key) => {
            void openOrCreateDailyNote(key);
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
              setError(t("media.openNoteFirst"));
              return;
            }
            onContentChange(next);
            setMainMode("note");
          }}
          onOpenNote={(path) => {
            void (async () => {
              await persist();
              await openNote(path);
              setMainMode("note");
            })();
          }}
        />
      ) : mainMode === "review" ? (
        <ReviewPanel
          cards={collectCardsFromDocs(
            corpus.docs.map((d: any) => ({
              path: d.path,
              body: d.lines.join("\n"),
            })),
          )}
          activePath={activePath}
          onClose={() => setMainMode("note")}
          onOpenNote={(path) => {
            void (async () => {
              await persist();
              await openNote(path);
              setMainMode("note");
            })();
          }}
        />
      ) : mainMode === "board" ? (
        <BoardView
          tasks={allTasks}
          activeNotePath={activePath}
          onClose={() => setMainMode("note")}
          onUndoable={({ message, undo }) => pushUndo(message, undo)}
          onError={setError}
          onBoardChange={setTaskBoard}
          onSetCardDue={handleBoardSetCardDue}
          onOpenNote={async (path, opts) => {
            await persist();
            await openNote(path, { line: opts?.line });
            setMainMode("note");
          }}
        />
      ) : mainMode === "calendar" ? (
        <CalendarView
          tasks={calendarTasks}
          events={allEvents}
          onClose={() => setMainMode("note")}
          onError={setError}
          onImported={() => {
            void (async () => {
              await refreshNotes();
              await refreshUpcoming();
            })();
          }}
          onOpenDailyNote={(key) => {
            void openOrCreateDailyNote(key);
          }}
          onOpenWeeklyNote={(weekKey) => {
            void openOrCreateWeeklyNote(weekKey);
          }}
          onCreateTimedEvent={(payload) => {
            void handleCreateTimedEvent(payload);
          }}
          onUpdateTimedEvent={(payload) => {
            void handleUpdateTimedEvent(payload);
          }}
          onOpenTask={(task) => {
            void (async () => {
              if (!task.notePath) return;
              if (task.notePath.startsWith("__board__/")) {
                setMainMode("board");
                return;
              }
              await persist();
              await openNote(task.notePath, {
                line: task.lineIndex >= 0 ? task.lineIndex : undefined,
              });
              setMainMode("note");
            })();
          }}
          onOpenEvent={(event) => {
            void (async () => {
              if (!event.notePath) return;
              await persist();
              await openNote(event.notePath, { line: event.lineIndex });
              setMainMode("note");
            })();
          }}
        />
      ) : mainMode === "focus" ? (
        <FocusPanel
          key={`${focusLaunch?.action ?? ""}:${focusLaunch?.linkedNotePath ?? ""}:${focusLaunch?.linkedLineIndex ?? ""}:${focusLaunch?.initialMs ?? focusLaunch?.targetMs ?? focusLaunch?.initialMinutes ?? ""}:${focusLaunch?.kind ?? ""}:${focusLaunch?.label ?? ""}`}
          onClose={() => {
            setFocusLaunch(null);
            setMainMode("note");
          }}
          initialMinutes={focusLaunch?.initialMinutes}
          initialMs={focusLaunch?.initialMs}
          linkedNotePath={focusLaunch?.linkedNotePath}
          linkedLineIndex={focusLaunch?.linkedLineIndex}
          autoStartCountdown={focusLaunch?.autoStartCountdown}
          action={focusLaunch?.action}
          kind={focusLaunch?.kind}
          workMs={focusLaunch?.workMs}
          breakMs={focusLaunch?.breakMs}
          targetMs={focusLaunch?.targetMs}
          label={focusLaunch?.label}
          onLinkedTaskComplete={(info) => {
            void handleLinkedTaskComplete(info);
          }}
        />
      ) : mainMode === "sync" ? (
        <SyncPanel
          onClose={() => {
            setSyncConflictSession(false);
            setMainMode("note");
          }}
          autoSyncOnSave={autoSyncOnSave}
          onAutoSyncChange={(enabled) => void handleAutoSyncChange(enabled)}
          autoSyncStatus={autoSyncStatus}
          vaultPath={vaultPath}
          openConflictSession={syncConflictSession}
          onOpenNote={(path) => {
            void (async () => {
              await persist();
              await openNote(path);
              setMainMode("note");
            })();
          }}
        />
      ) : mainMode === "settings" ? (
        <SettingsPanel
          onClose={() => {
            setSettingsFocusSection(null);
            setMainMode("note");
          }}
          focusSection={settingsFocusSection}
          noteTemplate={noteTemplate}
          onNoteTemplateChange={(template) =>
            void handleNoteTemplateChange(template)
          }
          noteTemplates={noteTemplates}
          defaultNoteTemplateId={defaultNoteTemplateId}
          onNoteTemplatesChange={(templates, defaultId) =>
            void handleNoteTemplatesChange(templates, defaultId)
          }
          onAssistRecipesChange={() => void refreshAssistRecipes()}
          vaultPath={vaultPath}
          onNotesRefresh={async () => {
            await refreshNotes(activePathRef.current);
          }}
          gitUserName={gitUserName}
          gitUserEmail={gitUserEmail}
          onGitIdentityChange={(name, email) =>
            void handleGitIdentityChange(name, email)
          }
          fontSize={fontSize}
          tabWidth={tabWidth}
          saveDebounceMs={saveDebounceMs}
          onEditorPrefsChange={handleEditorPrefsChange}
          onSpellcheckChange={setEditorSpellcheck}
          onOpenNote={(path, opts) => {
            void (async () => {
              await persist();
              await openNote(path, { line: opts?.line });
              setMainMode("note");
            })();
          }}
          notes={notes}
          folders={folders}
          vaultIndex={index}
        />
      ) : mainMode === "news" ? (
        <NewsView
          onClose={() => setMainMode("note")}
          onError={setError}
          onOk={(msg) => setOkMsg(msg)}
          onClipArticle={(url) => clipWebPage(url, false)}
          onOpenSettings={() => {
            setSettingsFocusSection("news");
            setMainMode("settings");
          }}
        />
      ) : mainMode === "weather" ? (
        <WeatherView
          onClose={() => setMainMode("note")}
          onError={setError}
          onOk={(msg) => setOkMsg(msg)}
        />
      ) : mainMode === "relax" ? (
        <RelaxView
          onClose={() => setMainMode("note")}
          onOpenFocus={() => setMainMode("focus")}
          onInsertIntoDaily={insertIntoDaily}
          onNeedReadAloudVoice={() => {
            setSettingsFocusSection("readAloud");
            setMainMode("settings");
          }}
          onOk={(msg) => setOkMsg(msg)}
          onError={setError}
        />
      ) : mainMode === "trash" ? (
        <TrashPanel
          onClose={() => setMainMode("note")}
          onRestored={(path) => {
            void (async () => {
              await refreshNotes(path);
              await openNote(path);
              await refreshUpcoming();
              setMainMode("note");
            })();
          }}
        />
      ) : activeNote && boardOpen ? (
        <CanvasBoard
          markdown={content}
          saveDebounceMs={saveDebounceMs}
          onMarkdownChange={(next) => {
            onContentChange(next);
            setDirty(true);
            if (saveTimer.current) window.clearTimeout(saveTimer.current);
            saveTimer.current = window.setTimeout(() => {
              void persist();
            }, saveDebounceMs);
          }}
          onClose={() => setBoardOpen(false)}
        />
      ) : activeNote ? (
        <NoteEditor
          notePath={activeNote.path}
          noteName={activeNote.name}
          onSelectFolder={(folderPath) => {
            setSelectedFolderPath(folderPath);
            if (folderPath) {
              setExpandedFolders((prev: any) => {
                const next = new Set(prev);
                for (const p of folderAncestorPaths(folderPath)) {
                  next.add(p);
                }
                return next;
              });
            }
          }}
          content={content}
          notes={notes}
          indexedNotes={index.notes}
          viewMode={editorViewMode}
          onViewModeChange={handleViewModeChange}
          allowSplit={allowSplit !== false}
          onBack={onPhoneBackToNotes}
          readable={readableMode}
          onReadableChange={handleReadableChange}
          zen={zenMode}
          onZenChange={handleZenChange}
          zenTypewriter={zenTypewriter}
          onZenTypewriterChange={handleZenTypewriterChange}
          onContentChange={onContentChange}
          onSaved={() => {
            dirtyRef.current = true;
            setDirty(true);
            if (saveTimer.current) window.clearTimeout(saveTimer.current);
            saveTimer.current = window.setTimeout(() => {
              void persist();
            }, 200);
          }}
          onRename={handleRename}
          onDuplicate={() => void handleDuplicate()}
          onReveal={() => void handleRevealNote()}
          revealLabel={showInFolderLabel}
          onDelete={handleDelete}
          onOpenNote={(path, opts) => {
            void (async () => {
              await persist();
              await openNote(path, { line: opts?.line });
            })();
          }}
          vaultIndex={index}
          tasks={allTasks}
          events={allEvents}
          onCreateWiki={(target) => {
            void createWikiNote(target);
          }}
          onError={setError}
          dirty={dirty}
          saving={saving}
          fontSize={fontSize}
          tabWidth={tabWidth}
          spellcheck={editorSpellcheck}
          revealLine={revealLine}
          onRevealLineDone={() => setRevealLine(null)}
          revealCursor={revealCursor}
          onRevealCursorDone={() => setRevealCursor(null)}
          onStartFocus={(ms, opts) => {
            setFocusLaunch({
              initialMs: ms,
              linkedNotePath: activeNote.path,
              linkedLineIndex: opts?.lineIndex ?? null,
              autoStartCountdown: true,
            });
            setMainMode("focus");
          }}
          onMediaSaved={() => setMediaRefreshToken((n: any) => n + 1)}
          onOpenBoard={() => {
            if (!hasCanvasFence(content)) {
              const next = replaceCanvasFence(content, emptyCanvasDoc());
              onContentChange(next);
              setDirty(true);
            }
            setBoardOpen(true);
          }}
          onOpenLibrary={() => setMainMode("library")}
          modifiedMs={activeNote.modifiedMs}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          holdDictateEnabled={!commandOpen}
          assistOpenRequest={assistOpenRequest}
          onOpenReadAloudSettings={() => {
            setSettingsFocusSection("readAloud");
            setMainMode("settings");
          }}
          pinned={pinnedNotes.includes(activeNote.path)}
          onTogglePin={() => void togglePinnedNote(activeNote.path)}
          noteTemplates={noteTemplates}
          assistRecipes={assistRecipes}
          corpus={corpus}
          onAssistMessage={(msg) => {
            setError(null);
            setOkMsg(msg, 2800);
          }}
          assistActionHandlers={{
            createNote: async (title, template) => {
              await persist();
              const name = title?.trim() || t("common.untitled");
              const path = joinFolder(selectedFolderPath, name);
              const { createNoteFromTemplate } = await import(
                "../../templates/createFromTemplate"
              );
              const created = await createNoteFromTemplate({
                path,
                purpose: "note",
                templateId: template ?? null,
              });
              if (selectedFolderPath) {
                setExpandedFolders((prev: any) =>
                  new Set(prev).add(selectedFolderPath),
                );
              }
              await refreshNotes(created.entry.path);
              await openNote(created.entry.path, {
                cursor: created.cursorOffset,
              });
              setMainMode("note");
            },
            openDaily: async () => {
              handleDailyNoteRef.current();
            },
            appendToNote: async (path, markdown) => {
              const cleaned = path.trim().replace(/\\/g, "/");
              if (!cleaned) throw new Error(t("assist.actionsBadPath"));
              let body: string;
              try {
                body = await localVault.readNote(cleaned);
              } catch {
                throw new Error(
                  t("commands.noteNotFound", { query: cleaned }),
                );
              }
              const next = body.endsWith("\n")
                ? `${body}${markdown.trim()}\n`
                : `${body}\n\n${markdown.trim()}\n`;
              await localVault.writeNote(cleaned, next);
              await refreshNotes(cleaned);
              if (activePathRef.current === cleaned) {
                setContent(next);
                setDirty(false);
              }
            },
            addChecklistItem: async (path, label, dueIso) => {
              const cleaned = path.trim().replace(/\\/g, "/");
              if (!cleaned) throw new Error(t("assist.actionsBadPath"));
              const text = label.trim();
              if (!text) throw new Error(t("assist.actionsBadLabel"));
              let line = `- [ ] ${text}`;
              const due = dueIso?.trim();
              if (due) line += ` @due(${due})`;
              let body: string;
              try {
                body = await localVault.readNote(cleaned);
              } catch {
                throw new Error(
                  t("commands.noteNotFound", { query: cleaned }),
                );
              }
              const next = body.endsWith("\n")
                ? `${body}${line}\n`
                : `${body}\n${line}\n`;
              await localVault.writeNote(cleaned, next);
              await refreshNotes(cleaned);
              if (activePathRef.current === cleaned) {
                setContent(next);
                setDirty(false);
              }
            },
          }}
          onWrapUnlinked={(hit) => {
            void handleWrapUnlinked(hit);
          }}
          isInboxNote={
            activeNote.path.replace(/\\/g, "/") ===
            inboxPath.replace(/\\/g, "/")
          }
          onFileInbox={(target, ctx) => {
            void fileInboxChunk(target, ctx);
          }}
        />
      ) : (
        <div className="editor-pane">
          <div className="editor-empty">
            <div className="editor-empty-inner">
              <BrandMark />
              <div className="muted">{t("vault.createNoteToStart")}</div>
              <div className="editor-empty-hint">{t("vault.emptyEditorHint")}</div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleNewNote}
              >
                {t("vault.newNote")}
              </button>
              <div className="tmn-prose-block">
                <OnboardingHost
                  notes={notes}
                  tasks={allTasks}
                  corpusDocs={corpus.docs}
                  onStep={handleOnboardingStep}
                />
              </div>
            </div>
          </div>
        </div>
      )}
      </ErrorBoundary>
  );
}
