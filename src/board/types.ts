export type TaskBoardTaskRef = {
  lineIndex: number;
  taskIndex: number;
};

export type TaskBoardColumn = {
  id: string;
  title: string;
  archived?: boolean;
};

export type TaskBoardCard = {
  id: string;
  title: string;
  columnId: string;
  notePath?: string;
  taskRef?: TaskBoardTaskRef;
  /** YYYY-MM-DD or YYYY-MM-DD HH:MM */
  dueIso?: string;
  archived?: boolean;
};

export type TaskBoard = {
  version: 1;
  id: string;
  title: string;
  columns: TaskBoardColumn[];
  cards: TaskBoardCard[];
  updatedAt: string;
};
