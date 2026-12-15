import { useEffect, useRef, useState, type CSSProperties } from "react";
import { PASS, upper, type Mode } from "@ortak/data/client";
import { msUntilNextDay } from "@travelle/core";
import type { useGame } from "./useGame.ts";
import { play } from "./sound.ts";
import { Lift } from "./Lift.tsx";
import { copyText } from "./share.ts";

type Game = ReturnType<typeof useGame>;
const rows = ["ERTYUIOPĞÜ", "ASDFGHJKLŞİ", "ZCVBNMÖÇ"];
const clean = (value: string) => upper(value.normalize("NFC")).replace(/[^ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZÂÎÛ]/g, "");

function Keys({ game }: { game: Game }) {
  const [hit, setHit] = useState("");
  const reset = useRef(0);
  const repeat = useRef(0);
  const stopErase = () => window.clearTimeout(repeat.current);
  const latest = useRef(game);
  latest.current = game;
  const holdErase = () => {
    stopErase();
    const erase = () => {
      const g = latest.current;
      if (!g.draft || g.pending) return;
      g.edit(g.draft.slice(0, -1));
      play("erase");
      repeat.current = window.setTimeout(erase, 70);
    };
    repeat.current = window.setTimeout(erase, 400);
  };
  const press = (value: string) => {
    if (game.pending) return;
    clearTimeout(reset.current);
    setHit(value);
    reset.current = window.setTimeout(() => setHit(""), 100);
    if (value === "Enter") game.submit();
    else if (value === "Backspace") {
      play("erase");
      game.edit(game.draft.slice(0, -1));
    } else {
      play("key");
      game.edit(game.draft + value);
    }
  };
  useEffect(
    () => () => {
      clearTimeout(reset.current);
      stopErase();
    },
    [],
  );
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.isComposing ||
        e.defaultPrevented ||
        document.querySelector('[role="dialog"],dialog[open]')
      )
        return;
      if (
        (e.target instanceof HTMLInputElement && !e.target.matches(".entry")) ||
        e.target instanceof HTMLTextAreaElement
      )
        return;
      if (e.key === "Enter" && e.target instanceof HTMLButtonElement) return;
      if (
        e.target instanceof HTMLInputElement &&
        e.target.selectionStart !== e.target.selectionEnd &&
        !e.key.startsWith("Arrow") &&
        e.key !== "Enter"
      )
        return;
      const value = e.key === "Enter" || e.key === "Backspace" ? e.key : e.key.length === 1 ? clean(e.key) : "";
      if (!value) return;
      e.preventDefault();
      document.querySelector<HTMLInputElement>(".entry")?.focus({ preventScroll: true });
      if (!e.repeat || e.key === "Backspace") press(value);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  return (
    <section className="keyboard" aria-label="Türkçe klavye" onMouseDown={(e) => e.preventDefault()}>
      {rows.map((r, i) => (
        <div className="keys" key={i}>
          {Array.from(r).map((c) => (
            <button key={c} className={"key" + (c === hit ? " hit" : "")} tabIndex={-1} onClick={() => press(c)}>
              {c}
            </button>
          ))}
          {i === 2 && (
            <button
              className={"key erase" + (hit === "Backspace" ? " hit" : "")}
              aria-label="Harf sil"
              tabIndex={-1}
              onPointerDown={holdErase}
              onPointerUp={stopErase}
              onPointerLeave={stopErase}
              onPointerCancel={stopErase}
              onClick={() => press("Backspace")}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9L2 12zM12 9l6 6m0-6-6 6" />
              </svg>
            </button>
          )}
        </div>
      ))}
      <div className="actions">
        {game.round!.moves.length < game.steps.length - 1 && (
          <button
            className="action secondary"
            disabled={game.pending}
            onClick={() => game.submit(true)}
            title="Bir hakkını kullanıp sıradaki ipucunu aç"
          >
            Pas geç{" "}
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m6 5 8 7-8 7M18 5v14" />
            </svg>
          </button>
        )}
        <button
          className={"primary action" + (hit === "Enter" ? " hit" : "")}
          disabled={game.pending || !game.draft}
          onClick={() => press("Enter")}
        >
          Dene{" "}
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20 5v8H4m5-5-5 5 5 5" />
          </svg>
        </button>
      </div>
    </section>
  );
}

function Countdown() {
  const [ms, set] = useState(msUntilNextDay);
  useEffect(() => {
    const timer = setInterval(() => set(msUntilNextDay()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <span className="countdown">
      Yeni kelimeye{" "}
      <b>
        {[3600, 60, 1]
          .map((unit, i) => String(Math.floor(ms / 1000 / unit) % (i === 0 ? 100 : 60)).padStart(2, "0"))
          .join(":")}
      </b>
    </span>
  );
}

function Result({ game, mode, number, practice }: { game: Game; mode: Mode; number: number; practice: () => void }) {
  const [copied, set] = useState("");
  const { moves } = game.round!;
  const won = game.status === "won";
  const daily = mode === "daily";
  const pattern =
    moves.map((m, i) => (won && i === moves.length - 1 ? "🟩" : m === PASS ? "🟨" : "⬛")).join("") +
    "⬜".repeat(game.steps.length - moves.length);
  const text = `ortak ${daily ? "#" + number : "∞"} · ${won ? moves.length : "X"}/${game.steps.length}\n${pattern}\nakinozgen.com/games/ortak/`;
  useEffect(() => {
    if (copied !== "Kopyalandı") return;
    const timer = setTimeout(() => set(""), 2300);
    return () => clearTimeout(timer);
  }, [copied]);
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch (e) {
        if (e instanceof Error && e.name === "AbortError") return;
      }
    }
    set((await copyText(text)) ? "Kopyalandı" : "manual");
  };
  return (
    <section className="outcome">
      <h2 role="status">
        {won
          ? moves.length === game.steps.length
            ? "Son anda bildin!"
            : ["Tekte bildin!", "İkide bildin!", "Üçte bildin!", "Dörtte bildin!"][moves.length - 1]
          : "Bu kez olmadı"}
      </h2>
      {daily && <Countdown />}
      <div className="actions">
        <button className="action secondary" onClick={share}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 14V3m-5 5 5-5 5 5M5 12H4v9h16v-9h-1" />
          </svg>
          {copied === "Kopyalandı" ? copied : "Paylaş"}
        </button>
        <button className="action primary" onClick={daily ? practice : game.next} disabled={game.pending}>
          {daily ? "Sonsuz oyna" : "Sonraki kelime"}
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 12h16m-7-7 7 7-7 7" />
          </svg>
        </button>
      </div>
      {copied === "manual" && (
        <textarea aria-label="Paylaşım metni" readOnly value={text} onFocus={(e) => e.target.select()} />
      )}
    </section>
  );
}

/** Read the boxes aloud: "5 harfli, B ile başlıyor". */
function spell(letters: string[]) {
  const known = letters.flatMap((c, i) => (c ? [i === 0 ? upper(c) + " ile başlıyor" : upper(c) + " ile bitiyor"] : []));
  return [letters.length + " harfli", ...known].join(", ");
}

function Burst() {
  return (
    <div className="burst" aria-hidden="true">
      {Array.from({ length: 32 }, (_, i) => {
        const angle = (i * Math.PI) / 16,
          distance = 42 + ((i * 23) % 32);
        const style = {
          "--dx": Math.cos(angle) * distance + "cqw",
          "--dy": Math.sin(angle) * distance + "cqw",
          "--turn": i * 83 + "deg",
          animationDelay: (i % 6) * 0.035 + "s",
        } as CSSProperties;
        return <i key={i} style={style} />;
      })}
    </div>
  );
}

export function Board({
  game,
  number,
  mode,
  practice,
}: {
  game: Game;
  number: number;
  mode: Mode;
  practice: () => void;
}) {
  const { round, feedback, failed, pending, status, draft } = game;
  const entry = useRef<HTMLInputElement>(null);
  const over = status !== "playing";
  const ready = !!round && !over;
  useEffect(() => {
    if (ready && !document.querySelector('[role="dialog"],dialog[open]')) entry.current?.focus({ preventScroll: true });
  }, [ready]);
  const { kind, id, text } = feedback;
  const moves = round?.moves ?? [];
  useEffect(() => {
    if (kind !== "none") play(kind, moves.length);
  }, [kind, id, moves.length]);
  const error = failed && (
    <div className="failure" role="alert">
      Bağlantı kurulamadı. <button onClick={game.retry}>Tekrar dene</button>
    </div>
  );
  if (!round && failed) return <div className="empty">{error}</div>;
  const word = over ? upper(round!.verdict.answer!) : draft;
  const { letters, topic, hint } = round?.verdict ?? {};
  const last = moves.length === game.steps.length - 1;
  // Once a topic or description is on the board, the guidance only repeats what the board shows.
  const notice =
    (last && kind === "miss" ? "" : text) ||
    (last ? "Son hak." : topic ? "" : ["Beş boşluğa da uyan kelimeyi yaz.", "İki ifadeye de uyan kelimeyi bul."][moves.length]);
  const fresh = kind === "won" || kind === "lost";
  return (
    <div className={"board " + (round ? status : "loading") + (fresh ? " fresh" : "")} aria-busy={pending}>
      <div className="tickets" onClick={() => entry.current?.focus({ preventScroll: true })}>
        {game.steps.map((i) => {
          const clue = round?.verdict.clues[i];
          const long = (clue?.length ?? 0) > 14;
          const style = {
            "--i": i,
            "--delay": (fresh ? i * 0.105 : 0) + "s",
            "--size": Math.min(5.2, (letters ? 40 : 46) / Math.max(word.length, game.size, 1)) + "cqw",
            "--clue-size": (long ? 4.25 : 5.2) + "cqw",
          } as CSSProperties;
          return (
            <div className={"ticket t" + i + (clue ? " open" : "")} style={style} key={i}>
              <div className="flip">
                <div className="back" aria-hidden="true">
                  <div className="back-title">
                    <svg viewBox="0 0 24 24">
                      <rect x="5" y="10" width="14" height="11" rx="3" />
                      <path d="M8 10V7a4 4 0 1 1 8 0v3M12 14v3" />
                    </svg>
                    {i + 1}. ipucu
                  </div>
                </div>
                <div className="front" aria-hidden={!clue}>
                  <span className="index" aria-hidden="true">
                    {i + 1}
                  </span>
                  {letters ? (
                    <span className={"prefix slots" + (word ? " filled" : "")}>
                      {letters.map((given, j) => {
                        const typed = word[j];
                        const state = typed ? "typed" : given ? "given" : "blank";
                        return (
                          <span key={j + (typed ?? given)} className={state + (j === word.length ? " next" : "")}>
                            {typed ?? upper(given)}
                          </span>
                        );
                      })}
                    </span>
                  ) : (
                    <span className={"prefix" + (word ? " filled" : "")}>
                      {word.split("").map((c, j) => (
                        <span key={c + j}>{c}</span>
                      ))}
                    </span>
                  )}
                  <span className={clue?.includes(" ") || long ? "clue wrap" : "clue"}>{clue && upper(clue)}</span>
                </div>
              </div>
              {round && !clue && i === round.verdict.clues.length && !pending && (
                <Lift index={i} submit={() => game.submit(true)} />
              )}
            </div>
          );
        })}
        {round && !over && (
          <input
            className="entry"
            ref={entry}
            aria-label="Tahminin"
            type="text"
            inputMode="none"
            autoComplete="off"
            spellCheck={false}
            value={draft}
            onChange={(e) => game.edit(clean(e.target.value))}
            maxLength={game.size || 15}
            readOnly={pending}
          />
        )}
        {kind === "won" && <Burst />}
      </div>
      <span role="status" className="visually-hidden">
        {round?.verdict.clues.map((c) => [over ? word : "Boşluk", c].join(" ")).join(". ")}
        {letters && !over && ". " + spell(letters)}
      </span>
      <div className="notice" aria-live="polite">
        {(topic || hint) && (
          <div className="aids">
            {topic && (
              <span className="topic" key={topic}>
                <span>Konu</span> {topic}
              </span>
            )}
            {hint && (
              <span className="hint" key={hint}>
                {hint}
              </span>
            )}
          </div>
        )}
        {moves.length > 0 && (
          <div className="guesses" aria-label="Tahminlerin">
            {moves.map((w, i) => (
              <span
                key={i}
                className={status === "won" && i === moves.length - 1 ? "right" : w === PASS ? "skip" : "missed"}
              >
                {w === PASS ? "Pas" : upper(w)}
              </span>
            ))}
          </div>
        )}
        {error ||
          (!over && (
            <span
              key={id}
              role={kind === "invalid" && text ? "alert" : undefined}
              className={text && kind === "invalid" ? "shake" : ""}
            >
              {!round ? "Kartlar dağıtılıyor…" : pending ? "Kontrol ediliyor…" : notice}
            </span>
          ))}
      </div>
      {over ? (
        <Result game={game} number={number} mode={mode} practice={practice} />
      ) : round ? (
        <Keys game={game} />
      ) : (
        <div className="keyboard skeleton" />
      )}
    </div>
  );
}
