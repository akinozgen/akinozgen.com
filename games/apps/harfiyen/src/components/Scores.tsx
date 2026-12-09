import { type Level, type Table, type Turn, upper } from "@harfiyen/engine";
import { leavingTable, usePlayers } from "./players.tsx";

export const LEVEL_NAME: Record<Level, string> = { kolay: "Kolay", orta: "Orta", zor: "Zor" };

/**
 * A turn in a few words, said of a third person. At a table of three or four
 * (`many`) giving up is leaving, and the server's doing for a player who let
 * their turn sit (`forced`) is said as such.
 */
export function describe(turn: Turn, many = false): string {
  switch (turn.kind) {
    case "play":
      return turn.words.map((word) => upper(word)).join(", ");
    case "swap":
      return `${turn.count} harf değiştirdi`;
    case "pass":
      return turn.forced ? "sırası atlandı, pas sayıldı" : "pas geçti";
    case "resign":
      return many ? (turn.forced ? "oyundan düştü" : "oyundan ayrıldı") : "pes etti";
  }
}

/**
 * Every seat's total after every turn, from the start — one row per turn,
 * one number per seat — with the leftover settling at the end last.
 */
export function runningTotals(game: Pick<Table, "log" | "scores" | "over">): number[][] {
  const running = game.scores.map(() => 0);
  const totals = [[...running]];
  for (const turn of game.log) {
    if (turn.kind === "play") running[turn.player] += turn.score;
    totals.push([...running]);
  }
  if (game.over && game.over.leftovers.some((change) => change !== 0)) totals.push([...game.scores]);
  return totals;
}

/** The player's score less the best of everyone else's: ahead above zero, behind below. */
export function leadOf(scores: readonly number[], me: number): number {
  return scores[me] - Math.max(...scores.filter((_, seat) => seat !== me));
}

function Dots(): React.ReactElement {
  return (
    <span className="dots" aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

/**
 * Every score, whose turn it is, the lead and the bag. Compact on a phone, a
 * full card in the panel. Two players face each other with a tug between
 * them; three or four sit as equal chips on a phone, a two-by-two grid wide.
 */
export function Scoreboard({
  game,
  level,
  thinking,
  compact = false,
  onBag,
}: {
  game: Table;
  /** The computer's level, shown beside it; not online. */
  level?: Level;
  thinking: boolean;
  compact?: boolean;
  onBag?: () => void;
}): React.ReactElement {
  const players = usePlayers();
  const { me, others } = players;
  const many = others.length > 1;
  const them = others[0];
  const you = game.scores[me];
  const bot = game.scores[them];
  const diff = leadOf(game.scores, me);
  const total = Math.max(0, you) + Math.max(0, bot);
  const share = total === 0 ? 50 : (Math.max(0, you) / total) * 100;
  const lead =
    diff === 0
      ? game.log.length === 0
        ? "Henüz puan yok"
        : many
          ? "Öndekiyle başa baş"
          : "Başa baş"
      : diff > 0
        ? game.over
          ? `${diff} puan farkla`
          : `${diff} puan öndesin`
        : game.over
          ? `${-diff} puan farkla`
          : many
            ? `Öndekine ${-diff} puan uzaktasın`
            : `${-diff} puan geridesin`;

  const side = (player: number, chip = false): React.ReactElement => {
    const turn = game.turn === player && !game.over;
    const won = game.over?.winner === player;
    const out = game.out?.[player] === true;
    return (
      <div
        key={player}
        className={`score score--${players.tone(player)}${turn ? " is-turn" : ""}${won ? " is-winner" : ""}${out ? " is-out" : ""}`}
        aria-current={turn ? "true" : undefined}
      >
        <span className="score__name">
          <span
            className={`score__dot${players.online && player !== me ? (players.online[player] ? " is-online" : " is-away") : ""}`}
            aria-hidden="true"
          />
          {chip ? (
            <span className={`score__short${[...players.short(player)].length >= 6 ? " is-long" : [...players.short(player)].length === 5 ? " is-mid" : ""}`}>
              {players.short(player)}
            </span>
          ) : (
            <>
              <span className="score__full">{players.name(player)}</span>
              {compact && <span className="score__short">{players.short(player)}</span>}
            </>
          )}
          {/* At a bigger table the level is said once, above the board. */}
          {player !== me && level && !many && <span className="score__level">{LEVEL_NAME[level]}</span>}
        </span>
        <span className="score__points" key={game.scores[player]}>
          {game.scores[player]}
        </span>
        {!compact && (
          <span className="score__state">
            {won ? (
              <>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 18h16M5 18 3.5 8l5 4L12 5l3.5 7 5-4L19 18" />
                </svg>
                Kazandı
              </>
            ) : out ? (
              "Ayrıldı"
            ) : turn && player === me ? (
              "Sıra sende"
            ) : turn && thinking ? (
              <>
                Düşünüyor
                <Dots />
              </>
            ) : turn ? (
              "Sırası"
            ) : (
              " "
            )}
          </span>
        )}
        {/* A chip at a bigger table has no room beside its points: the highlight and the status line say it. */}
        {compact && !chip && turn && player !== me && thinking && <Dots />}
      </div>
    );
  };

  const bag = (
    <button type="button" className="strip__bag" onClick={onBag} aria-label={`Torbada ${game.bagCount} taş; kalan harfleri gör`}>
      <BagIcon />
      <span>{game.bagCount}</span>
    </button>
  );

  if (compact && many) {
    const said = [me, ...others].map((seat) => `${players.name(seat)} ${game.scores[seat]}`).join(", ");
    return (
      <div className="strip strip--many" aria-label={said} style={{ "--seats": others.length + 1 } as React.CSSProperties}>
        {[me, ...others].map((seat) => side(seat, true))}
        {bag}
      </div>
    );
  }

  if (compact) {
    return (
      <div className="strip" aria-label={`Sen ${you}, ${players.bot ? "bilgisayar" : players.name(them)} ${bot}`}>
        {side(me)}
        <span className={`strip__diff${diff > 0 ? " is-ahead" : diff < 0 ? " is-behind" : ""}`} aria-hidden="true">
          {diff > 0 ? `▲${diff}` : diff < 0 ? `▼${-diff}` : "="}
        </span>
        {side(them)}
        {bag}
      </div>
    );
  }

  return (
    <section className={`board-score${many ? " board-score--many" : ""}`} aria-label="Puan durumu">
      <div className="board-score__sides">
        {side(me)}
        {others.map((seat) => side(seat))}
      </div>
      {!many && (
        <div className="tug" aria-hidden="true">
          <span className="tug__you" style={{ width: `${share}%` }} />
          <span className="tug__bot" />
        </div>
      )}
      <p className="board-score__lead">
        <span className={diff > 0 ? "is-ahead" : diff < 0 ? "is-behind" : ""}>{lead}</span>
        <span className="board-score__bag">
          <BagIcon />
          Torbada {game.bagCount} taş
        </span>
      </p>
    </section>
  );
}

export function BagIcon(): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="bag-icon">
      <path d="M8 7V6a4 4 0 0 1 8 0v1" />
      <path d="M5 7h14l-1.2 12.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z" />
    </svg>
  );
}

/** Every turn so far, newest first, with each player's running total. */
export function MoveLog({ game }: { game: Table }): React.ReactElement {
  const players = usePlayers();
  const many = leavingTable(players);
  if (game.log.length === 0) return <p className="muted log__empty">Henüz hamle yok.</p>;
  const totals = runningTotals(game);
  return (
    <ol className="log" aria-label="Hamleler, en yenisi üstte">
      {[...game.log].reverse().map((turn, r) => {
        const i = game.log.length - 1 - r;
        const after = totals[i + 1];
        return (
          <li key={i} className={`log__turn log__turn--${players.tone(turn.player)}${r === 0 ? " is-last" : ""}`}>
            <span className="log__n">{i + 1}</span>
            <span className="log__what">
              <span className="log__who">{players.name(turn.player)}</span>
              <span className={`log__words${turn.kind === "play" ? "" : " is-quiet"}`}>{describe(turn, many)}</span>
              {turn.kind === "play" && (turn.bingo || turn.star) && (
                <span className="log__badges">
                  {turn.bingo && <span className="badge badge--bingo">Hepsi +30</span>}
                  {turn.star && <span className="badge badge--star">★ +25</span>}
                </span>
              )}
            </span>
            <span className="log__score">{turn.kind === "play" ? `+${turn.score}` : "–"}</span>
            <span className="log__total">{after[turn.player]}</span>
          </li>
        );
      })}
    </ol>
  );
}
