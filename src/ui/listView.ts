/** Which state an async-loaded list should render (#69). */
export function listView(loaded: boolean, count: number): "loading" | "empty" | "list" {
  if (count > 0) return "list";
  return loaded ? "empty" : "loading";
}
