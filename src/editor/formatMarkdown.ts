export type FormatKind = "bold" | "italic" | "link" | "list";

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
  }
}
