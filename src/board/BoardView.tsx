import {
  ArrowLeft,
  CalendarDays,
  Link2,
  Plus,
  Trash2,
} from "lucide-react";
import { Modal } from "../ui/Modal";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFormFactor } from "../app/platform";
import { IconBtn } from "../ui/IconBtn";
import { useDialog } from "../ui/useDialog";
import type { TaskItem } from "../tasks/types";
import { filterOpenTasks } from "../tasks/filters";
import { readTaskBoard, writeTaskBoard } from "./api";
import {
  activeColumns,
  addCard,
  addColumn,
  archiveCard,
  archiveColumn,
  cardFromTask,
  cardsInColumn,
  moveCard,
  renameColumn,
  updateCard,
} from "./boardOps";
import type { TaskBoard, TaskBoardCard } from "./types";
import "./board.css";
import { snapColumnIndex } from "./columnSnap";

type Props = {
  tasks: TaskItem[];
  activeNotePath: string | null;
  onOpenNote: (path: string, opts?: { line?: number }) => void;
  onClose: () => void;
  onBoardChange?: (board: TaskBoard) => void;
  onSetCardDue: (
    card: TaskBoardCard,
    dueIso: string | null,
  ) => Promise<TaskBoardCard>;
  onError?: (message: string) => void;
  onUndoable?: (opts: {
    message: string;
    undo: () => Promise<void>;
  }) => void;
};

export function BoardView({
  tasks,
  activeNotePath,
  onOpenNote,
  onClose,
  onBoardChange,
  onSetCardDue,
  onError,
  onUndoable,
}: Props) {
  const { t } = useTranslation();
  const { prompt, dialog } = useDialog();
  const formFactor = useFormFactor();
  const allowHtml5Drag = formFactor === "desktop";
  // Phone (#200): one column per screen, snapped, with a dot indicator.
  const phone = formFactor === "phone";
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [activeColumn, setActiveColumn] = useState(0);
  const [board, setBoard] = useState<TaskBoard | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragCardId, setDragCardId] = useState<string | null>(null);
  const [pickerCardId, setPickerCardId] = useState<string | null>(null);
  const [pickerQuery, setPickerQuery] = useState("");

  const persist = useCallback(
    async (next: TaskBoard) => {
      setBoard(next);
      onBoardChange?.(next);
      try {
        await writeTaskBoard(next);
      } catch (e) {
        onError?.(e instanceof Error ? e.message : String(e));
      }
    },
    [onBoardChange, onError],
  );

  useEffect(() => {
    let cancelled = false;
    void readTaskBoard()
      .then((b) => {
        if (!cancelled) {
          setBoard(b);
          onBoardChange?.(b);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          onError?.(e instanceof Error ? e.message : String(e));
        }
      });
    return () => {
      cancelled = true;
    };
    // load once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const columns = useMemo(
    () => (board ? activeColumns(board) : []),
    [board],
  );

  const openTasks = useMemo(
    () => filterOpenTasks(tasks, { due: "all", q: pickerQuery }),
    [tasks, pickerQuery],
  );

  const apply = async (mut: (b: TaskBoard) => TaskBoard) => {
    if (!board || busy) return;
    setBusy(true);
    try {
      await persist(mut(board));
    } finally {
      setBusy(false);
    }
  };

  const onAddCard = async (columnId: string) => {
    const title = await prompt(t("board.newCard"), "", t("board.cardTitlePrompt"));
    if (!title?.trim()) return;
    await apply((b) => addCard(b, columnId, title.trim()));
  };

  const onAddColumn = async () => {
    const title = await prompt(
      t("board.newColumn"),
      "",
      t("board.columnTitlePrompt"),
    );
    if (!title?.trim()) return;
    await apply((b) => addColumn(b, title.trim()));
  };

  const onRenameColumn = async (columnId: string, current: string) => {
    const title = await prompt(
      t("board.renameColumn"),
      current,
      t("board.columnTitlePrompt"),
    );
    if (!title?.trim() || title.trim() === current) return;
    await apply((b) => renameColumn(b, columnId, title.trim()));
  };

  const moveCardTo = async (
    cardId: string,
    columnId: string,
    beforeCardId?: string | null,
  ) => {
    if (!board) return;
    const prev = board;
    setDragCardId(null);
    await apply((b) => moveCard(b, cardId, columnId, beforeCardId));
    onUndoable?.({
      message: t("undo.boardMoved"),
      undo: async () => {
        await persist(prev);
      },
    });
  };

  const onDropOnColumn = async (
    columnId: string,
    beforeCardId?: string | null,
  ) => {
    if (!dragCardId) return;
    await moveCardTo(dragCardId, columnId, beforeCardId);
  };

  const openCard = (card: TaskBoardCard) => {
    if (card.notePath) {
      onOpenNote(card.notePath, {
        line: card.taskRef?.lineIndex,
      });
      return;
    }
  };

  const attachActiveNote = async (cardId: string) => {
    if (!activeNotePath) {
      onError?.(t("board.noActiveNote"));
      return;
    }
    await apply((b) =>
      updateCard(b, cardId, { notePath: activeNotePath, taskRef: undefined }),
    );
  };

  const attachTask = async (cardId: string, task: TaskItem) => {
    const patch = cardFromTask(task);
    await apply((b) => updateCard(b, cardId, patch));
    setPickerCardId(null);
    setPickerQuery("");
  };

  const editDue = async (card: TaskBoardCard) => {
    const raw = await prompt(
      t("board.setDue"),
      card.dueIso?.slice(0, 10) ?? "",
      t("board.duePrompt"),
    );
    if (raw == null) return;
    const trimmed = raw.trim();
    const dueIso = trimmed ? trimmed.slice(0, 16) : null;
    setBusy(true);
    try {
      const patched = await onSetCardDue(card, dueIso);
      if (!board) return;
      await persist(
        updateCard(board, card.id, {
          dueIso: patched.dueIso,
          notePath: patched.notePath,
          taskRef: patched.taskRef,
        }),
      );
    } catch (e) {
      onError?.(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!board) {
    return (
      <div className="editor-pane tmn-pane board-pane">
        {dialog}
        <div className="editor-toolbar">
          <div className="editor-toolbar-left">
            <div className="editor-title">{t("board.title")}</div>
          </div>
          <div className="editor-toolbar-right">
            <IconBtn icon={ArrowLeft} flipInRtl title={t("common.back")} onClick={onClose} />
          </div>
        </div>
        <div className="tmn-pane-body">
          <p className="muted">{t("board.loading")}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="editor-pane tmn-pane board-pane">
      {dialog}
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          <div className="editor-title">{t("board.title")}</div>
        </div>
        <div className="editor-toolbar-right">
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => void onAddColumn()}
          >
            <Plus size={14} aria-hidden /> {t("board.newColumn")}
          </button>
          <IconBtn icon={ArrowLeft} flipInRtl title={t("common.back")} onClick={onClose} />
        </div>
      </div>

      {phone && columns.length > 1 ? (
        <div className="board-column-dots" role="tablist" aria-label={t("board.columns")}>
          {columns.map((col, i) => (
            <button
              key={col.id}
              type="button"
              role="tab"
              className={`board-column-dot${i === activeColumn ? " active" : ""}`}
              aria-selected={i === activeColumn}
              aria-label={col.title}
              onClick={() => {
                const section = bodyRef.current?.querySelectorAll(".board-column")[i];
                section?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
              }}
            />
          ))}
        </div>
      ) : null}
      <div
        className="board-body"
        ref={bodyRef}
        onScroll={
          phone
            ? (e) => {
                const el = e.currentTarget;
                setActiveColumn(
                  snapColumnIndex({
                    scrollLeft: el.scrollLeft,
                    scrollWidth: el.scrollWidth,
                    clientWidth: el.clientWidth,
                    count: columns.length,
                  }),
                );
              }
            : undefined
        }
      >
        <div className="board-columns">
          {columns.map((col) => {
            const cards = cardsInColumn(board, col.id);
            return (
              <section
                key={col.id}
                className="board-column"
                onDragOver={
                  allowHtml5Drag
                    ? (e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                      }
                    : undefined
                }
                onDrop={
                  allowHtml5Drag
                    ? (e) => {
                        e.preventDefault();
                        void onDropOnColumn(col.id, null);
                      }
                    : undefined
                }
              >
                <header className="board-column-header">
                  <button
                    type="button"
                    className="board-column-title"
                    onClick={() => void onRenameColumn(col.id, col.title)}
                  >
                    {col.title}
                  </button>
                  <span className="muted board-column-count">{cards.length}</span>
                  <div className="board-column-actions">
                    <IconBtn
                      icon={Plus}
                      title={t("board.newCard")}
                      onClick={() => void onAddCard(col.id)}
                    />
                    {columns.length > 1 && (
                      <IconBtn
                        icon={Trash2}
                        title={t("board.archiveColumn")}
                        onClick={() =>
                          void (async () => {
                            if (!board) return;
                            const prev = board;
                            await apply((b) => archiveColumn(b, col.id));
                            onUndoable?.({
                              message: t("undo.boardColumnArchived"),
                              undo: async () => {
                                await persist(prev);
                              },
                            });
                          })()
                        }
                      />
                    )}
                  </div>
                </header>
                <div className="board-column-cards">
                  {cards.map((card) => (
                    <article
                      key={card.id}
                      className={`board-card${dragCardId === card.id ? " is-dragging" : ""}`}
                      draggable={allowHtml5Drag}
                      onDragStart={
                        allowHtml5Drag
                          ? (e) => {
                              setDragCardId(card.id);
                              e.dataTransfer.setData("text/plain", card.id);
                              e.dataTransfer.effectAllowed = "move";
                            }
                          : undefined
                      }
                      onDragEnd={
                        allowHtml5Drag ? () => setDragCardId(null) : undefined
                      }
                      onDragOver={
                        allowHtml5Drag
                          ? (e) => {
                              e.preventDefault();
                              e.stopPropagation();
                            }
                          : undefined
                      }
                      onDrop={
                        allowHtml5Drag
                          ? (e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              void onDropOnColumn(col.id, card.id);
                            }
                          : undefined
                      }
                    >
                      <button
                        type="button"
                        className="board-card-main"
                        onClick={() => openCard(card)}
                      >
                        <span className="board-card-title">{card.title}</span>
                        {card.dueIso && (
                          <span className="board-card-due muted">
                            <CalendarDays size={12} aria-hidden />{" "}
                            {card.dueIso.slice(0, 10)}
                          </span>
                        )}
                        {card.notePath && (
                          <span className="board-card-note muted mono">
                            {card.notePath}
                          </span>
                        )}
                      </button>
                      <div className="board-card-actions">
                        {columns.length > 1 ? (
                          <label className="board-card-move">
                            <span className="visually-hidden">
                              {t("board.moveToColumn")}
                            </span>
                            <select
                              className="field board-card-move-select"
                              value={col.id}
                              aria-label={t("board.moveToColumn")}
                              onChange={(e) => {
                                const dest = e.target.value;
                                if (dest === col.id) return;
                                void moveCardTo(card.id, dest, null);
                              }}
                            >
                              {columns.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.title}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : null}
                        <button
                          type="button"
                          className="btn btn-ghost board-card-btn"
                          title={t("board.setDue")}
                          onClick={() => void editDue(card)}
                        >
                          <CalendarDays size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost board-card-btn"
                          title={t("board.linkTask")}
                          onClick={() => {
                            setPickerCardId(card.id);
                            setPickerQuery("");
                          }}
                        >
                          <Link2 size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost board-card-btn"
                          title={t("board.linkNote")}
                          onClick={() => void attachActiveNote(card.id)}
                        >
                          {t("board.linkNoteShort")}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost board-card-btn"
                          title={t("board.archiveCard")}
                          onClick={() =>
                            void (async () => {
                              if (!board) return;
                              const prev = board;
                              await apply((b) => archiveCard(b, card.id));
                              onUndoable?.({
                                message: t("undo.boardArchived"),
                                undo: async () => {
                                  await persist(prev);
                                },
                              });
                            })()
                          }
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn-ghost board-add-card"
                  disabled={busy}
                  onClick={() => void onAddCard(col.id)}
                >
                  <Plus size={14} aria-hidden /> {t("board.newCard")}
                </button>
              </section>
            );
          })}
          {phone ? <div className="board-columns-end" aria-hidden /> : null}
        </div>
      </div>

      {pickerCardId && (
        <Modal open onClose={() => setPickerCardId(null)} label={t("board.linkTask")} wide>
            <input
              className="field palette-input"
              value={pickerQuery}
              onChange={(e) => setPickerQuery(e.target.value)}
              placeholder={t("board.taskSearch")}
              autoFocus
            />
            <div className="palette-list">
              {openTasks.map((task) => (
                <button
                  key={`${task.notePath}:${task.lineIndex}`}
                  type="button"
                  className="palette-item"
                  onClick={() => void attachTask(pickerCardId, task)}
                >
                  <div className="palette-item-row">
                    <span className="palette-item-name">{task.label}</span>
                  </div>
                  <span className="palette-item-path muted mono">
                    {task.notePath}
                  </span>
                </button>
              ))}
              {openTasks.length === 0 && (
                <div className="palette-empty muted">{t("board.noTasks")}</div>
              )}
            </div>
            <div className="command-overlay-actions tmn-mt">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setPickerCardId(null)}
              >
                {t("common.cancel")}
              </button>
            </div>
        </Modal>
      )}
    </div>
  );
}
