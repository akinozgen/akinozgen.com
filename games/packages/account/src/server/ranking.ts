import { type AvatarId, type Board, BOARD_TOP, type BoardDef, type BoardEntry } from "../protocol.ts";

/**
 * The games' leaderboards, ranked (worker/boards.ts reads them from D1).
 * Only players who said yes are listed; the player asking is also counted,
 * to tell them where they stand, but never shown to anyone else.
 */

/** A week, for the endless modes and harfiyen. */
export const WEEK = 7 * 86_400_000;

export interface Player {
  id: string;
  name: string;
  avatar: AvatarId | null;
  /** Said yes to being listed. */
  listed: boolean;
}

/** A finished puzzle, read the same way for every game (each game's result is its own; see the games' record.ts). */
export interface Outcome {
  won: boolean;
  guesses: number | null;
  hints: number;
  /** sizele's points, the only game scored in points. */
  score: number | null;
  hard: boolean;
}

export function outcomeOf(raw: unknown): Outcome | null {
  if (!raw || typeof raw !== "object") return null;
  const result = raw as Record<string, unknown>;
  const score = typeof result.total === "number" ? result.total : null;
  if (score === null && typeof result.won !== "boolean") return null;
  const claimed = result.claimed as { hard?: unknown } | null | undefined;
  return {
    won: score !== null || result.won === true,
    guesses: typeof result.guesses === "number" ? result.guesses : null,
    hints: typeof result.hints === "number" ? result.hints : 0,
    score,
    hard: result.hard === true || claimed?.hard === true,
  };
}

export interface DayLine {
  player: Player;
  outcome: Outcome;
  seconds: number;
}

export interface WeekLine {
  player: Player;
  outcome: Outcome;
}

type Numbers = Omit<BoardEntry, "rank" | "name" | "avatar">;
interface Ranked<T> {
  player: Player;
  /** What the board shows for the player. */
  entry: Numbers;
  /** What it ranks them by. */
  by: T;
}

/**
 * Ranks lines best first, a tie sharing its place ("1, 1, 3"): the listed
 * players among themselves, and the player asking, if they aren't listed,
 * where they would be.
 */
function board<T>(lines: Ranked<T>[], compare: (a: T, b: T) => number, me: string | null): Board {
  const listed = lines.filter((line) => line.player.listed).sort((a, b) => compare(a.by, b.by));
  const ranks: number[] = [];
  listed.forEach((line, i) => ranks.push(i > 0 && compare(listed[i - 1].by, line.by) === 0 ? ranks[i - 1] : i + 1));
  const entry = (line: Ranked<T>, rank: number): BoardEntry => ({ rank, name: line.player.name, avatar: line.player.avatar, ...line.entry });
  const top = listed.slice(0, BOARD_TOP).map((line, i) => entry(line, ranks[i]));

  const own = me === null ? undefined : lines.find((line) => line.player.id === me);
  let mine: Board["me"] = null;
  if (own?.player.listed) mine = { ...entry(own, ranks[listed.indexOf(own)]), listed: true };
  else if (own) mine = { ...entry(own, 1 + listed.filter((line) => compare(line.by, own.by) < 0).length), listed: false };
  return { top, players: listed.length, me: mine };
}

/** One day's puzzle: points, or else solved before not, fewer guesses, fewer hints; the quicker one on a tie. */
export function rankDay(lines: DayLine[], def: BoardDef, me: string | null): Board {
  const ranked = lines
    .filter((line) => !def.hard || line.outcome.hard)
    .map((line): Ranked<DayLine> => {
      const { won, guesses, hints, score } = line.outcome;
      const entry: Numbers =
        score !== null
          ? { score, seconds: line.seconds }
          : { won, ...(guesses !== null ? { guesses } : {}), ...(hints > 0 ? { hints } : {}), seconds: line.seconds };
      return { player: line.player, entry, by: line };
    });
  return board(ranked, compareDay, me);
}

const compareDay = (a: DayLine, b: DayLine): number =>
  a.outcome.score !== null || b.outcome.score !== null
    ? (b.outcome.score ?? -1) - (a.outcome.score ?? -1) || a.seconds - b.seconds
    : Number(b.outcome.won) - Number(a.outcome.won) ||
      (a.outcome.guesses ?? 0) - (b.outcome.guesses ?? 0) ||
      a.outcome.hints - b.outcome.hints ||
      a.seconds - b.seconds;

/** A week: the most solved (or the best points), then the fewer rounds it took. */
export function rankWeek(lines: WeekLine[], def: BoardDef, me: string | null): Board {
  const tallies = new Map<string, { player: Player; wins: number; played: number; best: number | null }>();
  for (const { player, outcome } of lines) {
    if (def.hard && !outcome.hard) continue;
    const tally = tallies.get(player.id) ?? { player, wins: 0, played: 0, best: null };
    tally.played++;
    if (outcome.won) tally.wins++;
    if (outcome.score !== null) tally.best = Math.max(tally.best ?? outcome.score, outcome.score);
    tallies.set(player.id, tally);
  }
  const ranked = [...tallies.values()].map(
    ({ player, wins, played, best }): Ranked<{ top: number; played: number }> => ({
      player,
      entry: best !== null ? { best, played } : { wins, played },
      by: { top: best ?? wins, played },
    }),
  );
  return board(ranked, (a, b) => b.top - a.top || a.played - b.played, me);
}
