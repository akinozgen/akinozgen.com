import { placesOf } from "../game.ts";
import { loadGame } from "../save.ts";
import type { PastOutcome } from "./protocol.ts";
import { nameAt, type Room } from "./room.ts";

/**
 * The rows a finished game — or a player leaving a game of three or four —
 * leaves in the accounts' database, as plain data, and the statements that
 * write them: the Worker's records.ts only runs those. Two-player games write
 * what they always did; bigger ones also keep each place, and every seat in
 * `harfiyen_result_seats`.
 *
 * A player who leaves a game of three or four gets their rows at once, so the
 * game is in their history straight away; when the game ends, those rows take
 * the final scores (theirs can't change, the others' can). Their outcome and
 * place stay as they were written: both were settled when they left.
 */

/** One account's result (`harfiyen_results`). `players` and `place` only for three or four. */
export interface ResultRow {
  userId: string;
  code: string;
  gameNo: number;
  opponent: string | null;
  opponentId: string | null;
  you: number;
  them: number;
  outcome: PastOutcome;
  endedAt: number;
  players?: number;
  place?: number;
}

/** One seat of a game of three or four (`harfiyen_result_seats`). */
export interface SeatRow {
  code: string;
  gameNo: number;
  seat: number;
  userId: string;
  name: string | null;
  score: number;
  place: number;
}

/** Won only alone in first place; a shared first is a draw; anything else lost. */
function outcomeOf(places: readonly number[], seat: number): PastOutcome {
  if (places[seat] !== 1) return "lost";
  return places.filter((place) => place === 1).length === 1 ? "won" : "draw";
}

/**
 * The rows for `seats` of the room's game (all seated ones by default): at
 * its end, or — in a game of three or four — for a player the moment they
 * left, whose score and place can no longer change.
 */
export function resultRows(room: Room, now: number, seats?: readonly number[]): { results: ResultRow[]; seats: SeatRow[] } {
  const game = room.game ? loadGame(room.game) : null;
  if (!game) return { results: [], seats: [] };
  const which = seats ?? room.seats.map((_, seat) => seat);
  const base = { code: room.code, gameNo: room.gameNo, endedAt: now };
  if (game.scores.length === 2) {
    const winner = game.over?.winner ?? null;
    const results = which.flatMap((seat): ResultRow[] => {
      const pub = room.seats[seat];
      if (!pub) return [];
      const other = 1 - seat;
      const outcome: PastOutcome = room.abandoned ? "abandoned" : winner === null ? "draw" : winner === seat ? "won" : "lost";
      return [
        {
          ...base,
          userId: pub,
          opponent: nameAt(room, other),
          opponentId: room.seats[other] ?? null,
          you: game.scores[seat] ?? 0,
          them: game.scores[other] ?? 0,
          outcome,
        },
      ];
    });
    return { results, seats: [] };
  }
  const places = placesOf(game);
  const players = game.scores.length;
  const results: ResultRow[] = [];
  const rows: SeatRow[] = [];
  for (const seat of which) {
    const pub = room.seats[seat];
    if (!pub) continue;
    const them = Math.max(...game.scores.filter((_, other) => other !== seat));
    results.push({
      ...base,
      userId: pub,
      opponent: null,
      opponentId: null,
      you: game.scores[seat] ?? 0,
      them,
      outcome: room.abandoned ? "abandoned" : outcomeOf(places, seat),
      players,
      place: places[seat]!,
    });
    rows.push({ code: room.code, gameNo: room.gameNo, seat, userId: pub, name: nameAt(room, seat), score: game.scores[seat] ?? 0, place: places[seat]! });
  }
  return { results, seats: rows };
}

/** Seats that left a game of three or four with this change. */
export function leftWith(before: Room, after: Room): number[] {
  if (before.gameNo !== after.gameNo || !before.game || !after.game) return [];
  const was = loadGame(before.game)?.out;
  const now = loadGame(after.game)?.out;
  if (!now) return [];
  return now.flatMap((out, seat) => (out && !was?.[seat] ? [seat] : []));
}

/** One SQL statement and its values, for D1. */
export interface Statement {
  sql: string;
  params: (string | number | null)[];
}

/**
 * The statements that write `resultRows(room, now, seats)`. Without `seats`
 * the game is over: rows already written for players who left are brought up
 * to the final scores. With them, a row already there is left alone. Rows go
 * only to ids that are accounts; a seat whose account is gone keeps its
 * cleared name and id.
 */
export function resultStatements(room: Room, now: number, seats?: readonly number[]): Statement[] {
  const rows = resultRows(room, now, seats);
  const end = seats === undefined;
  return [
    ...rows.results.map((row): Statement =>
      row.players === undefined
        ? {
            sql: `INSERT OR IGNORE INTO harfiyen_results (user_id, code, game_no, opponent, opponent_id, you, them, outcome, ended_at)
               SELECT id, ?, ?, ?, ?, ?, ?, ?, ? FROM users WHERE id = ?`,
            params: [row.code, row.gameNo, row.opponent, row.opponentId, row.you, row.them, row.outcome, row.endedAt, row.userId],
          }
        : {
            sql: `INSERT ${end ? "" : "OR IGNORE "}INTO harfiyen_results (user_id, code, game_no, opponent, opponent_id, you, them, outcome, ended_at, players, place)
               SELECT id, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ? FROM users WHERE id = ?${
                 end ? "\n               ON CONFLICT (user_id, code, game_no) DO UPDATE SET you = excluded.you, them = excluded.them" : ""
               }`,
            params: [row.code, row.gameNo, row.you, row.them, row.outcome, row.endedAt, row.players, row.place ?? null, row.userId],
          },
    ),
    // Every seat, an account's or not: the id is kept only if it is one.
    ...rows.seats.map(
      (row): Statement => ({
        sql: `INSERT ${end ? "" : "OR IGNORE "}INTO harfiyen_result_seats (code, game_no, seat, user_id, name, score, place)
           VALUES (?, ?, ?, (SELECT id FROM users WHERE id = ?), ?, ?, ?)${
             end ? "\n           ON CONFLICT (code, game_no, seat) DO UPDATE SET score = excluded.score" : ""
           }`,
        params: [row.code, row.gameNo, row.seat, row.userId, row.name, row.score, row.place],
      }),
    ),
  ];
}
