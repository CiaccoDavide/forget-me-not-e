import type { TaskItem } from "../tasks/types";
import type { TaskBoard, TaskBoardCard, TaskBoardColumn } from "./types";

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function seedDefaultBoard(
  titles: { backlog: string; doing: string; done: string; board: string },
): TaskBoard {
  const backlog = newId();
  const doing = newId();
  const done = newId();
  return {
    version: 1,
    id: newId(),
    title: titles.board,
    columns: [
      { id: backlog, title: titles.backlog },
      { id: doing, title: titles.doing },
      { id: done, title: titles.done },
    ],
    cards: [],
    updatedAt: new Date().toISOString(),
  };
}

export function touchBoard(board: TaskBoard): TaskBoard {
  return { ...board, updatedAt: new Date().toISOString() };
}

export function addColumn(board: TaskBoard, title: string): TaskBoard {
  const col: TaskBoardColumn = {
    id: newId(),
    title: title.trim() || "Column",
  };
  return touchBoard({
    ...board,
    columns: [...board.columns, col],
  });
}

export function renameColumn(
  board: TaskBoard,
  columnId: string,
  title: string,
): TaskBoard {
  const next = title.trim();
  if (!next) return board;
  return touchBoard({
    ...board,
    columns: board.columns.map((c) =>
      c.id === columnId ? { ...c, title: next } : c,
    ),
  });
}

export function archiveColumn(board: TaskBoard, columnId: string): TaskBoard {
  const active = board.columns.filter((c) => !c.archived);
  if (active.length <= 1 && active[0]?.id === columnId) return board;
  return touchBoard({
    ...board,
    columns: board.columns.map((c) =>
      c.id === columnId ? { ...c, archived: true } : c,
    ),
  });
}

export function addCard(
  board: TaskBoard,
  columnId: string,
  title: string,
  extra?: Partial<
    Pick<TaskBoardCard, "notePath" | "taskRef" | "dueIso">
  >,
): TaskBoard {
  const col =
    board.columns.find((c) => c.id === columnId && !c.archived) ??
    board.columns.find((c) => !c.archived);
  if (!col) return board;
  const card: TaskBoardCard = {
    id: newId(),
    title: title.trim() || "Card",
    columnId: col.id,
    ...extra,
  };
  return touchBoard({
    ...board,
    cards: [...board.cards, card],
  });
}

export function updateCard(
  board: TaskBoard,
  cardId: string,
  patch: Partial<
    Pick<
      TaskBoardCard,
      "title" | "columnId" | "notePath" | "taskRef" | "dueIso" | "archived"
    >
  >,
): TaskBoard {
  return touchBoard({
    ...board,
    cards: board.cards.map((c) =>
      c.id === cardId ? { ...c, ...patch } : c,
    ),
  });
}

export function moveCard(
  board: TaskBoard,
  cardId: string,
  columnId: string,
  beforeCardId?: string | null,
): TaskBoard {
  const card = board.cards.find((c) => c.id === cardId);
  if (!card) return board;
  if (!board.columns.some((c) => c.id === columnId && !c.archived)) {
    return board;
  }
  const without = board.cards.filter((c) => c.id !== cardId);
  const moved: TaskBoardCard = { ...card, columnId };
  if (!beforeCardId) {
    return touchBoard({ ...board, cards: [...without, moved] });
  }
  const idx = without.findIndex((c) => c.id === beforeCardId);
  if (idx < 0) {
    return touchBoard({ ...board, cards: [...without, moved] });
  }
  const next = [...without];
  next.splice(idx, 0, moved);
  return touchBoard({ ...board, cards: next });
}

export function archiveCard(board: TaskBoard, cardId: string): TaskBoard {
  return updateCard(board, cardId, { archived: true });
}

export function findDoneColumnId(board: TaskBoard): string | null {
  const hit = board.columns.find(
    (c) => !c.archived && c.title.trim().toLowerCase() === "done",
  );
  return hit?.id ?? null;
}

export function cardsInColumn(
  board: TaskBoard,
  columnId: string,
): TaskBoardCard[] {
  return board.cards.filter(
    (c) => c.columnId === columnId && !c.archived,
  );
}

export function activeColumns(board: TaskBoard): TaskBoardColumn[] {
  return board.columns.filter((c) => !c.archived);
}

/** Synthetic calendar tasks from board cards that aren't already vault tasks. */
export function boardCardsToCalendarTasks(
  board: TaskBoard,
  vaultTasks: TaskItem[],
): TaskItem[] {
  const linked = new Set(
    vaultTasks
      .filter((t) => t.notePath && t.dueIso)
      .map((t) => `${t.notePath}:${t.lineIndex}`),
  );
  const out: TaskItem[] = [];
  for (const card of board.cards) {
    if (card.archived || !card.dueIso) continue;
    if (card.notePath && card.taskRef) {
      const key = `${card.notePath}:${card.taskRef.lineIndex}`;
      if (linked.has(key)) continue;
    }
    const dueIso = card.dueIso.slice(0, 16);
    const due = new Date(
      dueIso.length === 10 ? `${dueIso}T12:00:00` : dueIso.replace(" ", "T"),
    );
    if (Number.isNaN(due.getTime())) continue;
    out.push({
      taskIndex: card.taskRef?.taskIndex ?? -1,
      lineIndex: card.taskRef?.lineIndex ?? -1,
      checked: false,
      line: card.title,
      text: card.title,
      label: card.title,
      due,
      dueIso,
      recurrence: null,
      waitingFor: null,
      deferIso: null,
      defer: null,
      notePath: card.notePath ?? `__board__/${card.id}`,
    });
  }
  return out;
}

export function cardFromTask(task: TaskItem): Partial<
  Pick<TaskBoardCard, "title" | "notePath" | "taskRef" | "dueIso">
> {
  return {
    title: task.label || task.text || "Task",
    notePath: task.notePath,
    taskRef: task.notePath
      ? { lineIndex: task.lineIndex, taskIndex: task.taskIndex }
      : undefined,
    dueIso: task.dueIso ?? undefined,
  };
}
