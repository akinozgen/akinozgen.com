import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chooseMove } from "../src/bot.ts";
import { loadGame } from "../src/save.ts";
import { Lexicon } from "../src/lexicon.ts";
import { seeded } from "../src/rng.ts";
import { toWire } from "../src/server/protocol.ts";
import {
  createInvite,
  createMatched,
  type Deps,
  handle,
  IDLE_TTL,
  INVITE_TTL,
  noticesFor,
  onAlarm,
  OVER_TTL,
  rename,
  repicture,
  type Room,
  skipVotes,
  stateFor,
  summaryOf,
  targetsFor,
} from "../src/server/room.ts";
import { leftWith, resultRows, resultStatements } from "../src/server/results.ts";
import { SKIP_AFTER } from "../src/server/protocol.ts";
import { tableFromJson } from "../src/view.ts";

const words = Lexicon.parse(readFileSync(new URL("../data/kelimeler.txt", import.meta.url), "utf8"));
const everyday = Lexicon.parse(readFileSync(new URL("../data/yaygin.txt", import.meta.url), "utf8"));

function deps(label = "deps"): Deps & { tick: (ms: number) => void } {
  let now = 1_760_000_000_000;
  let seeds = 0;
  const random = seeded(label);
  return {
    now: () => now,
    seed: () => `${label}-seed-${seeds++}`,
    random,
    lexicon: () => words,
    tick: (ms) => (now += ms),
  };
}

const A = "a".repeat(64);
const B = "b".repeat(64);
const C = "c".repeat(64);
const D = "d".repeat(64);
const both = [true, true];
const all = [true, true, true, true];

const tableOf = (room: Room, pub: string) => {
  const message = stateFor(room, pub, both);
  return message.t === "room" ? tableFromJson(message.table) : null;
};

/** Plays the seat whose turn it is with the computer's choice, through the room. */
function botTurn(room: Room, d: Deps): Room {
  const game = loadGame(room.game!)!;
  const pub = room.seats[game.turn]!;
  const action = chooseMove(game, everyday, "zor");
  const n = game.log.length;
  const request =
    action.kind === "play"
      ? ({ t: "play", n, p: action.placements.map(toWire) } as const)
      : action.kind === "swap"
        ? ({ t: "swap", n, tiles: action.tiles } as const)
        : ({ t: "pass", n } as const);
  const outcome = handle(room, pub, request, d);
  expect(outcome.reply, JSON.stringify(outcome.reply)).toBeUndefined();
  expect(outcome.changed).toBe(true);
  return outcome.room!;
}

describe("an invitation", () => {
  it("seats the host, waits, and starts a game when someone opens the link", () => {
    const d = deps();
    const room = createInvite("K7Q2XM", A, d);
    expect(room.phase).toBe("waiting");
    expect(room.seats.filter(Boolean)).toEqual([A]);
    expect(stateFor(room, A, both)).toMatchObject({ t: "room", room: { you: room.host, phase: "waiting" }, table: null });
    // A visitor sees who is asking, and no seat of their own.
    expect(stateFor(room, B, both)).toMatchObject({ room: { you: null, host: room.host, seats: expect.any(Array) } });

    const joined = handle(room, B, { t: "join" }, d);
    expect(joined).toMatchObject({ changed: true, broadcast: true });
    const playing = joined.room!;
    expect(playing.phase).toBe("playing");
    expect(playing.seats).toContain(A);
    expect(playing.seats).toContain(B);
    expect(playing.gameNo).toBe(1);
    expect(tableOf(playing, A)?.rack).toHaveLength(7);
    expect(tableOf(playing, B)?.rack).toHaveLength(7);

    // The host joining again changes nothing; a third person finds it full.
    expect(handle(playing, A, { t: "join" }, d).changed).toBe(false);
    expect(handle(playing, C, { t: "join" }, d).reply).toEqual({ t: "error", code: "dolu" });
  });

  it("can be withdrawn by the host only", () => {
    const d = deps();
    const room = createInvite("K7Q2XM", A, d);
    expect(handle(room, B, { t: "cancel" }, d).changed).toBe(false);
    expect(handle(room, A, { t: "cancel" }, d)).toMatchObject({ room: null, changed: true });
  });
});

describe("a game in a room", () => {
  it("never lets a browser see the seed, the bag or the other rack until the end", () => {
    const d = deps("leak");
    let room = createMatched("Q9TR4K", [A, B], d);
    expect(room.phase).toBe("playing");
    let turns = 0;
    while (room.phase === "playing") {
      const game = loadGame(room.game!)!;
      for (const [pub, other] of [
        [A, B],
        [B, A],
      ] as const) {
        const json = JSON.stringify(stateFor(room, pub, both));
        expect(json).not.toContain(game.seed);
        expect(json).not.toContain('"bag"');
        const otherSeat = room.seats.indexOf(other);
        expect(json).not.toContain(`"rack":${JSON.stringify(game.racks[otherSeat])}`);
        expect(json).not.toContain("finalRacks");
      }
      room = botTurn(room, d);
      if (++turns > 200) throw new Error("game never ended");
    }
    expect(turns).toBeGreaterThan(15);
    const end = JSON.parse(JSON.stringify(stateFor(room, A, both)));
    expect(end.table.over).not.toBeNull();
    expect(end.table.finalRacks).toHaveLength(2);
    expect(JSON.stringify(end)).not.toContain(loadGame(room.game!)!.seed);
  }, 20_000);

  it("drops an action meant for an older table, and turns down what the rules don't allow", () => {
    const d = deps();
    const room = createMatched("Q9TR4K", [A, B], d);
    const game = loadGame(room.game!)!;
    const mover = room.seats[game.turn]!;
    const waiter = room.seats[1 - game.turn]!;
    expect(handle(room, mover, { t: "pass", n: 3 }, d)).toMatchObject({ changed: false, resend: true });
    expect(handle(room, waiter, { t: "pass", n: 0 }, d).reply).toMatchObject({ t: "refused", refusal: { kind: "turn" } });
    // Tiles the player doesn't have, or a word that isn't one.
    expect(handle(room, mover, { t: "play", n: 0, p: [[112, 12, 0], [113, 12, 0]] }, d).reply).toMatchObject({
      t: "refused",
    });
    expect(handle(room, C, { t: "pass", n: 0 }, d).reply).toEqual({ t: "error", code: "kimlik" });
    const passed = handle(room, mover, { t: "pass", n: 0 }, d);
    expect(passed).toMatchObject({ changed: true, broadcast: true });
    expect(loadGame(passed.room!.game!)!.log).toHaveLength(1);
  });

  it("lets either side resign at any time", () => {
    const d = deps();
    const room = createMatched("Q9TR4K", [A, B], d);
    const game = loadGame(room.game!)!;
    const waiter = room.seats[1 - game.turn]!;
    const outcome = handle(room, waiter, { t: "resign" }, d);
    expect(outcome.room!.phase).toBe("over");
    expect(loadGame(outcome.room!.game!)!.over).toMatchObject({ reason: "resign", winner: game.turn });
  });

  it("starts a rematch once both ask, the other side going first", () => {
    const d = deps();
    let room = createMatched("Q9TR4K", [A, B], d);
    const first = loadGame(room.game!)!.first;
    room = handle(room, A, { t: "resign" }, d).room!;
    const asked = handle(room, B, { t: "rematch" }, d);
    expect(asked.room!.rematch).toEqual(room.seats.map((s) => s === B));
    expect(asked.room!.phase).toBe("over");
    expect(handle(asked.room!, B, { t: "rematch" }, d).changed).toBe(false);
    const again = handle(asked.room!, A, { t: "rematch" }, d).room!;
    expect(again.phase).toBe("playing");
    expect(again.gameNo).toBe(2);
    expect(loadGame(again.game!)!.first).toBe(1 - first!);
    expect(loadGame(again.game!)!.seed).not.toBe(loadGame(room.game!)!.seed);
  });

  it("sums itself up for the list of games", () => {
    const d = deps();
    const room = createMatched("Q9TR4K", [A, B], d);
    const summary = summaryOf(room, "Q9TR4K", A);
    expect(summary).toMatchObject({ code: "Q9TR4K", phase: "playing", you: room.seats.indexOf(A), scores: [0, 0], winner: null });
    expect(summaryOf(room, "Q9TR4K", C)).toMatchObject({ you: null });
    expect(summaryOf(null, "ZZZZZZ", A)).toEqual({ code: "ZZZZZZ", gone: true });
  });
});

describe("the room's alarm", () => {
  it("clears unanswered invitations, closes idle games, clears finished rooms", () => {
    const d = deps();
    const invite = createInvite("K7Q2XM", A, d);
    expect(onAlarm(invite, invite.createdAt + INVITE_TTL - 1)).toMatchObject({ room: invite, changed: false, next: invite.createdAt + INVITE_TTL });
    expect(onAlarm(invite, invite.createdAt + INVITE_TTL)).toMatchObject({ room: null, changed: true });

    const game = createMatched("Q9TR4K", [A, B], d);
    expect(onAlarm(game, game.updatedAt + IDLE_TTL - 1).changed).toBe(false);
    const closed = onAlarm(game, game.updatedAt + IDLE_TTL);
    expect(closed.room).toMatchObject({ phase: "over", abandoned: true });
    expect(onAlarm(closed.room!, closed.room!.updatedAt + OVER_TTL)).toMatchObject({ room: null });
  });
});

describe("notices", () => {
  const sub = { endpoint: "https://push.example.com/a", keys: { p256dh: "x".repeat(87), auth: "y".repeat(22) } };

  it("keeps each seat's subscription, writing only when it changes", () => {
    const d = deps();
    const room = createMatched("Q9TR4K", [A, B], d);
    const seat = room.seats.indexOf(A);
    const saved = handle(room, A, { t: "push", sub }, d);
    expect(saved).toMatchObject({ changed: true, broadcast: false });
    expect(saved.room!.push![seat]).toEqual(sub);
    expect(handle(saved.room!, A, { t: "push", sub }, d).changed).toBe(false);
    expect(handle(saved.room!, A, { t: "push", sub: null }, d).room!.push![seat]).toBeNull();
    expect(handle(saved.room!, C, { t: "push", sub }, d).changed).toBe(false);
  });

  it("keeps each seat's phone token next to its subscription, writing only when it changes", () => {
    const d = deps();
    const room = createMatched("Q9TR4K", [A, B], d);
    const seat = room.seats.indexOf(A);
    const withSub = handle(room, A, { t: "push", sub }, d).room!;
    const saved = handle(withSub, A, { t: "fcm", token: "tok-a" }, d);
    expect(saved).toMatchObject({ changed: true, broadcast: false });
    expect(saved.room!.fcm![seat]).toBe("tok-a");
    expect(saved.room!.fcm![1 - seat]).toBeNull();
    // Neither overwrites the other.
    expect(saved.room!.push![seat]).toEqual(sub);
    expect(handle(saved.room!, A, { t: "fcm", token: "tok-a" }, d).changed).toBe(false);
    const cleared = handle(saved.room!, A, { t: "fcm", token: null }, d).room!;
    expect(cleared.fcm![seat]).toBeNull();
    expect(cleared.push![seat]).toEqual(sub);
    const unsub = handle(saved.room!, A, { t: "push", sub: null }, d).room!;
    expect(unsub.fcm![seat]).toBe("tok-a");
    // Someone with no seat has nothing to register.
    expect(handle(saved.room!, C, { t: "fcm", token: "tok-c" }, d).changed).toBe(false);
  });

  it("follows the seat when the table is drawn, and says nothing about it to others", () => {
    const d = deps("fcm-reseat");
    let room = handle(createInvite("K7Q2XM", A, d, undefined, 4), B, { t: "join" }, d, "Bora").room!;
    room = handle(room, A, { t: "fcm", token: "tok-a" }, d).room!;
    room = handle(room, B, { t: "fcm", token: "tok-b" }, d).room!;
    const started = handle(room, A, { t: "start" }, d);
    const begun = started.room!;
    expect(begun.seats).toHaveLength(2);
    expect(begun.fcm![begun.seats.indexOf(A)]).toBe("tok-a");
    expect(begun.fcm![begun.seats.indexOf(B)]).toBe("tok-b");
    // Nothing of a token leaves the room.
    expect(JSON.stringify(stateFor(begun, A, [true, true]))).not.toContain("tok-");
  });

  it("go to a browser and a phone each, and to neither without its key", () => {
    const d = deps();
    let room = createMatched("Q9TR4K", [A, B], d);
    const seat = room.seats.indexOf(A);
    const other = 1 - seat;
    room = handle(room, A, { t: "push", sub }, d).room!;
    room = handle(room, A, { t: "fcm", token: "tok-a" }, d).room!;
    expect(targetsFor(room, seat, { vapid: true, fcm: true })).toEqual({ push: sub, fcm: "tok-a" });
    expect(targetsFor(room, seat, { vapid: true, fcm: false })).toEqual({ push: sub, fcm: null });
    expect(targetsFor(room, seat, { vapid: false, fcm: true })).toEqual({ push: null, fcm: "tok-a" });
    expect(targetsFor(room, seat, { vapid: false, fcm: false })).toEqual({ push: null, fcm: null });
    // A seat that registered nothing, and a room from before phone tokens.
    expect(targetsFor(room, other, { vapid: true, fcm: true })).toEqual({ push: null, fcm: null });
    const old = { ...createMatched("Q9TR4K", [A, B], d) };
    expect(old.fcm).toBeUndefined();
    expect(targetsFor(old, 0, { vapid: true, fcm: true })).toEqual({ push: null, fcm: null });
  });

  it("tell the host their invitation was taken", () => {
    const d = deps();
    const invite = createInvite("K7Q2XM", A, d);
    const started = handle(invite, B, { t: "join" }, d).room!;
    const notices = noticesFor(invite, started);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({ seat: invite.host, notice: { title: "Davetin kabul edildi", url: "#/oda/K7Q2XM", tag: "K7Q2XM" } });
    expect(notices[0].notice.body).toMatch(/katıldı\. İlk hamle (senin|onda)\./);
  });

  it("tell the other player it's their turn, with what was played", () => {
    const d = deps("turns");
    let room = createMatched("Q9TR4K", [A, B], d);
    for (let i = 0; i < 4; i++) {
      const before = room;
      room = botTurn(room, d);
      const game = loadGame(room.game!)!;
      const turn = game.log[game.log.length - 1];
      const notices = noticesFor(before, room);
      expect(notices).toEqual([{ seat: 1 - turn.player, notice: expect.objectContaining({ title: "Sıra sende" }) }]);
      if (turn.kind === "play") expect(notices[0].notice.body).toContain(`yazdı, +${turn.score}.`);
    }
  });

  it("tell the loser how it ended, and each side about a rematch", () => {
    const d = deps();
    const room = createMatched("Q9TR4K", [A, B], d);
    const over = handle(room, A, { t: "resign" }, d).room!;
    const seatB = room.seats.indexOf(B);
    expect(noticesFor(room, over)).toEqual([
      { seat: seatB, notice: expect.objectContaining({ title: "Oyun bitti", body: expect.stringContaining("pes etti. Kazandın.") }) },
    ]);
    const asked = handle(over, A, { t: "rematch" }, d).room!;
    expect(noticesFor(over, asked)).toEqual([{ seat: seatB, notice: expect.objectContaining({ title: "Rövanş" }) }]);
    const again = handle(asked, B, { t: "rematch" }, d).room!;
    expect(noticesFor(asked, again).map((n) => n.notice.title)).toEqual(["Rövanş başladı", "Rövanş başladı"]);
  });
});

describe("names in a room", () => {
  it("are the ones the players chose, cleaned, with each device's number", () => {
    const d = deps();
    const invite = createInvite("K7Q2XM", A, d, "  Akın  ");
    const room = handle(invite, B, { t: "join" }, d, "Orospu").room!;
    const info = stateFor(room, A, both);
    if (info.t !== "room") throw new Error("no room");
    const a = room.seats.indexOf(A);
    const b = room.seats.indexOf(B);
    expect(info.room.seats[a]!.name).toMatch(/^Akın #\d{4}$/);
    // An unfit name falls back to the device's own.
    expect(info.room.seats[b]!.name).not.toContain("Orospu");
    expect(info.room.seats[b]!.name).toMatch(/^\S+.* #\d{4}$/);
    expect(summaryOf(room, "K7Q2XM", B).gone).toBeFalsy();
  });

  it("follow a rename from the next hello, writing only on a change", () => {
    const d = deps();
    const room = createMatched("Q9TR4K", [A, B], d, ["Ali", "Veli"]);
    const renamed = rename(room, A, "Ali Can")!;
    expect(renamed.names![room.seats.indexOf(A)]).toBe("Ali Can");
    expect(rename(renamed, A, "Ali Can")).toBeNull();
    expect(rename(renamed, A, undefined)).toBeNull();
    expect(rename(renamed, C, "Kimse")).toBeNull();
  });
});

describe("pictures in a room", () => {
  const seatInfo = (room: Room, pub: string) => {
    const info = stateFor(room, pub, both);
    if (info.t !== "room") throw new Error("no room");
    return info.room.seats;
  };

  it("show the one each seated account picked, and nothing for the rest", () => {
    const d = deps();
    const room = createMatched("Q9TR4K", [A, B], d, ["Ali", "Veli"]);
    const pictured = repicture(room, A, "tilki")!;
    const a = room.seats.indexOf(A);
    const b = room.seats.indexOf(B);
    expect(seatInfo(pictured, B)[a]!.avatar).toBe("tilki");
    expect(seatInfo(pictured, B)[b]).not.toHaveProperty("avatar");
    const summary = summaryOf(pictured, "Q9TR4K", B);
    if (summary.gone) throw new Error("gone");
    expect(summary.avatars?.[a]).toBe("tilki");
    expect(summary.avatars?.[b]).toBeNull();
    // A room nobody has a picture in says nothing of them.
    const plain = summaryOf(room, "Q9TR4K", B);
    expect(plain.gone ? null : plain.avatars).toBeUndefined();
  });

  it("change only when the account's does, and only for seated players", () => {
    const d = deps();
    const room = repicture(createMatched("Q9TR4K", [A, B], d, ["Ali", "Veli"]), A, "kedi")!;
    expect(repicture(room, A, "kedi")).toBeNull();
    // A socket from before pictures, or a visitor, changes nothing.
    expect(repicture(room, A, undefined)).toBeNull();
    expect(repicture(room, C, "baykus")).toBeNull();
    // Back to the letter, and a picture not in the set is the letter too.
    expect(repicture(room, A, "")!.avatars).toEqual({});
    expect(repicture(room, A, "ejderha")!.avatars).toEqual({});
  });

  it("go with a seat given up, and come with one taken", () => {
    const d = deps();
    let room = createInvite("K7Q2XM", A, d, "Ali", 3);
    room = handle(room, B, { t: "join" }, d, "Veli").room!;
    room = repicture(room, B, "marti")!;
    room = handle(room, B, { t: "leave" }, d).room!;
    expect(room.seats).not.toContain(B);
    // The seat is free and shows no picture; B's goes with the next change.
    room = handle(room, C, { t: "join" }, d, "Can").room!;
    room = repicture(room, C, "kirpi")!;
    expect(room.avatars).toEqual({ [C]: "kirpi" });
    expect(seatInfo(room, A)[room.seats.indexOf(C)]!.avatar).toBe("kirpi");
  });
});

describe("nudges", () => {
  it("go to the player whose turn it is, five a game, thirty seconds apart", () => {
    const d = deps("nudge");
    let room = createMatched("Q9TR4K", [A, B], d);
    const game = loadGame(room.game!)!;
    const mover = room.seats[game.turn]!;
    const waiter = room.seats[1 - game.turn]!;
    // The one who has the move has nobody to nudge.
    expect(handle(room, mover, { t: "nudge" }, d).changed).toBe(false);
    const first = handle(room, waiter, { t: "nudge" }, d);
    expect(first).toMatchObject({ changed: true, broadcast: true, nudge: game.turn });
    room = first.room!;
    const info = stateFor(room, waiter, both);
    expect(info.t === "room" && info.room.nudges[1 - game.turn]).toBe(4);
    // Too soon.
    expect(handle(room, waiter, { t: "nudge" }, d).reply).toMatchObject({ t: "nudgeRefused", left: 4, wait: 30_000 });
    for (let i = 0; i < 4; i++) {
      d.tick(30_000);
      room = handle(room, waiter, { t: "nudge" }, d).room!;
    }
    d.tick(30_000);
    expect(handle(room, waiter, { t: "nudge" }, d).reply).toMatchObject({ t: "nudgeRefused", left: 0 });
    // A new game brings them back.
    room = handle(room, A, { t: "resign" }, d).room!;
    room = handle(handle(room, A, { t: "rematch" }, d).room!, B, { t: "rematch" }, d).room!;
    const again = stateFor(room, A, both);
    expect(again.t === "room" && again.room.nudges).toEqual([5, 5]);
  });
});

const gameIn = (room: Room) => loadGame(room.game!)!;
const infoOf = (room: Room, pub: string | null) => {
  const message = stateFor(room, pub, all);
  if (message.t !== "room") throw new Error("no room");
  return message.room;
};
/** The seats that don't have the turn, and are still in. */
const waiting = (room: Room): string[] => {
  const game = gameIn(room);
  return room.seats.filter((pub, seat): pub is string => pub !== null && seat !== game.turn && !game.out?.[seat]);
};

describe("a room for three or four", () => {
  it("waits until every seat is taken, then starts with all of them", () => {
    const d = deps("three");
    const invite = createInvite("K7Q2XM", A, d, "Ana", 3);
    expect(invite).toMatchObject({ phase: "waiting", max: 3 });
    expect(invite.seats).toHaveLength(3);
    expect(infoOf(invite, B)).toMatchObject({ max: 3, you: null, host: invite.host });

    const one = handle(invite, B, { t: "join" }, d, "Bora");
    expect(one).toMatchObject({ changed: true, broadcast: true });
    expect(one.room!.phase).toBe("waiting");
    expect(one.room!.seats.filter(Boolean)).toHaveLength(2);
    expect(noticesFor(invite, one.room!)).toEqual([
      { seat: invite.host, notice: expect.objectContaining({ title: "Davetine katılan var", body: expect.stringMatching(/^Bora #\d{4} katıldı \(2\/3\)\.$/) }) },
    ]);

    const full = handle(one.room!, C, { t: "join" }, d).room!;
    expect(full.phase).toBe("playing");
    expect([...full.seats].sort()).toEqual([A, B, C]);
    expect(full.names!.filter(Boolean).sort()).toEqual(["Ana", "Bora"]);
    const game = gameIn(full);
    expect(game.racks).toHaveLength(3);
    expect(game.out).toEqual([false, false, false]);
    expect(infoOf(full, A)).toMatchObject({ max: 3, out: [false, false, false], skips: [false, false, false], skipped: [0, 0, 0] });
    for (const pub of [A, B, C]) expect(tableOf(full, pub)?.rack).toHaveLength(7);
    // Everyone hears the game has begun.
    expect(noticesFor(one.room!, full).map((n) => [n.seat, n.notice.title])).toEqual([0, 1, 2].map((seat) => [seat, "Oyun başladı"]));
    expect(handle(full, D, { t: "join" }, d).reply).toEqual({ t: "error", code: "dolu" });
  });

  it("starts early when the host says, with two at least; nobody else can", () => {
    const d = deps("early");
    const invite = createInvite("K7Q2XM", A, d, undefined, 4);
    expect(handle(invite, A, { t: "start" }, d).changed).toBe(false);
    const joined = handle(invite, B, { t: "join" }, d).room!;
    expect(handle(joined, B, { t: "start" }, d).changed).toBe(false);
    expect(handle(joined, C, { t: "start" }, d).changed).toBe(false);
    const started = handle(joined, A, { t: "start" }, d);
    expect(started).toMatchObject({ changed: true, broadcast: true });
    const room = started.room!;
    // The empty seats are gone; the chat follows whoever moved.
    expect(room.phase).toBe("playing");
    expect([...room.seats].sort()).toEqual([A, B]);
    expect(room.max).toBe(4);
    expect(gameIn(room).racks).toHaveLength(2);
    expect(started.reseated!.map((old) => joined.seats[old])).toEqual(room.seats);
    expect(infoOf(room, A)).toMatchObject({ max: 4, seats: [expect.any(Object), expect.any(Object)] });
  });

  it("lets a guest leave while it waits, not the host, and not once it has begun", () => {
    const d = deps("leave");
    const sub = { endpoint: "https://push.example.com/b", keys: { p256dh: "x".repeat(87), auth: "y".repeat(22) } };
    let room = handle(createInvite("K7Q2XM", A, d, undefined, 3), B, { t: "join" }, d, "Bora").room!;
    room = handle(room, B, { t: "push", sub }, d).room!;
    room = handle(room, B, { t: "fcm", token: "tok-b" }, d).room!;
    expect(room.fcm![room.seats.indexOf(B)]).toBe("tok-b");
    const seat = room.seats.indexOf(B);
    const left = handle(room, B, { t: "leave" }, d);
    expect(left).toMatchObject({ changed: true, broadcast: true });
    expect(left.room!.seats[seat]).toBeNull();
    expect(left.room!.names![seat]).toBeNull();
    expect(left.room!.push![seat]).toBeNull();
    expect(left.room!.fcm![seat]).toBeNull();
    expect(handle(left.room!, A, { t: "leave" }, d).changed).toBe(false);
    expect(handle(left.room!, C, { t: "leave" }, d).changed).toBe(false);
    const playing = createMatched("Q9TR4K", [A, B, C], d);
    expect(handle(playing, B, { t: "leave" }, d).changed).toBe(false);
  });

  it("goes on when someone resigns, and ends when one is left", () => {
    const d = deps("resign3");
    const room = createMatched("Q9TR4K", [A, B, C], d);
    const [quitter, other] = waiting(room);
    const turn = gameIn(room).turn;
    const quit = handle(room, quitter!, { t: "resign" }, d).room!;
    expect(quit.phase).toBe("playing");
    const game = gameIn(quit);
    const seat = quit.seats.indexOf(quitter!);
    expect(game.out![seat]).toBe(true);
    expect(game.turn).toBe(turn);
    expect(infoOf(quit, A).out![seat]).toBe(true);
    expect(leftWith(room, quit)).toEqual([seat]);
    // Whoever left is told nothing more; nobody is told it's their turn again.
    expect(noticesFor(room, quit)).toEqual([]);
    expect(handle(quit, quitter!, { t: "pass", n: game.log.length }, d).reply).toMatchObject({ refusal: { kind: "out" } });
    // Their place is settled now: last.
    expect(resultRows(quit, 1, [seat]).results[0]).toMatchObject({ userId: quitter, place: 3, players: 3, outcome: "lost" });

    const over = handle(quit, other!, { t: "resign" }, d).room!;
    expect(over.phase).toBe("over");
    const end = gameIn(over).over!;
    expect(end.winner).toBe(turn);
    expect(summaryOf(over, "Q9TR4K", A)).toMatchObject({ phase: "over", winner: turn, max: 3, places: end.places });
    const told = noticesFor(quit, over);
    expect(told.map((n) => n.seat).sort()).toEqual([0, 1, 2].filter((s) => s !== over.seats.indexOf(other!)));
    expect(told.find((n) => n.seat === turn)!.notice.body).toMatch(/pes etti\. Kazandın/);
    // The end writes the one who left again, against the final scores: an update, not a second row.
    const finalGame = gameIn(over);
    const quitterRow = resultRows(over, 2).results.find((r) => r.userId === quitter)!;
    expect(quitterRow).toMatchObject({ place: 3, them: Math.max(...finalGame.scores.filter((_, s) => s !== seat)) });
    const upsert = resultStatements(over, 2).find((st) => st.params.at(-1) === quitter)!;
    expect(upsert.sql).toMatch(/ON CONFLICT \(user_id, code, game_no\) DO UPDATE SET you = excluded\.you, them = excluded\.them$/);
    expect(resultStatements(quit, 1, [seat])[0]!.sql).toMatch(/^INSERT OR IGNORE/);
  });

  it("never lets one of four see another's rack, the seed or the bag", () => {
    const d = deps("four");
    let room = createMatched("Q9TR4K", [A, B, C, D], d);
    expect(room.seats).toHaveLength(4);
    let turns = 0;
    while (room.phase === "playing") {
      const game = gameIn(room);
      for (const pub of [A, B, C, D]) {
        const json = JSON.stringify(stateFor(room, pub, all));
        expect(json).not.toContain(game.seed);
        expect(json).not.toContain('"bag"');
        expect(json).not.toContain("finalRacks");
        room.seats.forEach((other, seat) => {
          if (other !== pub && game.racks[seat].length) expect(json).not.toContain(`"rack":${JSON.stringify(game.racks[seat])}`);
        });
      }
      const before = room;
      room = botTurn(room, d);
      const after = gameIn(room);
      // Only the next player hears it's their turn; the end, everyone but the one who made it.
      const notices = noticesFor(before, room);
      if (!after.over) expect(notices).toEqual([{ seat: after.turn, notice: expect.objectContaining({ title: "Sıra sende" }) }]);
      else expect(notices.map((n) => n.seat).sort()).toEqual([0, 1, 2, 3].filter((s) => s !== game.turn));
      if (++turns > 300) throw new Error("game never ended");
    }
    expect(turns).toBeGreaterThan(15);
    const end = JSON.parse(JSON.stringify(stateFor(room, A, all)));
    expect(end.table.finalRacks).toHaveLength(4);
    expect(end.table.over.places).toHaveLength(4);
  }, 30_000);

  it("sends a nudge to whoever has the turn, one every thirty seconds from anyone", () => {
    const d = deps("nudge3");
    const room = createMatched("Q9TR4K", [A, B, C], d);
    const game = gameIn(room);
    const [first, second] = waiting(room);
    expect(handle(room, room.seats[game.turn]!, { t: "nudge" }, d).changed).toBe(false);
    const nudged = handle(room, first!, { t: "nudge" }, d);
    expect(nudged.nudge).toBe(game.turn);
    expect(handle(nudged.room!, second!, { t: "nudge" }, d).reply).toMatchObject({ t: "nudgeRefused", left: 5, wait: 30_000 });
    d.tick(30_000);
    expect(handle(nudged.room!, second!, { t: "nudge" }, d).nudge).toBe(game.turn);
  });

  it("starts a rematch with those who ask, two at least, or all once all ask", () => {
    const d = deps("rematch3");
    let room = createMatched("Q9TR4K", [A, B, C], d);
    room = handle(room, waiting(room)[0]!, { t: "resign" }, d).room!;
    room = handle(room, waiting(room)[0]!, { t: "resign" }, d).room!;
    expect(room.phase).toBe("over");

    const one = handle(room, A, { t: "rematch" }, d).room!;
    expect(noticesFor(room, one).map((n) => n.notice.title)).toEqual(["Rövanş", "Rövanş"]);
    expect(handle(one, A, { t: "start" }, d).changed).toBe(false);
    const two = handle(one, B, { t: "rematch" }, d).room!;
    expect(two.phase).toBe("over");
    // One who didn't ask can't start it; one who did can.
    expect(handle(two, C, { t: "start" }, d).changed).toBe(false);
    const started = handle(two, B, { t: "start" }, d);
    const again = started.room!;
    expect(again.phase).toBe("playing");
    expect(again.gameNo).toBe(2);
    expect([...again.seats].sort()).toEqual([A, B]);
    expect(gameIn(again).racks).toHaveLength(2);
    expect(started.reseated!.map((old) => two.seats[old])).toEqual(again.seats);
    expect(infoOf(again, C).you).toBeNull();

    // All three asking start it at once, all three again.
    let all3 = handle(room, A, { t: "rematch" }, d).room!;
    all3 = handle(all3, B, { t: "rematch" }, d).room!;
    const full = handle(all3, C, { t: "rematch" }, d).room!;
    expect(full.phase).toBe("playing");
    expect(gameIn(full).racks).toHaveLength(3);
  });
});

describe("a room stored before rooms had more than two seats", () => {
  it("plays on to the end, with a rematch after", () => {
    const d = deps("old");
    const fresh = createMatched("Q9TR4K", [A, B], d);
    // As the server of then wrote it: no max, no votes, no nudges yet.
    const { max: _max, skips: _skips, skipped: _skipped, nudged: _n, nudgedAt: _na, ...old } = fresh;
    let room: Room = JSON.parse(JSON.stringify(old));
    expect(room.max).toBeUndefined();
    expect(infoOf(room, A)).toMatchObject({ max: 2, nudges: [5, 5] });
    expect(infoOf(room, A).out).toBeUndefined();
    expect(infoOf(room, A).skips).toBeUndefined();
    const waiter = room.seats[1 - gameIn(room).turn]!;
    room = handle(room, waiter, { t: "nudge" }, d).room!;
    expect(handle(room, waiter, { t: "skip" }, d).changed).toBe(false);
    let turns = 0;
    while (room.phase === "playing") {
      room = botTurn(room, d);
      if (++turns > 200) throw new Error("game never ended");
    }
    expect(summaryOf(room, "Q9TR4K", A)).toMatchObject({ phase: "over", max: 2, places: expect.any(Array) });
    const rows = resultRows(room, 5);
    expect(rows.seats).toEqual([]);
    expect(rows.results.map((r) => r.players)).toEqual([undefined, undefined]);
    room = handle(handle(room, A, { t: "rematch" }, d).room!, B, { t: "rematch" }, d).room!;
    expect(room.phase).toBe("playing");
    expect(room.seats).toEqual(fresh.seats);
  }, 20_000);
});

describe("skipping a turn, in a game of three or four", () => {
  it("waits a day, needs most of the others, and drops a player skipped twice in a row", () => {
    const d = deps("skip");
    let room = createMatched("Q9TR4K", [A, B, C], d);
    const target = gameIn(room).turn;
    const [x, y] = waiting(room);
    expect(handle(room, x!, { t: "skip" }, d).reply).toEqual({ t: "skipRefused", wait: SKIP_AFTER });
    expect(handle(room, room.seats[target]!, { t: "skip" }, d).changed).toBe(false);
    d.tick(SKIP_AFTER);
    const voted = handle(room, x!, { t: "skip" }, d);
    expect(voted).toMatchObject({ changed: true, broadcast: true });
    room = voted.room!;
    expect(infoOf(room, A).skips!.filter(Boolean)).toHaveLength(1);
    expect(handle(room, x!, { t: "skip" }, d).changed).toBe(false);
    expect(gameIn(room).log).toHaveLength(0);

    const before = room;
    room = handle(room, y!, { t: "skip" }, d).room!;
    let game = gameIn(room);
    expect(game.log.at(-1)).toEqual({ player: target, kind: "pass", forced: true });
    expect(game.turn).not.toBe(target);
    expect(room.skips).toBeUndefined();
    expect(room.skipped![target]).toBe(1);
    const notices = noticesFor(before, room);
    expect(notices).toContainEqual({ seat: target, notice: expect.objectContaining({ title: "Sıran atlandı" }) });
    expect(notices).toContainEqual({ seat: game.turn, notice: expect.objectContaining({ title: "Sıra sende", body: expect.stringContaining("sırası atlandı") }) });

    // The others play round to the target again; a vote is wiped by the next move.
    d.tick(SKIP_AFTER);
    room = handle(room, room.seats.find((_, s) => s !== target && s !== game.turn)!, { t: "skip" }, d).room!;
    expect(room.skips).toBeDefined();
    while (gameIn(room).turn !== target) room = botTurn(room, d);
    expect(room.skips).toBeUndefined();
    d.tick(SKIP_AFTER);
    for (const pub of waiting(room)) room = handle(room, pub, { t: "skip" }, d).room!;
    game = gameIn(room);
    expect(game.log.at(-1)).toEqual({ player: target, kind: "resign", forced: true });
    expect(game.out![target]).toBe(true);
    expect(room.phase).toBe("playing");
    // Two left: no more skipping.
    d.tick(SKIP_AFTER);
    expect(handle(room, waiting(room)[0]!, { t: "skip" }, d).reply).toEqual({ t: "skipRefused", wait: 0 });
  });

  it("forgives a player who moves in between", () => {
    const d = deps("forgive");
    let room = createMatched("Q9TR4K", [A, B, C], d);
    const target = gameIn(room).turn;
    d.tick(SKIP_AFTER);
    for (const pub of waiting(room)) room = handle(room, pub, { t: "skip" }, d).room!;
    expect(room.skipped![target]).toBe(1);
    while (gameIn(room).turn !== target) room = botTurn(room, d);
    room = botTurn(room, d);
    expect(room.skipped![target]).toBe(0);
  });

  it("takes two of three in a game of four, and isn't there in a game of two", () => {
    expect([skipVotes(3), skipVotes(4)]).toEqual([2, 2]);
    const d = deps("skip4");
    let room = createMatched("Q9TR4K", [A, B, C, D], d);
    d.tick(SKIP_AFTER);
    const [x, y] = waiting(room);
    room = handle(room, x!, { t: "skip" }, d).room!;
    room = handle(room, y!, { t: "skip" }, d).room!;
    expect(gameIn(room).log.at(-1)).toMatchObject({ kind: "pass", forced: true });
    const two = createMatched("Q9TR4K", [A, B], d);
    d.tick(SKIP_AFTER);
    expect(handle(two, waiting(two)[0]!, { t: "skip" }, d).changed).toBe(false);
  });
});
