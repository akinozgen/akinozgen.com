import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { apply } from "../src/game.ts";
import { Lexicon } from "../src/lexicon.ts";
import { seeded } from "../src/rng.ts";
import { loadGame, saveGame } from "../src/save.ts";
import { leftWith, resultRows, resultStatements } from "../src/server/results.ts";
import { createMatched, type Deps, type Room } from "../src/server/room.ts";

const A = "a".repeat(64);
const B = "b".repeat(64);
const C = "c".repeat(64);
const D = "d".repeat(64);
const none = Lexicon.parse("");

function deps(label: string): Deps {
  let seeds = 0;
  return { now: () => 1_760_000_000_000, seed: () => `${label}-${seeds++}`, random: seeded(label), lexicon: () => none };
}

/** The room with its game set to `scores`, ended as stuck, every seat in. */
function ended(room: Room, scores: number[]): Room {
  const game = loadGame(room.game!)!;
  const best = scores.filter((score) => score === Math.max(...scores));
  const winner = best.length === 1 ? scores.indexOf(best[0]!) : null;
  return { ...room, phase: "over", game: saveGame({ ...game, scores, over: { reason: "stuck", winner, leftovers: scores.map(() => 0) } }) };
}

/** `pub` resigns, as the room's engine would have it. */
function resign(room: Room, pub: string): Room {
  const outcome = apply(loadGame(room.game!)!, { kind: "resign" }, none, room.seats.indexOf(pub));
  if (!outcome.ok) throw new Error("refused");
  return { ...room, game: saveGame(outcome.game), phase: outcome.game.over ? "over" : "playing" };
}

describe("a two-player game's records", () => {
  it("are what they always were: the other's name, both scores, no places", () => {
    const room = ended(createMatched("Q9TR4K", [A, B], deps("two"), ["Ali", "Veli"]), [0, 0]);
    const a = room.seats.indexOf(A);
    const scores = [0, 0];
    scores[a] = 300;
    scores[1 - a] = 250;
    const rows = resultRows(ended(room, scores), 7);
    expect(rows.seats).toEqual([]);
    expect(rows.results.find((r) => r.userId === A)).toEqual({
      userId: A,
      code: "Q9TR4K",
      gameNo: 1,
      opponent: expect.stringMatching(/^Veli #\d{4}$/),
      opponentId: B,
      you: 300,
      them: 250,
      outcome: "won",
      endedAt: 7,
    });
    expect(rows.results.find((r) => r.userId === B)).toMatchObject({ outcome: "lost", you: 250, them: 300 });
    expect(resultRows({ ...ended(room, [10, 10]), abandoned: true }, 7).results.map((r) => r.outcome)).toEqual(["abandoned", "abandoned"]);
    expect(resultRows(ended(room, [10, 10]), 7).results.map((r) => r.outcome)).toEqual(["draw", "draw"]);
  });
});

describe("a bigger game's records", () => {
  it("keep each place and the whole table; only a lone first place wins", () => {
    const room = createMatched("Q9TR4K", [A, B, C, D], deps("four"), ["Ali", "Bora", "Can", "Deniz"]);
    const scores = room.seats.map((pub) => ({ [A]: 200, [B]: 200, [C]: 150, [D]: 90 })[pub!]!);
    const rows = resultRows(ended(room, scores), 9);
    const of = (pub: string) => rows.results.find((r) => r.userId === pub)!;
    expect(of(A)).toMatchObject({ opponent: null, opponentId: null, you: 200, them: 200, outcome: "draw", players: 4, place: 1 });
    expect(of(C)).toMatchObject({ you: 150, them: 200, outcome: "lost", place: 3 });
    expect(of(D)).toMatchObject({ outcome: "lost", place: 4 });
    expect(rows.seats).toHaveLength(4);
    expect(rows.seats.find((r) => r.userId === B)).toMatchObject({ code: "Q9TR4K", gameNo: 1, seat: room.seats.indexOf(B), name: expect.stringMatching(/^Bora #/), score: 200, place: 1 });
    const lone = room.seats.map((pub) => (pub === C ? 400 : 100));
    expect(resultRows(ended(room, lone), 9).results.map((r) => r.outcome)).toEqual(room.seats.map((pub) => (pub === C ? "won" : "lost")));
  });

  it("are written for a player the moment they leave, with the place they keep", () => {
    const room = createMatched("Q9TR4K", [A, B, C], deps("leave"));
    const left = resign(room, B);
    expect(leftWith(room, left)).toEqual([left.seats.indexOf(B)]);
    expect(leftWith(left, left)).toEqual([]);
    const rows = resultRows(left, 3, leftWith(room, left));
    expect(rows.results).toEqual([expect.objectContaining({ userId: B, place: 3, outcome: "lost", players: 3 })]);
    expect(rows.seats).toEqual([expect.objectContaining({ userId: B, place: 3 })]);
    // The next to go comes second; the one who stays wins whatever the scores.
    const over = resign(left, C);
    expect(over.phase).toBe("over");
    const end = resultRows(over, 4);
    expect(end.results.map((r) => [r.userId, r.place, r.outcome])).toEqual(
      over.seats.map((pub) => [pub, pub === A ? 1 : pub === C ? 2 : 3, pub === A ? "won" : "lost"]),
    );
  });
});

/** The accounts' database as the migrations make it, in memory, with the accounts given. */
function database(...users: string[]): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const dir = new URL("../../../../migrations/", import.meta.url);
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) db.exec(readFileSync(new URL(file, dir), "utf8"));
  for (const id of users) db.prepare("INSERT INTO users (id, firebase_uid, provider, created_at, seen_at) VALUES (?, ?, 'test', 0, 0)").run(id, `fb-${id}`);
  return db;
}

const run = (db: DatabaseSync, room: Room, now: number, seats?: number[]): void => {
  for (const { sql, params } of resultStatements(room, now, seats)) db.prepare(sql).run(...params);
};

/** The room's game with these scores, by account, still going. */
function scored(room: Room, by: Record<string, number>): Room {
  const game = loadGame(room.game!)!;
  return { ...room, game: saveGame({ ...game, scores: room.seats.map((pub) => by[pub!]!) }) };
}

describe("a bigger game's records in the database", () => {
  it("bring the rows of a player who left up to the final scores when the game ends", () => {
    const db = database(A, B, C);
    let room = createMatched("Q9TR4K", [A, B, C], deps("db"), ["Ali", "Bora", "Can"]);
    // C leaves early, ahead of the others for now.
    room = scored(room, { [A]: 11, [B]: 9, [C]: 14 });
    const before = room;
    room = resign(room, C);
    const left = leftWith(before, room);
    run(db, room, 100, left);
    const early = db.prepare("SELECT you, them, place, outcome, ended_at FROM harfiyen_results WHERE user_id = ?").get(C);
    expect(early).toEqual({ you: 14, them: 11, place: 3, outcome: "lost", ended_at: 100 });
    // Written again for the same leave: nothing changes.
    run(db, scored(room, { [A]: 50, [B]: 9, [C]: 14 }), 150, left);
    expect(db.prepare("SELECT them FROM harfiyen_results WHERE user_id = ?").get(C)).toEqual({ them: 11 });

    // The others play on; the game ends 271–256–14.
    room = scored(room, { [A]: 271, [B]: 256, [C]: 14 });
    room = resign(room, B);
    expect(room.phase).toBe("over");
    run(db, room, 200);
    expect(db.prepare("SELECT you, them, place, outcome, ended_at FROM harfiyen_results WHERE user_id = ?").get(C)).toEqual({
      you: 14,
      them: 271,
      place: 3,
      outcome: "lost",
      ended_at: 100,
    });
    expect(db.prepare("SELECT you, them, place, outcome FROM harfiyen_results WHERE user_id = ?").get(A)).toEqual({ you: 271, them: 256, place: 1, outcome: "won" });
    const seats = db.prepare("SELECT seat, score, place FROM harfiyen_result_seats ORDER BY seat").all();
    expect(seats).toEqual(room.seats.map((pub, seat) => ({ seat, score: { [A]: 271, [B]: 256, [C]: 14 }[pub!], place: { [A]: 1, [B]: 2, [C]: 3 }[pub!] })));
  });

  it("leave a seat whose account was deleted meanwhile without its name and id", () => {
    const db = database(A, B, C);
    let room = createMatched("Q9TR4K", [A, B, C], deps("gone"), ["Ali", "Bora", "Can"]);
    const before = room;
    room = resign(room, C);
    run(db, room, 100, leftWith(before, room));
    // C deletes the account, as account/store.ts does it.
    db.prepare("UPDATE harfiyen_result_seats SET name = NULL, user_id = NULL WHERE user_id = ?").run(C);
    db.prepare("DELETE FROM users WHERE id = ?").run(C);
    room = scored(room, { [A]: 30, [B]: 20, [C]: 0 });
    room = resign(room, B);
    run(db, room, 200);
    expect(db.prepare("SELECT COUNT(*) AS n FROM harfiyen_results WHERE user_id = ?").get(C)).toEqual({ n: 0 });
    const seat = room.seats.indexOf(C);
    expect(db.prepare("SELECT user_id, name, score, place FROM harfiyen_result_seats WHERE seat = ?").get(seat)).toEqual({ user_id: null, name: null, score: 0, place: 3 });
    expect(db.prepare("SELECT COUNT(*) AS n FROM harfiyen_result_seats").get()).toEqual({ n: 3 });
  });

  it("write a two-player game as before, once", () => {
    const db = database(A, B);
    const room = ended(createMatched("Q9TR4K", [A, B], deps("two-db")), [0, 0]);
    run(db, room, 5);
    run(db, room, 6);
    expect(db.prepare("SELECT players, place, ended_at FROM harfiyen_results ORDER BY user_id").all()).toEqual([
      { players: 2, place: null, ended_at: 5 },
      { players: 2, place: null, ended_at: 5 },
    ]);
    expect(db.prepare("SELECT COUNT(*) AS n FROM harfiyen_result_seats").get()).toEqual({ n: 0 });
  });
});
