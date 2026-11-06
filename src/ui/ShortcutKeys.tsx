/** Split a display chord like "⌘⇧K" into stylized keycap tokens. */
export function parseShortcutTokens(keys: string): string[] {
  const named = ["Esc", "Mic", "OS", "Due", "ICS"];
  if (named.includes(keys)) return [keys];
  return Array.from(keys);
}

type Props = {
  keys: string;
  className?: string;
};

export function ShortcutKeys({ keys, className }: Props) {
  const tokens = parseShortcutTokens(keys);
  return (
    <span
      className={`shortcut-keycaps${className ? ` ${className}` : ""}`}
      aria-label={keys}
    >
      {tokens.map((token, i) => (
        <kbd key={`${token}-${i}`} className="shortcut-keycap mono">
          {token}
        </kbd>
      ))}
    </span>
  );
}
