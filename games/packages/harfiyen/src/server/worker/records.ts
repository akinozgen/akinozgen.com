import { isAvatar } from "../../../../account/src/protocol.ts";
import type { History, PastGame, PastOutcome, PastSeat } from "../protocol.ts";
import { resultStatements } from "../results.ts";
import type { Room } from "../room.ts";

/**
 * What a room leaves in the accounts' database (migrations/0002_harfiyen.sql,
 * 0005_harfiyen_masa.sql):
 * which accounts play in it, so each one's list of games is the same on every
 * device, and each finished game, for their history. Seats held by anything
 * but an account (an old device id nobody has moved over) are skipped:
 * the statements only touch ids that are accounts.
 */

const placeholders = (n: number): string => Array.from({ length: n }, () => "?").join(", ");

/** The room joins the lists of the accounts seated in it. */
export async function rememberRoom(db: D1Database, room: Room, now: number): Promise<void> {
  const seated = room.seats.filter((pub): pub is string => pub !== null);
  if (seated.length === 0) return;
  await db
    .prepare(
      `INSERT OR IGNORE INTO harfiyen_rooms (user_id, code, added_at)
       SELECT id, ?, ? FROM users WHERE id IN (${placeholders(seated.length)})`,
    )
    .bind(room.code, now, ...seated)
    .run();
}

/**
 * A game over: each seated account's result, once. In a game of three or
 * four, also called for `seats` the moment they leave; their rows are written
 * then, and the end brings their scores up to date (see results.ts).
 */
export async function recordResult(db: D1Database, room: Room, now: number, seats?: number[]): Promise<void> {
  const statements = resultStatements(room, now, seats).map(({ sql, params }) => db.prepare(sql).bind(...params));
  if (statements.length) await db.batch(statements);
}

/** Rooms an account plays in, newest first. */
export async function roomsOf(db: D1Database, userId: string, limit: number): Promise<string[]> {
  const { results } = await db
    .prepare("SELECT code FROM harfiyen_rooms WHERE user_id = ? ORDER BY added_at DESC LIMIT ?")
    .bind(userId, limit)
    .all<{ code: string }>();
  return results.map((row) => row.code);
}

/** A room leaves the lists of accounts that gave up their seat in it. */
export async function forgetRoom(db: D1Database, code: string, userIds: string[]): Promise<void> {
  if (userIds.length === 0) return;
  await db
    .prepare(`DELETE FROM harfiyen_rooms WHERE code = ? AND user_id IN (${placeholders(userIds.length)})`)
    .bind(code, ...userIds)
    .run();
}

/** Rooms that are gone leave the account's list. */
export async function forgetRooms(db: D1Database, userId: string, codes: string[]): Promise<void> {
  if (codes.length === 0) return;
  await db
    .prepare(`DELETE FROM harfiyen_rooms WHERE user_id = ? AND code IN (${placeholders(codes.length)})`)
    .bind(userId, ...codes)
    .run();
}

interface ResultRecord {
  code: string;
  game_no: number;
  opponent: string | null;
  /** The opponent's account's picture now; null without one (or without the account). */
  opponent_avatar: string | null;
  you: number;
  them: number;
  outcome: PastOutcome;
  ended_at: number;
  players: number;
  place: number | null;
}

interface SeatRecord {
  /** 1 for the account's own seat. */
  mine: number;
  code: string;
  game_no: number;
  seat: number;
  name: string | null;
  avatar: string | null;
  score: number;
  place: number;
}

/** An account's record: totals over every game, and the latest ones, with whole tables for games of three or four. */
export async function historyOf(db: D1Database, userId: string, limit: number): Promise<History> {
  const [totals, latest, tables] = await db.batch([
    db
      .prepare(
        `SELECT COUNT(*) AS played,
                SUM(outcome = 'won') AS won, SUM(outcome = 'lost') AS lost, SUM(outcome = 'draw') AS drawn
         FROM harfiyen_results WHERE user_id = ? AND outcome != 'abandoned'`,
      )
      .bind(userId),
    db
      .prepare(
        `SELECT r.code, r.game_no, r.opponent, u.avatar AS opponent_avatar, r.you, r.them, r.outcome, r.ended_at, r.players, r.place
         FROM harfiyen_results r LEFT JOIN users u ON u.id = r.opponent_id
         WHERE r.user_id = ? ORDER BY r.ended_at DESC LIMIT ?`,
      )
      .bind(userId, limit),
    db
      .prepare(
        `SELECT s.user_id = ? AS mine, s.code, s.game_no, s.seat, s.name, u.avatar, s.score, s.place FROM harfiyen_result_seats s
         JOIN (SELECT code, game_no FROM harfiyen_results WHERE user_id = ? AND players > 2 ORDER BY ended_at DESC LIMIT ?) r
           ON s.code = r.code AND s.game_no = r.game_no
         LEFT JOIN users u ON u.id = s.user_id
         ORDER BY s.seat`,
      )
      .bind(userId, userId, limit),
  ]);
  const sums = (totals!.results[0] ?? {}) as { played?: number; won?: number | null; lost?: number | null; drawn?: number | null };
  const byGame = new Map<string, PastSeat[]>();
  const mine = new Map<string, number>();
  for (const row of tables!.results as SeatRecord[]) {
    const key = `${row.code}:${row.game_no}`;
    const seats = byGame.get(key) ?? [];
    seats[row.seat] = { name: row.name, ...(isAvatar(row.avatar) ? { avatar: row.avatar } : {}), score: row.score, place: row.place };
    byGame.set(key, seats);
    if (row.mine) mine.set(key, row.seat);
  }
  const games = (latest!.results as ResultRecord[]).map(
    (row): PastGame => ({
      code: row.code,
      gameNo: row.game_no,
      opponent: row.opponent,
      ...(isAvatar(row.opponent_avatar) ? { opponentAvatar: row.opponent_avatar } : {}),
      you: row.you,
      them: row.them,
      outcome: row.outcome,
      endedAt: row.ended_at,
      ...(row.players > 2
        ? {
            players: row.players,
            ...(row.place !== null ? { place: row.place } : {}),
            // A seat whose row is missing (a write lost) shows as nobody's.
            table: Array.from({ length: row.players }, (_, seat) => byGame.get(`${row.code}:${row.game_no}`)?.[seat] ?? { name: null, score: 0, place: row.players }),
            ...(mine.has(`${row.code}:${row.game_no}`) ? { seat: mine.get(`${row.code}:${row.game_no}`)! } : {}),
          }
        : {}),
    }),
  );
  return { played: sums.played ?? 0, won: sums.won ?? 0, lost: sums.lost ?? 0, drawn: sums.drawn ?? 0, games };
}
