import { AccountButton } from "@akinozgen/account/client";
import { type MouseEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { type Chapter, snapshot, subscribe, toggleMuted } from "./game/bridge.ts";

const CHAPTERS: { id: Chapter; name: string; href: string }[] = [
  { id: "depo", name: "Depo 07", href: import.meta.env.BASE_URL },
  { id: "sahil", name: "Son Vapur", href: "#sahil" },
];

/** After a click (not a key press) on the bar, the keyboard goes back to the game. */
function backToGame(event: MouseEvent): void {
  if (event.detail > 0) document.getElementById("ui")?.focus({ preventScroll: true });
}

/** The bar across the top, as in every game of the family: the name, the two chapters, the account and the tools. */
export function TopBar(): React.ReactElement {
  const { muted, chapter } = useSyncExternalStore(subscribe, snapshot);
  const [help, setHelp] = useState(false);
  const sound = muted ? "Sesi aç" : "Sesi kapat";
  return (
    <header className="topbar">
      <div className="brand">
        <svg viewBox="0 0 16 16" className="brand__mark" shapeRendering="crispEdges" aria-hidden="true">
          <path className="brand__beam" d="M10 5h2V4h2V3h2v10h-2v-1h-2v-1h-2z" />
          <path className="brand__lens" d="M8 5h2v6H8z" />
          <path className="brand__body" d="M0 6h6V5h2v6H6v-1H0z" />
        </svg>
        <h1 className="brand__name">Bora</h1>
        <span className="brand__tag">Gece vardiyası</span>
        <a className="brand__home" href="/games/">
          akinozgen.com/games
        </a>
      </div>
      <nav className="modes" aria-label="Bölüm">
        {CHAPTERS.map(({ id, name, href }) => (
          <a
            key={id}
            className={`modes__tab${id === chapter ? " is-on" : ""}`}
            href={href}
            aria-current={id === chapter ? "page" : undefined}
            onClick={(event) => {
              // The chapter on screen: a click shouldn't start it over.
              if (id === chapter) event.preventDefault();
              backToGame(event);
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
        <button
          type="button"
          className="icon-button"
          aria-label={sound}
          title={sound}
          onClick={(event) => {
            toggleMuted();
            backToGame(event);
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 9h4l5-5v16l-5-5H3z" />
            <path d={muted ? "m16 10 5 5m0-5-5 5" : "M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"} />
          </svg>
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="Nasıl oynanır?"
          title="Nasıl oynanır?"
          onClick={() => setHelp(true)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M9.6 9.3a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6" />
            <circle cx="12" cy="17" r=".6" />
          </svg>
        </button>
      </nav>
      {help && <Help close={() => setHelp(false)} />}
    </header>
  );
}

const KEYS: [string, string][] = [
  ["WASD", "Yürü"],
  ["Shift", "Koş"],
  ["C", "Eğil"],
  ["Fare", "Bak, feneri yönelt"],
  ["E", "Etkileş"],
  ["F", "Feneri aç, kapat"],
  ["Sol tık", "Sahilde ışık at"],
  ["Boşluk", "Sahilde atıl"],
  ["Esc", "Sahilde duraklat"],
  ["M", "Sesi aç, kapat"],
];

function Help({ close }: { close: () => void }): React.ReactElement {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby="help-title"
      onCancel={close}
      onClick={(event) => {
        if (event.target === ref.current) close();
      }}
    >
      <div className="sheet-inner">
        <header>
          <h2 id="help-title">Nasıl oynanır?</h2>
          <button type="button" className="icon-button" aria-label="Kapat" onClick={close}>
            ×
          </button>
        </header>
        <p>
          <strong>Depo 07:</strong> eksik sigortayı bul, kepengin yanındaki panoya tak ve kıyıya çık.
        </p>
        <p>
          <strong>Son Vapur:</strong> Poyraz, Tarçın ve Pamuk'u bul, iskelede zili çal, on beş saniye dayan ve vapura
          bin. Feneri gölgelere tutmak onları yavaşlatır, ışık atmak dağıtır. Tramvay zili çalınca raylardan çekil.
        </p>
        <dl className="keys">
          {KEYS.map(([key, does]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{does}</dd>
            </div>
          ))}
        </dl>
        <p className="muted">Dokunmatik ekranda solda sürükleyerek yürü, sağda sürükleyerek bak.</p>
      </div>
    </dialog>
  );
}
