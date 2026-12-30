import { AccountButton } from "@akinozgen/account/client";
import { SECTIONS, type SectionId } from "./sections.ts";
import { ThemeToggle } from "./ThemeToggle.tsx";

/**
 * The bar across the top, as in every game of the family: the name, the
 * game's four sections in the switch, the account and the theme. The game
 * keeps its own sound and settings in Ayarlar.
 */
export function TopBar({ section, go }: { section: SectionId; go: (path: string) => void }): React.ReactElement {
  return (
    <header className="topbar">
      <div className="brand">
        <svg viewBox="0 0 32 32" className="brand__mark" aria-hidden="true">
          <rect className="brand__card" x="16" y="3" width="13" height="26" rx="3.5" />
          <path className="brand__der" d="M5 3h6a2 2 0 0 1 2 2v.5a1.5 1.5 0 0 1 0 3v.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z" />
          <path className="brand__die" d="M5 12h6a2 2 0 0 1 2 2v.5a1.5 1.5 0 0 1 0 3v.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z" />
          <path className="brand__das" d="M5 21h6a2 2 0 0 1 2 2v.5a1.5 1.5 0 0 1 0 3v.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z" />
        </svg>
        <h1 className="brand__name">deutschlab</h1>
        <span className="brand__tag">der, die, das</span>
      </div>
      <nav className="modes" aria-label="Bölümler">
        {SECTIONS.map(({ id, name, path }) => (
          <a
            key={id}
            className={`modes__tab${id === section ? " is-on" : ""}`}
            href={path === "/" ? "#" : `#${path}`}
            aria-current={id === section ? "page" : undefined}
            onClick={(event) => {
              event.preventDefault();
              go(path);
            }}
          >
            {name}
          </a>
        ))}
      </nav>
      <div className="topbar__account">
        <AccountButton />
      </div>
      <nav className="topbar__tools" aria-label="Araçlar">
        <ThemeToggle />
      </nav>
    </header>
  );
}
