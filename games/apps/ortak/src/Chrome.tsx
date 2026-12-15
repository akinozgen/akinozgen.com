import { AccountButton, Leaderboard } from "@akinozgen/account/client";
import type { Mode } from "@ortak/data/client";
import { useEffect, useRef, useState } from "react";
import { ThemeToggle } from "./ThemeToggle.tsx";
import { soundOn, toggleSound } from "./sound.ts";
import type { Stats } from "./stats.ts";

export type SheetName = "help" | "stats";

export function Header({
  mode,
  change,
  open,
}: {
  mode: Mode;
  change: (m: Mode) => void;
  open: (s: SheetName) => void;
}) {
  const [sound, setSound] = useState(soundOn);
  return (
    <header className="topbar">
      <div className="brand">
        <svg viewBox="0 0 32 32" className="brand__mark" fill="none" strokeWidth="3.6" aria-hidden="true">
          <circle cx="11" cy="12" r="8" stroke="var(--start)" />
          <circle cx="21" cy="12" r="8" stroke="var(--accent)" />
          <circle cx="16" cy="21" r="8" stroke="var(--end)" />
        </svg>
        <h1 className="brand__name">ortak</h1>
        <span className="brand__tag">Beş ipucu, tek kelime</span>
      </div>
      <nav className="modes" aria-label="Oyun modu">
        {(["daily", "endless"] as const).map((m) => (
          <button
            key={m}
            className={"modes__tab" + (m === mode ? " is-on" : "")}
            aria-current={m === mode ? "page" : undefined}
            onClick={() => change(m)}
          >
            {m === "daily" ? "Günlük" : "Sonsuz"}
          </button>
        ))}
      </nav>
      <div className="topbar__account">
        <AccountButton />
      </div>
      <nav className="topbar__tools" aria-label="Araçlar">
        <button
          className="icon-button"
          onClick={() => setSound(toggleSound())}
          aria-label="Ses"
          title={sound ? "Sesi kapat" : "Sesi aç"}
          aria-pressed={sound}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 9h4l5-5v16l-5-5H3z" />
            <path d={sound ? "M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" : "m16 10 5 5m0-5-5 5"} />
          </svg>
        </button>
        <ThemeToggle />
        <button className="icon-button" aria-label="İstatistikler" onClick={() => open("stats")}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 20V11M12 20V5M19 20v-6" />
          </svg>
        </button>
        <button className="icon-button" aria-label="Nasıl oynanır?" onClick={() => open("help")}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M9.6 9.3a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6" />
            <circle cx="12" cy="17" r=".6" />
          </svg>
        </button>
      </nav>
    </header>
  );
}

function Summary({ stats }: { stats: Stats }) {
  const wins = stats.wins.reduce((a, b) => a + b, 0);
  return (
    <>
      <dl className="stats__grid">
        {[
          ["Oyun", stats.played],
          ["Zafer", wins],
          ["Başarı", "%" + (stats.played ? Math.round((100 * wins) / stats.played) : 0)],
          ["Seri", stats.streak],
          ["Rekor", stats.best],
        ].map(([k, v]) => (
          <div className="stats__cell" key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="bars">
        {stats.wins.map((v, i) => (
          <div key={i}>
            <span>{i + 1}. hak</span>
            <b style={{ width: (v / Math.max(1, ...stats.wins)) * 80 + "%" }}>{v}</b>
          </div>
        ))}
      </div>
    </>
  );
}

export function Sheet({
  name,
  stats,
  date,
  close,
}: {
  name: SheetName;
  stats: Record<Mode, Stats>;
  date: string;
  close: () => void;
}) {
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
      aria-labelledby="title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="sheet-inner">
        <header>
          <h2 id="title">{name === "stats" ? "İstatistikler" : "Nasıl oynanır?"}</h2>
          <button className="icon-button" aria-label="Kapat" onClick={close}>
            ×
          </button>
        </header>
        {name === "help" ? (
          <>
            <p>
              Beş ifadenin de başına gelen <strong>tek kelimeyi</strong> bul. Beş hakkın var.
            </p>
            <div className="example">
              {["yığını", "torbası", "ocağı", "fırtınası", "saati"].map((c, i) => (
                <div key={c} style={{ animationDelay: i * 0.1 + "s" }}>
                  <b>kum</b> {c}
                </div>
              ))}
            </div>
            <p>
              Kutular kelimenin kaç harfli olduğunu gösterir. Yazdığın kelime açık kartların hepsine yerleşir.{" "}
              <strong>Dene</strong> ile gönder.
            </p>
            <p>
              Yanlış tahmin veya pas bir hak götürür ve yeni bir yardım açar: 2. kartta konu, 3. kartta ilk harf, 4.
              kartta kısa bir tarif, 5. kartta bir harf daha. Sıradaki kartı yukarı kaydırarak da pas geçebilirsin.
            </p>
            <p>Sözlükte olmayan, kutulara sığmayan ve daha önce denediğin kelimeler hakkını götürmez.</p>
            <button className="action primary wide" onClick={close}>
              Anladım
            </button>
          </>
        ) : (
          <>
            <h3>Günlük</h3>
            <Summary stats={stats.daily} />
            <h3>Sonsuz</h3>
            <Summary stats={stats.endless} />
            <Leaderboard game="ortak" day={date} lang="tr" />
          </>
        )}
      </div>
    </dialog>
  );
}
