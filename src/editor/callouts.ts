/** Obsidian-style callouts: `> [!note]` / tip / warn / warning / important. */

const CALLOUT_TYPE_RE =
  /^\[!(note|tip|warn|warning|important)\]\s*(.*)$/i;

export function decorateCallouts(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const quotes = Array.from(doc.querySelectorAll("blockquote"));
  for (const bq of quotes) {
    const firstP = bq.querySelector(":scope > p");
    if (!firstP) continue;
    const firstText = (firstP.textContent ?? "").trim();
    const m = firstText.match(CALLOUT_TYPE_RE);
    if (!m) continue;
    let kind = m[1]!.toLowerCase();
    if (kind === "warning") kind = "warn";
    const restTitle = (m[2] ?? "").trim();

    // Strip the [!type] marker from the first paragraph.
    const htmlInner = firstP.innerHTML;
    const stripped = htmlInner.replace(
      /^\s*\[!(?:note|tip|warn|warning|important)\]\s*/i,
      "",
    );
    firstP.innerHTML = stripped;

    const wrap = doc.createElement("div");
    wrap.className = `md-callout md-callout-${kind}`;
    const label = doc.createElement("div");
    label.className = "md-callout-label";
    label.textContent =
      restTitle ||
      (kind === "tip"
        ? "Tip"
        : kind === "warn"
          ? "Warning"
          : kind === "important"
            ? "Important"
            : "Note");
    wrap.appendChild(label);
    while (bq.firstChild) {
      wrap.appendChild(bq.firstChild);
    }
    bq.replaceWith(wrap);
  }
  return doc.body.innerHTML;
}
