import { invoke } from "@tauri-apps/api/core";
import type { TaskBoard } from "./types";

export function readTaskBoard(): Promise<TaskBoard> {
  return invoke<TaskBoard>("read_task_board");
}

export function writeTaskBoard(board: TaskBoard): Promise<void> {
  return invoke("write_task_board", { board });
}
