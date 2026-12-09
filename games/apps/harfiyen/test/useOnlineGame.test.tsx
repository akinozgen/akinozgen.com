import { PROTOCOL, SIZE } from "@harfiyen/engine";
import { act, renderHook } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { type Lexicons, loadLexicons } from "../src/game/lexicons.ts";
import { page } from "../src/game/socket.ts";
import { useOnlineGame } from "../src/game/useOnlineGame.ts";
import { FakeSocket, GUEST, HOST, laterTable, rackOf, roomInfo, tableFor, tableRoom, THIRD } from "./fakes.ts";

let lexicons: Lexicons;
beforeAll(async () => {
  lexicons = await loadLexicons();
});

const CENTRE_ROW = 7 * SIZE;
const SUB = { endpoint: "https://push.example/abc", keys: { p256dh: "p", auth: "a" } };

function start() {
  const hook = renderHook(() => useOnlineGame("K7Q2XM", lexicons));
  const socket = FakeSocket.last();
  socket.accept();
  return { ...hook, socket };
}

describe("an online game", () => {
  it("greets the room first with the protocol's version alone: the player is the session's account", () => {
    const { socket } = start();
    expect(socket.url).toMatch(/\/api\/harfiyen\/ws\/oda\/K7Q2XM$/);
    expect(socket.sent[0]).toEqual({ t: "hello", v: PROTOCOL });
  });

  it("opens a fresh line when the account's name changes, since the room takes the name a line opens with", () => {
    const hook = renderHook(({ name }) => useOnlineGame("K7Q2XM", lexicons, { name }), { initialProps: { name: "Ayşe #0007" } });
    const first = FakeSocket.last();
    first.accept();
    hook.rerender({ name: "Ayşe #0007" });
    expect(FakeSocket.all).toHaveLength(1);
    hook.rerender({ name: "Ayşe Teyze #0007" });
    expect(first.closed).toBe(true);
    const second = FakeSocket.last();
    expect(second).not.toBe(first);
    second.accept();
    expect(second.sent[0]).toEqual({ t: "hello", v: PROTOCOL });
  });

  it("shows the server's table: its own rack, whose turn", () => {
    const { result, socket } = start();
    expect(result.current.room).toBeNull();
    expect(result.current.dealt).toBe(false);
    socket.receive({ t: "room", room: roomInfo(), table: tableFor(0) });
    expect(result.current.dealt).toBe(true);
    expect(result.current.table.rack).toEqual(rackOf("kalemat"));
    expect(result.current.yourTurn).toBe(true);
    expect(result.current.busy).toBe(false);
    expect(result.current.connection).toBe("open");
  });

  it("an empty board while the invitation waits", () => {
    const { result, socket } = start();
    socket.receive({ t: "room", room: roomInfo({ phase: "waiting", host: 0, seats: [{ name: "A #0001", online: true }, null] }), table: null });
    expect(result.current.dealt).toBe(false);
    expect(result.current.table.log).toEqual([]);
    expect(result.current.table.rack).toEqual([]);
    expect(result.current.yourTurn).toBe(false);
  });

  it("plays with the turn count it saw, waits for the answer, and takes a refusal", () => {
    const { result, socket } = start();
    const table = tableFor(0);
    socket.receive({ t: "room", room: roomInfo(), table });
    act(() => {
      for (let i = 0; i < 5; i++) result.current.place(i, CENTRE_ROW + 5 + i);
    });
    expect(result.current.reading?.ok).toBe(true);
    act(() => result.current.submit());
    const play = socket.of("play");
    expect(play).toHaveLength(1);
    expect(play[0].n).toBe(0);
    expect(play[0].p).toEqual([0, 1, 2, 3, 4].map((i) => [CENTRE_ROW + 5 + i, rackOf("kalemat")[i], 0]));
    expect(result.current.busy).toBe(true);

    // A second tap while the first is on its way sends nothing.
    act(() => result.current.submit());
    expect(socket.of("play")).toHaveLength(1);

    // Someone's dot changes: still waiting for the answer.
    socket.receive({ t: "room", room: roomInfo({ seats: [{ name: "A", online: true }, { name: "B", online: false }] }), table });
    expect(result.current.busy).toBe(true);

    socket.receive({ t: "refused", n: 0, refusal: { kind: "center" } });
    expect(result.current.busy).toBe(false);
    expect(result.current.refusal).toEqual({ kind: "center" });
    // The tiles stay where they were, to be fixed.
    expect(result.current.draft).toHaveLength(5);
  });

  it("a landed move clears the hand and the wait", () => {
    const { result, socket } = start();
    const table = tableFor(0);
    socket.receive({ t: "room", room: roomInfo(), table });
    act(() => {
      for (let i = 0; i < 5; i++) result.current.place(i, CENTRE_ROW + 5 + i);
    });
    act(() => result.current.submit());
    const after = laterTable(table, {
      log: [{ player: 0, kind: "play", placements: [], words: ["kalem"], score: 14, bingo: false, star: false }],
      turn: 1,
      rack: rackOf("atbcdef"),
    });
    socket.receive({ t: "room", room: roomInfo(), table: after });
    expect(result.current.busy).toBe(false);
    expect(result.current.draft).toEqual([]);
    expect(result.current.yourTurn).toBe(false);
    // The two tiles left keep their place at the front.
    expect(result.current.view.slice(0, 2)).toEqual(rackOf("at"));
  });

  it("on the other side's turn, tiles can be tried and scored but not played; their word takes back a tile in its way", () => {
    const { result, socket } = start();
    const table = tableFor(0, "kalemat", 1);
    socket.receive({ t: "room", room: roomInfo(), table });
    expect(result.current.yourTurn).toBe(false);
    act(() => {
      for (let i = 0; i < 5; i++) result.current.place(i, CENTRE_ROW + 5 + i);
    });
    expect(result.current.draft).toHaveLength(5);
    expect(result.current.reading?.ok).toBe(true);
    act(() => result.current.submit());
    act(() => result.current.swap([0]));
    act(() => result.current.pass());
    expect(socket.sent).toHaveLength(1);

    // Their word lands on the square the K was tried on; the rest stay, and now it's this side's move.
    const cells = [...(table as { board: { cells: number[] } }).board.cells];
    cells[CENTRE_ROW + 5] = rackOf("e")[0];
    const after = laterTable(table, {
      log: [{ player: 1, kind: "play", placements: [], words: ["ev"], score: 8, bingo: false, star: false }],
      turn: 0,
      board: { cells, joker: Array(cells.length).fill(0) } as never,
    });
    socket.receive({ t: "room", room: roomInfo(), table: after });
    expect(result.current.yourTurn).toBe(true);
    expect(result.current.draft.map((d) => d.square)).toEqual([6, 7, 8, 9].map((i) => CENTRE_ROW + i));

    // A game that ends takes the rest back.
    socket.receive({ t: "room", room: roomInfo({ phase: "over" }), table: laterTable(after, { over: { reason: "resign", winner: 1, leftovers: [0, 0] } }) });
    expect(result.current.draft).toEqual([]);
  });

  it("swaps and passes with the turn count too", () => {
    const { result, socket } = start();
    socket.receive({ t: "room", room: roomInfo(), table: tableFor(0) });
    act(() => result.current.swap([0, 2]));
    expect(socket.of("swap")[0]).toEqual({ t: "swap", n: 0, tiles: rackOf("kl") });
    socket.receive({ t: "refused", n: 0, refusal: { kind: "bag" } });
    act(() => result.current.pass());
    expect(socket.of("pass")[0]).toEqual({ t: "pass", n: 0 });
  });

  it("nothing goes out while the line is down", () => {
    const { result, socket } = start();
    socket.receive({ t: "room", room: roomInfo(), table: tableFor(0) });
    socket.drop();
    expect(result.current.connection).toBe("closed");
    expect(result.current.busy).toBe(true);
    act(() => result.current.pass());
    expect(socket.of("pass")).toHaveLength(0);
  });

  it("join, rematch and cancel go to the room as they are", () => {
    const { result, socket } = start();
    socket.receive({ t: "room", room: roomInfo({ phase: "waiting", you: null, host: 1 }), table: null });
    act(() => result.current.join());
    act(() => result.current.rematch());
    act(() => result.current.cancel());
    expect(socket.sent.slice(1)).toEqual([{ t: "join" }, { t: "rematch" }, { t: "cancel" }]);
  });

  it("reloads once when the server is newer", () => {
    const reload = vi.spyOn(page, "reload").mockImplementation(() => {});
    const { result, socket } = start();
    socket.receive({ t: "error", code: "surum" });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(result.current.error).toBe("surum");
    reload.mockRestore();
  });

  it("says where its notices go right after the greeting, once seated", () => {
    localStorage.setItem("harfiyen:push:v1", JSON.stringify({ sub: SUB }));
    const { socket } = start();
    expect(socket.sent).toHaveLength(1);
    socket.receive({ t: "room", room: roomInfo(), table: tableFor(0) });
    expect(socket.sent.slice(0, 2)).toEqual([expect.objectContaining({ t: "hello" }), { t: "push", sub: SUB }]);
    // Not again for every message on the same line…
    socket.receive({ t: "room", room: roomInfo(), table: tableFor(0) });
    expect(socket.of("push")).toHaveLength(1);
    // …but again after a reconnect.
    vi.useFakeTimers();
    socket.drop();
    // The first retry comes within two seconds: one, plus up to a second of jitter.
    act(() => vi.advanceTimersByTime(2000));
    vi.useRealTimers();
    const again = FakeSocket.last();
    again.accept();
    again.receive({ t: "room", room: roomInfo(), table: tableFor(0) });
    expect(again.sent).toEqual([expect.objectContaining({ t: "hello" }), { t: "push", sub: SUB }]);
  });

  it("a visitor without a seat says nothing about notices", () => {
    localStorage.setItem("harfiyen:push:v1", JSON.stringify({ sub: SUB }));
    const { socket } = start();
    socket.receive({ t: "room", room: roomInfo({ phase: "waiting", you: null, host: 1 }), table: null });
    expect(socket.of("push")).toHaveLength(0);
  });
});

describe("a game of three or four", () => {
  it("begins and leaves a waiting room as they are", () => {
    const { result, socket } = start();
    socket.receive({ t: "room", room: tableRoom({ phase: "waiting", you: 2, host: 0 }, [HOST, null, GUEST]), table: null });
    expect(result.current.table.scores).toEqual([0, 0, 0]);
    act(() => result.current.start());
    act(() => result.current.leave());
    expect(socket.sent.slice(1)).toEqual([{ t: "start" }, { t: "leave" }]);
  });

  it("a visitor is shown the first free seat", () => {
    const { result, socket } = start();
    socket.receive({ t: "room", room: tableRoom({ phase: "waiting", you: null, host: 1 }, [null, HOST, THIRD, null]), table: null });
    expect(result.current.table.seat).toBe(0);
    expect(result.current.table.scores).toHaveLength(4);
  });

  it("offers the vote to skip once the turn has sat a day, counts the votes, and sends one", () => {
    const { result, socket } = start();
    const day = 24 * 60 * 60_000;
    socket.receive({ t: "room", room: tableRoom({ updatedAt: Date.now() - day + 60_000 }), table: tableFor(0, "kalemat", 1, 3) });
    expect(result.current.skip).toMatchObject({ seat: 1, open: true, votes: 0, needed: 2, voted: false, strikes: 0 });
    // Not yet a day: nothing goes.
    act(() => result.current.voteSkip());
    expect(socket.of("skip")).toHaveLength(0);
    socket.receive({
      t: "room",
      room: tableRoom({ updatedAt: Date.now() - day - 1, skips: [false, false, true], skipped: [0, 1, 0] }),
      table: tableFor(0, "kalemat", 1, 3),
    });
    expect(result.current.skip).toMatchObject({ votes: 1, needed: 2, strikes: 1 });
    act(() => result.current.voteSkip());
    expect(socket.of("skip")).toHaveLength(1);
    // The server's clock says not yet: its count wins.
    socket.receive({ t: "skipRefused", wait: 90_000 });
    expect(result.current.skip!.after).toBeGreaterThan(Date.now() + 80_000);
    act(() => result.current.voteSkip());
    expect(socket.of("skip")).toHaveLength(1);
  });

  it("no vote on your own turn, nor with two left in", () => {
    const { result, socket } = start();
    socket.receive({ t: "room", room: tableRoom(), table: tableFor(0, "kalemat", 0, 3) });
    expect(result.current.skip).toBeNull();
    const two = { ...(tableFor(0, "kalemat", 1, 3) as object), out: [false, false, true] };
    socket.receive({ t: "room", room: tableRoom({ out: [false, false, true] }), table: two });
    expect(result.current.skip).toMatchObject({ open: false });
  });

  it("a player who has left watches: no turn, no moves, no resigning again", () => {
    const { result, socket } = start();
    const table = { ...(tableFor(0, "kalemat", 1, 3) as object), out: [true, false, false] };
    socket.receive({ t: "room", room: tableRoom({ out: [true, false, false] }), table });
    expect(result.current.out).toBe(true);
    expect(result.current.yourTurn).toBe(false);
    expect(result.current.skip).toBeNull();
    act(() => result.current.resign());
    act(() => result.current.nudge());
    expect(socket.of("resign")).toHaveLength(0);
    expect(socket.of("nudge")).toHaveLength(0);
  });

  it("takes its seat from every state: a rematch that seats the player elsewhere", () => {
    const { result, socket } = start();
    socket.receive({ t: "room", room: tableRoom({ you: 0 }), table: tableFor(0, "kalemat", 0, 3) });
    expect(result.current.yourTurn).toBe(true);
    // The rematch: the order is drawn again, and this player is now seat 2, not to move.
    const again = { ...(tableFor(2, "elmalar", 0, 3) as object), id: "K7Q2XM:2" };
    socket.receive({ t: "room", room: tableRoom({ you: 2, gameNo: 2 }, [THIRD, HOST, GUEST]), table: again });
    expect(result.current.table.seat).toBe(2);
    expect(result.current.yourTurn).toBe(false);
    // Its own chat lines are told by the new seat.
    socket.receive({ t: "said", line: { id: 1, from: 2, text: "selam", at: 1 } });
    expect(result.current.chat.heard).toBeNull();
    socket.receive({ t: "said", line: { id: 2, from: 0, text: "hoş geldin", at: 2 } });
    expect(result.current.chat.heard?.from).toBe(0);
  });
});
