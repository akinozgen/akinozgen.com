import { placesOf, type Table, upper } from "@harfiyen/engine";
import { useEffect, useRef } from "react";
import { Confetti } from "./Confetti.tsx";
import { leavingTable, type Players, usePlayers } from "./players.tsx";

const signed = (n: number): string => (n > 0 ? `+${n}` : `${n}`);

function reasonText(game: Table, players: Players): string {
  const over = game.over!;
  const many = players.others.length > 1;
  const last = game.log[game.log.length - 1]?.player;
  if (over.reason === "out") {
    // Whoever made the last move went out, whatever the leftovers came to (a lone joker is worth nothing).
    const finisher = last === players.me ? "Elini sen bitirdin" : `${players.name(last ?? players.others[0])} elini bitirdi`;
    const moved = Math.max(...over.leftovers);
    return moved > 0 ? `${finisher}; kalan harflerin ${moved} puanı el değiştirdi.` : `${finisher}.`;
  }
  if (over.reason === "stuck") return "Art arda pas ve değiştirme: oyun olduğu gibi bitti.";
  if (leavingTable(players)) {
    const turn = game.log[game.log.length - 1];
    const forced = turn?.kind === "resign" && turn.forced === true;
    if (last === players.me) return forced ? "Sıran iki kez atlandığı için oyundan düştün." : "Oyundan ayrıldın.";
    return last === undefined ? "Oyun bitti." : `${players.name(last)} ${forced ? "oyundan düştü" : "oyundan ayrıldı"}; masada tek oyuncu kaldı.`;
  }
  if (many) {
    if (last === players.me) return "Pes ettin.";
    return last === undefined ? "Oyun bitti." : `${players.name(last)} pes etti; masada tek oyuncu kaldı.`;
  }
  return over.winner === players.me ? `${players.name(players.others[0])} pes etti.` : "Pes ettin.";
}

/** The seats in finishing order: by place, then score, then seat. */
export function standings(game: Pick<Table, "scores" | "log" | "out" | "over">): { seat: number; place: number }[] {
  const places = placesOf(game);
  return places
    .map((place, seat) => ({ seat, place }))
    .sort((a, b) => a.place - b.place || game.scores[b.seat] - game.scores[a.seat] || a.seat - b.seat);
}

/** The banner's headline: who won, or where the player came. */
function headline(game: Table, players: Players): { text: string; outcome: "won" | "lost" | "draw" } {
  const over = game.over!;
  if (players.others.length === 1) {
    const them = players.others[0];
    if (over.winner === players.me) return { text: "Kazandın", outcome: "won" };
    if (over.winner === them) return { text: `${players.name(them)} kazandı`, outcome: "lost" };
    return { text: "Berabere", outcome: "draw" };
  }
  const places = placesOf(game);
  const mine = places[players.me];
  const firsts = places.flatMap((place, seat) => (place === 1 ? [seat] : []));
  if (mine === 1) return firsts.length === 1 ? { text: "Kazandın", outcome: "won" } : { text: "Birinciliği paylaştın", outcome: "draw" };
  // Out of the game, the place says little; who won says it all.
  if (game.out?.[players.me] && over.winner !== null) return { text: `${players.name(over.winner)} kazandı`, outcome: "lost" };
  return { text: `${mine}. oldun`, outcome: "lost" };
}

/** Under the board when the game is over: who won, by how much, and a way back in. */
export function ResultBanner({
  game,
  onAgain,
  onNew,
  againLabel = "Yeniden oyna",
  againDisabled = false,
  newLabel = "Ayarla…",
}: {
  game: Table;
  onAgain: () => void;
  onNew: () => void;
  againLabel?: string;
  againDisabled?: boolean;
  newLabel?: string;
}): React.ReactElement {
  const players = usePlayers();
  const many = players.others.length > 1;
  const { text, outcome } = headline(game, players);
  const again = useRef<HTMLButtonElement>(null);
  useEffect(() => again.current?.focus({ preventScroll: true }), []);
  return (
    <section className={`result result--${outcome}${many ? " result--many" : ""}`} role="status">
      {outcome === "won" && <Confetti />}
      <div className="result__text">
        <p className="result__kicker">{text}</p>
        {many ? (
          <Standings game={game} />
        ) : (
          <p className="result__score">
            <span className="result__you">{game.scores[players.me]}</span>
            <span className="result__dash">–</span>
            <span className="result__bot">{game.scores[players.others[0]]}</span>
          </p>
        )}
        <p className="result__why">{reasonText(game, players)}</p>
      </div>
      <div className="result__actions">
        <button ref={again} type="button" className="button button--primary" onClick={onAgain} disabled={againDisabled}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4" />
          </svg>
          {againLabel}
        </button>
        <button type="button" className="button" onClick={onNew}>
          {newLabel}
        </button>
      </div>
    </section>
  );
}

/** Three or four at the end: each seat in order, with its place, score and what the leftovers did to it. */
function Standings({ game }: { game: Table }): React.ReactElement {
  const players = usePlayers();
  const leftovers = game.over!.leftovers;
  return (
    <ol className="standings" aria-label="Sıralama">
      {standings(game).map(({ seat, place }) => (
        <li
          key={seat}
          className={`standings__row standings__row--${players.tone(seat)}${seat === players.me ? " is-you" : ""}${place === 1 ? " is-first" : ""}`}
        >
          <span className="standings__place">{place}.</span>
          <span className="standings__name">
            <span className="standings__dot" aria-hidden="true" />
            {players.name(seat)}
            {game.out?.[seat] && <span className="standings__note">{leavingTable(players) ? "ayrıldı" : "pes etti"}</span>}
          </span>
          <span className="standings__score">{game.scores[seat]}</span>
          <span className="standings__left" title="Kalan harfler">
            {leftovers[seat] !== 0 ? signed(leftovers[seat]) : ""}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** In the panel when the game is over: how the game went for you. */
export function EndSummary({ game }: { game: Table }): React.ReactElement {
  const players = usePlayers();
  const { me, others } = players;
  const plays = game.log.filter((t): t is Extract<typeof t, { kind: "play" }> => t.kind === "play" && t.player === me);
  const best = plays.reduce<(typeof plays)[number] | null>((top, t) => (!top || t.score > top.score ? t : top), null);
  const bingos = plays.filter((t) => t.bingo).length;
  const average = plays.length > 0 ? Math.round(plays.reduce((sum, t) => sum + t.score, 0) / plays.length) : 0;
  const leftovers = game.over!.leftovers;
  return (
    <section className="summary" aria-label="Oyunun özeti">
      <h2 className="panel__title">Oyunun özeti</h2>
      <dl className="tally">
        <div className="tally__cell">
          <dt>Kelime</dt>
          <dd>{plays.length}</dd>
        </div>
        <div className="tally__cell">
          <dt>Hamle başı</dt>
          <dd>{average}</dd>
        </div>
        <div className="tally__cell">
          <dt>Hepsi +30</dt>
          <dd>{bingos}</dd>
        </div>
      </dl>
      {best && (
        <p className="summary__best">
          En iyi hamlen <strong>{upper(best.words[0])}</strong> <span className="summary__pts">+{best.score}</span>
        </p>
      )}
      {leftovers.some((change) => change !== 0) && (
        <p className="summary__left muted">
          Kalan harfler: sen {signed(leftovers[me])}
          {others.map((seat) => `, ${players.name(seat)} ${signed(leftovers[seat])}`).join("")}
        </p>
      )}
    </section>
  );
}
