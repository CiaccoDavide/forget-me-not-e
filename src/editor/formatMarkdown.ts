export type FormatKind =
  | "bold"
  | "italic"
  | "link"
  | "list"
  | "table"
  | "alignTable"
  | "callout";

export type FormatInput = {
  text: string;
  from: number;
  to: number;
};

export type FormatResult = {
  text: string;
  /** Absolute selection after edit (anchor, head). */
  selection: { from: number; to: number };
};

function isUrl(s: string): boolean {
  return /^(https?:\/\/|mailto:)/i.test(s.trim());
}

function wrapMarkers(
  text: string,
  from: number,
  to: number,
  open: string,
  close: string,
  emptyPlaceholder = "",
): FormatResult {
  const selected = text.slice(from, to);
  if (selected.length > 0) {
    const insert = `${open}${selected}${close}`;
    const next = text.slice(0, from) + insert + text.slice(to);
    const innerFrom = from + open.length;
    return {
      text: next,
      selection: { from: innerFrom, to: innerFrom + selected.length },
    };
  }
  const body = emptyPlaceholder;
  const insert = `${open}${body}${close}`;
  const next = text.slice(0, from) + insert + text.slice(to);
  const cursor = from + open.length;
  return {
    text: next,
    selection: { from: cursor, to: cursor + body.length },
  };
}

function formatBold(input: FormatInput): FormatResult {
  return wrapMarkers(input.text, input.from, input.to, "**", "**");
}

function formatItalic(input: FormatInput): FormatResult {
  return wrapMarkers(input.text, input.from, input.to, "*", "*");
}

function formatLink(input: FormatInput): FormatResult {
  const { text, from, to } = input;
  const selected = text.slice(from, to);
  if (selected.length > 0 && isUrl(selected)) {
    const url = selected.trim();
    const insert = `[link](${url})`;
    const next = text.slice(0, from) + insert + text.slice(to);
    return {
      text: next,
      selection: { from: from + 1, to: from + 5 },
    };
  }
  if (selected.length > 0) {
    const insert = `[${selected}](https://)`;
    const next = text.slice(0, from) + insert + text.slice(to);
    const urlFrom = from + 1 + selected.length + 2;
    return {
      text: next,
      selection: { from: urlFrom, to: urlFrom + "https://".length },
    };
  }
  const insert = `[text](https://)`;
  const next = text.slice(0, from) + insert + text.slice(to);
  return {
    text: next,
    selection: { from: from + 1, to: from + 5 },
  };
}

function formatList(input: FormatInput): FormatResult {
  const { text, from, to } = input;
  const lineStart = text.lastIndexOf("\n", Math.max(0, from - 1)) + 1;
  let lineEnd = text.indexOf("\n", to);
  if (lineEnd < 0) lineEnd = text.length;

  const block = text.slice(lineStart, lineEnd);
  const lines = block.split("\n");
  const mapped = lines.map((line) => {
    if (/^\s*([-*+] |\d+\. )/.test(line)) return line;
    if (line.trim() === "") return line;
    return `- ${line}`;
  });
  const replacement = mapped.join("\n");
  const next = text.slice(0, lineStart) + replacement + text.slice(lineEnd);
  return {
    text: next,
    selection: {
      from: lineStart,
      to: lineStart + replacement.length,
    },
  };
}

function formatTable(input: FormatInput): FormatResult {
  const { text, from, to } = input;
  const stub =
    "| Column | Column |\n| --- | --- |\n|  |  |\n";
  const selected = text.slice(from, to);
  const insert = selected.length > 0 ? `\n${stub}` : stub;
  const next = text.slice(0, from) + insert + text.slice(to);
  const cursor = from + insert.indexOf("|  |") + 2;
  return {
    text: next,
    selection: { from: cursor, to: cursor },
  };
}

function isTableLine(line: string): boolean {
  const t = line.trim();
  return t.includes("|") && !t.startsWith("```");
}

function isSeparatorLine(line: string): boolean {
  const t = line.trim();
  return /^\|?[\s:|-]+\|[\s:|-]*\|?$/.test(t) && /-/.test(t);
}

function splitRow(line: string): string[] {
  let t = line.trim();
  if (t.startsWith("|")) t = t.slice(1);
  if (t.endsWith("|")) t = t.slice(0, -1);
  return t.split("|").map((c) => c.trim());
}

function formatAlignTable(input: FormatInput): FormatResult {
  const { text, from } = input;
  const lines = text.split("\n");
  let offset = 0;
  let cursorLine = 0;
  for (let i = 0; i < lines.length; i++) {
    const end = offset + lines[i].length;
    if (from <= end || i === lines.length - 1) {
      cursorLine = i;
      break;
    }
    offset = end + 1;
  }
  if (!isTableLine(lines[cursorLine] ?? "")) {
    return { text, selection: { from: input.from, to: input.to } };
  }
  let start = cursorLine;
  while (start > 0 && isTableLine(lines[start - 1] ?? "")) start -= 1;
  let end = cursorLine;
  while (end + 1 < lines.length && isTableLine(lines[end + 1] ?? "")) end += 1;

  const block = lines.slice(start, end + 1);
  const rows = block.map(splitRow);
  const colCount = Math.max(1, ...rows.map((r) => r.length));
  const widths: number[] = [];
  for (let c = 0; c < colCount; c++) {
    let w = 3;
    for (let ri = 0; ri < block.length; ri++) {
      if (isSeparatorLine(block[ri]!)) continue;
      w = Math.max(w, (rows[ri]?.[c] ?? "").length);
    }
    widths[c] = w;
  }

  const aligned = block.map((line, ri) => {
    const cells = rows[ri] ?? [];
    while (cells.length < colCount) cells.push("");
    if (isSeparatorLine(line)) {
      const parts = cells.map((_, c) => {
        const raw = (cells[c] || "---").replace(/\s/g, "");
        const left = raw.startsWith(":");
        const right = raw.endsWith(":");
        const core = "-".repeat(widths[c]!);
        if (left && right) return `:${core.slice(1)}:`;
        if (right) return `${core.slice(0, -1)}:`;
        if (left) return `:${core.slice(1)}`;
        return core;
      });
      return `| ${parts.join(" | ")} |`;
    }
    const parts = cells.map((cell, c) => (cell ?? "").padEnd(widths[c]!, " "));
    return `| ${parts.join(" | ")} |`;
  });

  let blockStart = 0;
  for (let i = 0; i < start; i++) blockStart += lines[i]!.length + 1;
  const blockEnd =
    blockStart +
    lines.slice(start, end + 1).join("\n").length;
  const replacement = aligned.join("\n");
  const next = text.slice(0, blockStart) + replacement + text.slice(blockEnd);
  return {
    text: next,
    selection: {
      from: blockStart,
      to: blockStart + replacement.length,
    },
  };
}

function formatCallout(input: FormatInput): FormatResult {
  const { text, from, to } = input;
  const selected = text.slice(from, to).trim();
  const body = selected || "Callout body";
  const stub = `> [!note]\n> ${body.replace(/\n/g, "\n> ")}\n`;
  const next = text.slice(0, from) + stub + text.slice(to);
  const cursor = from + stub.indexOf(body);
  return {
    text: next,
    selection: { from: cursor, to: cursor + body.length },
  };
}

export function applyMarkdownFormat(
  kind: FormatKind,
  input: FormatInput,
): FormatResult {
  switch (kind) {
    case "bold":
      return formatBold(input);
    case "italic":
      return formatItalic(input);
    case "link":
      return formatLink(input);
    case "list":
      return formatList(input);
    case "table":
      return formatTable(input);
    case "alignTable":
      return formatAlignTable(input);
    case "callout":
      return formatCallout(input);
  }
}
