/**
 * Which command surface ⌘⇧K / ⌘⇧L open (#148). Without a Needle runtime
 * (Android, ADR-0013) the overlay would be a dead end, so they open the
 * command palette with typed fuzzy matching instead.
 */
export type CommandSurface = "overlay" | "palette";

export function commandSurface(caps: { needle: boolean }): CommandSurface {
  return caps.needle ? "overlay" : "palette";
}
