import {
  classifyCaptureInput,
  formatQueuedUrlAsMarkdown,
  sortCaptureQueue,
  type CaptureQueued,
} from "./queue";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const now = new Date("2026-11-11T12:00:00.000Z");

const clip = classifyCaptureInput(
  "forgetmenote://clip?url=https%3A%2F%2Fex.com%2Fa&title=Hi",
  { now, id: "1" },
);
assert(clip?.kind === "clipLink", "clip link");
assert(clip?.body.includes("forgetmenote://clip"), "keeps full clip link");

const capture = classifyCaptureInput("forgetmenote://capture?text=hello%20world", {
  now,
  id: "2",
});
assert(capture?.kind === "text" && capture.body === "hello world", "capture text");

const url = classifyCaptureInput("https://example.com/x", { now, id: "3", title: "Ex" });
assert(url?.kind === "url" && url.title === "Ex", "bare url");

const text = classifyCaptureInput("  buy milk  ", { now, id: "4" });
assert(text?.kind === "text" && text.body === "buy milk", "plain text");

assert(classifyCaptureInput("") === null, "empty rejected");
assert(classifyCaptureInput("forgetmenote://capture?text=") === null, "empty capture text");
assert(classifyCaptureInput("forgetmenote://other?x=1") === null, "unknown deep link rejected");
assert(classifyCaptureInput("file:///etc/passwd")?.kind === "text", "non-http URI treated as text snippet");

const sorted = sortCaptureQueue([
  { id: "b", kind: "text", body: "b", createdAt: "2026-11-11T13:00:00.000Z" },
  { id: "a", kind: "text", body: "a", createdAt: "2026-11-11T12:00:00.000Z" },
] as CaptureQueued[]);
assert(sorted[0]?.id === "a" && sorted[1]?.id === "b", "FIFO by createdAt");

assert(
  formatQueuedUrlAsMarkdown({
    id: "u",
    kind: "url",
    body: "https://ex.com",
    title: "Ex",
    createdAt: now.toISOString(),
  }) === "[Ex](https://ex.com)",
  "url markdown",
);

console.log("queue.selftest.ts: ok");
