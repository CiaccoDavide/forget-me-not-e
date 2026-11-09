/**
 * Run: npx --yes vite-node src/app/saveCoordinator.selftest.ts
 *
 * Regression tests for the autosave race (#39): edits typed while a write is
 * in flight must never be marked saved, and writes must never overlap.
 */
import { createSaveCoordinator, type SaveSnapshot } from "./saveCoordinator";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

type Editor = { path: string | null; text: string; dirty: boolean };

function harness(initial: Editor) {
  const editor: Editor = { ...initial };
  const disk = new Map<string, string>();
  const pending: Array<() => void> = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const saved: Array<{ snap: SaveSnapshot; current: boolean }> = [];

  const saver = createSaveCoordinator({
    read: () => ({ ...editor }),
    write: (path, text) =>
      new Promise<void>((resolve) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        pending.push(() => {
          disk.set(path, text);
          inFlight -= 1;
          resolve();
        });
      }),
    onSaved: (snap, current) => {
      saved.push({ snap, current });
      if (current) editor.dirty = false;
    },
  });

  /** Let queued promise callbacks run. */
  const tick = () => new Promise<void>((r) => setTimeout(r, 0));
  /** Complete the oldest in-flight write. */
  const finishWrite = async () => {
    await tick();
    const next = pending.shift();
    assert(next, "expected a pending write");
    next();
    await tick();
  };
  const type = (text: string) => {
    editor.text = text;
    editor.dirty = true;
  };
  return {
    editor, disk, saver, saved, finishWrite, type, tick,
    get maxInFlight() { return maxInFlight; },
    get pendingWrites() { return pending.length; },
  };
}

// 1. Typing during a write, timer fires AFTER the write finished.
{
  const h = harness({ path: "a.md", text: "A", dirty: true });
  const first = h.saver.save();
  await h.tick(); // write of "A" is now in flight
  h.type("AB"); // keystroke arrives as a separate task
  await h.finishWrite();
  await first;
  assert(h.disk.get("a.md") === "A", "first write stores A");
  assert(h.editor.dirty, "edits typed during the save must stay dirty");
  assert(h.saved[0]?.current === false, "stale save reported as not current");
  // Debounce timer fires later:
  const second = h.saver.save();
  await h.finishWrite();
  await second;
  assert(h.disk.get("a.md") === "AB", "second save stores AB");
  assert(!h.editor.dirty, "clean once disk matches editor");
}

// 2. Typing during a write, timer fires DURING the write: writes are serialized.
{
  const h = harness({ path: "a.md", text: "A", dirty: true });
  const first = h.saver.save();
  await h.tick();
  h.type("AB");
  const second = h.saver.save(); // queued behind the first
  await h.tick();
  assert(h.pendingWrites === 1, "second write must wait for the first");
  await h.finishWrite();
  await first;
  await h.finishWrite();
  await second;
  assert(h.maxInFlight === 1, "writes never overlap");
  assert(h.disk.get("a.md") === "AB", "last write wins in order");
  assert(!h.editor.dirty, "clean at the end");
}

// 3. Nothing to save: not dirty, or no active note.
{
  const h = harness({ path: "a.md", text: "A", dirty: false });
  await h.saver.save();
  assert(h.pendingWrites === 0 && h.saved.length === 0, "clean editor writes nothing");
  const n = harness({ path: null, text: "A", dirty: true });
  await n.saver.save();
  assert(n.pendingWrites === 0, "no active note writes nothing");
}

// 4. Switching note during a write: the old note's save is not "current".
{
  const h = harness({ path: "a.md", text: "A", dirty: true });
  const first = h.saver.save();
  await h.tick();
  h.editor.path = "b.md";
  h.editor.text = "B";
  h.editor.dirty = false;
  await h.finishWrite();
  await first;
  assert(h.disk.get("a.md") === "A", "old note still written");
  assert(h.saved[0]?.current === false, "save of a.md is not current for b.md");
}

// 5. A failed write rejects that save but doesn't break later saves.
{
  let fail = true;
  const disk = new Map<string, string>();
  const editor = { path: "a.md", text: "A", dirty: true };
  const saver = createSaveCoordinator({
    read: () => ({ ...editor }),
    write: async (path, text) => {
      if (fail) throw new Error("disk full");
      disk.set(path, text);
    },
    onSaved: (_s, current) => {
      if (current) editor.dirty = false;
    },
  });
  let threw = false;
  try {
    await saver.save();
  } catch {
    threw = true;
  }
  assert(threw, "failed write rejects");
  assert(editor.dirty, "failed write leaves editor dirty");
  fail = false;
  await saver.save();
  assert(disk.get("a.md") === "A" && !editor.dirty, "later save succeeds");
}

console.log("saveCoordinator.selftest: ok");
