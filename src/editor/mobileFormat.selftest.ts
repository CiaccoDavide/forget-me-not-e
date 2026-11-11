import {
  cycleHeadingAtLine,
  ensureCheckboxAtLine,
  wrapInlineCode,
} from "./mobileFormat";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

{
  const r = cycleHeadingAtLine("Hello", 0);
  assert(r.text === "# Hello", `plain→h1 got ${r.text}`);
  const r2 = cycleHeadingAtLine(r.text, 0);
  assert(r2.text === "## Hello", `h1→h2 got ${r2.text}`);
  let t = "###### Hello";
  for (let i = 0; i < 1; i++) t = cycleHeadingAtLine(t, 0).text;
  assert(t === "Hello", `h6→plain got ${t}`);
}

{
  const r = ensureCheckboxAtLine("Buy milk", 0);
  assert(r.text === "- [ ] Buy milk", `checkbox plain got ${r.text}`);
  const r2 = ensureCheckboxAtLine("- eggs", 0);
  assert(r2.text === "- [ ] eggs", `checkbox list got ${r2.text}`);
  const r3 = ensureCheckboxAtLine("- [ ] already", 0);
  assert(r3.text === "- [ ] already", "existing task unchanged");
}

{
  const r = wrapInlineCode("ab", 0, 2);
  assert(r.text === "`ab`", `wrap code got ${r.text}`);
  const r2 = wrapInlineCode("x", 1, 1);
  assert(r2.text === "x``", `empty code insert got ${r2.text}`);
  assert(r2.selection.from === 2 && r2.selection.to === 2, "caret inside ticks");
}

console.log("mobileFormat.selftest.ts: ok");
