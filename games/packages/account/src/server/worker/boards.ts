import { defaultName, displayName } from "../../../../harfiyen/src/names.ts";
import { type Board, type BoardDef, type BoardGame, isAvatar } from "../../protocol.ts";
import { type DayLine, outcomeOf, type Player, rankDay, rankWeek, WEEK, type WeekLine } from "../ranking.ts";

/**
 * The games' leaderboards (migrations/0007_siralama.sql), read from what the
 * server already keeps: the daily puzzles' plays, judged by each game's own
 * API, and harfiyen's results; ranked in ../ranking.ts.
 */

/** The most plays one board reads. */
const MAX_LINES = 20_000;

interface PlayerRow {
  id: string;
  name: string | null;
  avatar: string | null;
  leaderboard: number | null;
}

const playerOf = (row: PlayerRow): Player => ({
  id: row.id,
  name: displayName(row.name ?? defaultName(row.id), row.id),
  avatar: isAvatar(row.avatar) ? row.avatar : null,
  listed: row.leaderboard === 1,
});

/** Reads one board. `day`: "YYYY-MM-DD", for a day's board. `me`: the account asking, if any. */
export async function readBoard(
  db: D1Database,
  game: BoardGame,
  def: BoardDef,
  day: string | null,
  me: string | null,
  now: number,
): Promise<Board | null> {
  const asking = me ?? "";
  if (game === "harfiyen") {
    const { results } = await db
      .prepare(
        `SELECT r.outcome, u.id, u.name, u.avatar, u.leaderboard FROM harfiyen_results r JOIN users u ON u.id = r.user_id
         WHERE r.ended_at >= ? AND r.outcome != 'abandoned' AND (r.players > 2) = ? AND (u.leaderboard = 1 OR u.id = ?)
         LIMIT ?`,
      )
      .bind(now - WEEK, def.table ? 1 : 0, asking, MAX_LINES)
      .all<PlayerRow & { outcome: string }>();
    const lines = results.map((row) => ({
      player: playerOf(row),
      outcome: { won: row.outcome === "won", guesses: null, hints: 0, score: null, hard: false },
    }));
    return rankWeek(lines, def, me);
  }

  if (def.span === "day") {
    if (day === null || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
    const { results } = await db
      .prepare(
        `SELECT p.result, p.started_at, p.finished_at, u.id, u.name, u.avatar, u.leaderboard FROM plays p JOIN users u ON u.id = p.user_id
         WHERE p.game = ? AND p.puzzle = ? AND p.finished_at IS NOT NULL AND (u.leaderboard = 1 OR u.id = ?)
         LIMIT ?`,
      )
      .bind(game, `d:${day}`, asking, MAX_LINES)
      .all<PlayerRow & { result: string; started_at: number; finished_at: number }>();
    const lines: DayLine[] = [];
    for (const row of results) {
      const outcome = outcomeOf(parse(row.result));
      if (outcome) lines.push({ player: playerOf(row), outcome, seconds: Math.max(0, Math.round((row.finished_at - row.started_at) / 1000)) });
    }
    return rankDay(lines, def, me);
  }

  const { results } = await db
    .prepare(
      `SELECT p.result, u.id, u.name, u.avatar, u.leaderboard FROM plays p JOIN users u ON u.id = p.user_id
       WHERE p.game = ? AND p.finished_at >= ? AND p.puzzle LIKE 'e:%' AND (u.leaderboard = 1 OR u.id = ?)
       LIMIT ?`,
    )
    .bind(game, now - WEEK, asking, MAX_LINES)
    .all<PlayerRow & { result: string }>();
  const lines: WeekLine[] = [];
  for (const row of results) {
    const outcome = outcomeOf(parse(row.result));
    if (outcome) lines.push({ player: playerOf(row), outcome });
  }
  return rankWeek(lines, def, me);
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
