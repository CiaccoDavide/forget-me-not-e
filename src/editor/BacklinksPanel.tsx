type BacklinkItem = {
  path: string;
  name: string;
};

type Props = {
  links: BacklinkItem[];
  onOpen: (path: string) => void;
};

export function BacklinksPanel({ links, onOpen }: Props) {
  return (
    <aside className="heading-outline backlinks-panel" aria-label="Backlinks">
      <div className="heading-outline-title">
        Backlinks{links.length > 0 ? ` · ${links.length}` : ""}
      </div>
      {links.length === 0 ? (
        <p className="muted heading-outline-empty">No backlinks</p>
      ) : (
        <ul className="heading-outline-list">
          {links.map((link) => (
            <li key={link.path}>
              <button
                type="button"
                className="heading-outline-item"
                title={link.path}
                onClick={() => onOpen(link.path)}
              >
                {link.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
