import { currentPlatform } from "../app/platform";
import { chordTokens } from "./chordTokens";

type Props = {
  keys: string;
  className?: string;
};

export function ShortcutKeys({ keys, className }: Props) {
  const tokens = chordTokens(keys, currentPlatform());
  return (
    <span
      className={`shortcut-keycaps${className ? ` ${className}` : ""}`}
      aria-label={tokens.join(" ")}
    >
      {tokens.map((token, i) => (
        <kbd key={`${token}-${i}`} className="shortcut-keycap mono">
          {token}
        </kbd>
      ))}
    </span>
  );
}
