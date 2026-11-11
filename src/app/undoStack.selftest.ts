/**
 * Run: npx vite-node src/app/undoStack.selftest.ts
 */
import { createUndoStack } from "./undoStack";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const stack = createUndoStack(2);
assert(stack.size() === 0, "empty");
assert(stack.pop() === null, "pop empty");

stack.push({ label: "A", undo: async () => undefined });
stack.push({ label: "B", undo: async () => undefined });
assert(stack.size() === 2, "two");
stack.push({ label: "C", undo: async () => undefined });
assert(stack.size() === 2, "capped");
assert(stack.peek()?.label === "C", "peek C");
assert(stack.entries()[0]?.label === "B", "dropped A");

const top = stack.peek()!;
stack.remove(top.id);
assert(stack.peek()?.label === "B", "removed C");
stack.clear();
assert(stack.size() === 0, "clear");

console.log("undoStack.selftest: ok");
