/**
 * Run: npx vite-node src/audio/meetingNote.selftest.ts
 */
import {
  actionDraftsToMarkdown,
  buildMeetingNoteBody,
  chunkTranscriptForAssist,
  meetingNotePath,
  parseMeetingActions,
} from "./meetingNote";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const path = meetingNotePath(new Date("2026-11-11T14:05:00"), "Stand-up");
assert(
  path === "Meetings/2026-11-11 1405 Stand-up.md",
  `path ${path}`,
);

const fromList = parseMeetingActions(
  "- [ ] Ship docs @due(2026-11-12)\n* Follow up with Alex\n3. Ignore noise",
);
assert(fromList.length === 3, "three actions");
assert(fromList[0]!.dueIso === "2026-11-12", "due parsed");
assert(fromList[1]!.text === "Follow up with Alex", "text");

const fromJson = parseMeetingActions(
  `Here you go:\n[{"text":"Write ADR","duePhrase":"2026-11-20"},{"task":"Ping design"}]`,
);
assert(fromJson.length === 2, "json actions");
assert(fromJson[0]!.dueIso === "2026-11-20", "json due");

const md = actionDraftsToMarkdown([
  { id: "1", text: "A", dueIso: "2026-01-01", include: true },
  { id: "2", text: "B", include: false },
  { id: "3", text: "C", include: true },
]);
assert(md === "- [ ] A @due(2026-01-01)\n- [ ] C", `actions md ${md}`);

const body = buildMeetingNoteBody({
  title: "Kickoff",
  audioPath: "media/a.wav",
  audioLabel: "Audio",
  summary: "We agreed.",
  actions: [{ id: "1", text: "Do it", include: true }],
  transcriptMarkdown: "[00:00] Hello\n\n[00:05] World",
});
assert(body.includes("# Kickoff"), "title");
assert(body.includes("[Audio](media/a.wav)"), "audio");
assert(body.includes("## Summary"), "summary h");
assert(body.includes("We agreed."), "summary");
assert(body.includes("- [ ] Do it"), "task");
assert(body.includes("> [!note] Transcript"), "callout");
assert(body.includes("> [00:00] Hello"), "ts line");

const chunks = chunkTranscriptForAssist("a".repeat(100), 40);
assert(chunks.length >= 3, "chunked");
assert(chunks.every((c) => c.length <= 40), "cap");

console.log("meetingNote.selftest: ok");
