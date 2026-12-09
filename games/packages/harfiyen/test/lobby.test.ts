import { describe, expect, it } from "vitest";
import { inQueue, type Looking, lookingIn, matchFor, pairUp, type Seeker } from "../src/server/match.ts";

const seek = (pub: string, since: number, n: 2 | 4 = 2): Looking => ({ pub, since, n });

describe("the lobby's game for two", () => {
  it("pairs a newcomer with whoever has waited longest, never with itself", () => {
    const looking = [seek("b", 2), seek("a", 1), seek("x", 0, 4), seek("c", 3)];
    expect(matchFor(looking, 3)).toEqual([1, 3]);
    expect(matchFor([seek("a", 1)], 0)).toBeNull();
    // Two tabs of one account are one seeker.
    expect(matchFor([seek("a", 1), seek("a", 2)], 1)).toBeNull();
    expect(lookingIn([seek("a", 1), seek("a", 2), seek("b", 3)], 2)).toBe(2);
  });
});

describe("the lobby's table", () => {
  it("pairs four at once, the longest-waiting first", () => {
    const looking = [seek("a", 1, 4), seek("b", 2, 4), seek("z", 0), seek("c", 3, 4)];
    expect(matchFor(looking, 3)).toBeNull();
    const more = [...looking, seek("e", 0.5, 4), seek("d", 4, 4)];
    expect(matchFor(more, 5)).toEqual([4, 0, 1, 5]);
    expect(lookingIn(more, 4)).toBe(5);
    expect(lookingIn(more, 2)).toBe(1);
  });

  it("begins with three when one of them says go, not with two", () => {
    const three = [seek("a", 1, 4), seek("b", 2, 4), seek("c", 3, 4)];
    expect(matchFor(three, 0, true)).toEqual([1, 2, 0]);
    expect(matchFor(three.slice(0, 2), 0, true)).toBeNull();
    // A second tab of the same account doesn't make a third player.
    expect(matchFor([seek("a", 1, 4), seek("a", 2, 4), seek("b", 3, 4)], 2, true)).toBeNull();
    expect(matchFor([seek("a", 1), seek("b", 2), seek("c", 3)], 0, true)).toEqual([1, 0]);
  });
});

/** A lobby of fake sockets: attachments in a map, rooms made when the test says. */
function lobby() {
  const kept = new Map<number, Seeker>();
  const sockets: number[] = [];
  const pending: { players: string[]; finish: (code: string | null) => void }[] = [];
  let clock = 0;
  const open = (pub: string, n: 2 | 4 = 2): number => {
    const socket = sockets.length;
    sockets.push(socket);
    kept.set(socket, { pub, who: { pub, name: "" }, since: ++clock, n });
    return socket;
  };
  const pair = (socket: number, go = false) =>
    pairUp(
      sockets,
      socket,
      go,
      (s) => kept.get(s)!,
      (s, seeker) => kept.set(s, seeker),
      (players) => new Promise<string | null>((finish) => pending.push({ players, finish })),
    );
  return { kept, open, pair, pending };
}

describe("the lobby making rooms", () => {
  it("never puts one account in two rooms, however the seeks cross while a room is made", async () => {
    const l = lobby();
    const [a, b, c] = ["a", "b", "c"].map((pub) => l.open(pub));
    // b pairs with a; while that room is being made, c and d look.
    const first = l.pair(b!);
    expect(l.pending.map((p) => p.players)).toEqual([["a", "b"]]);
    expect([a, b].every((s) => !inQueue(l.kept.get(s!)!))).toBe(true);
    const second = l.pair(c!);
    // Nobody else is free for c.
    expect(await second).toBeNull();
    const d = l.open("d");
    const third = l.pair(d);
    expect(l.pending.map((p) => p.players)).toEqual([["a", "b"], ["c", "d"]]);
    l.pending[0]!.finish("ROOM01");
    l.pending[1]!.finish("ROOM02");
    expect(await first).toEqual({ code: "ROOM01", picked: [a, b] });
    expect(await third).toEqual({ code: "ROOM02", picked: [c, d] });
  });

  it("closes the same gap at a table, with go", async () => {
    const l = lobby();
    const seats = ["a", "b", "c"].map((pub) => l.open(pub, 4));
    const go = l.pair(seats[2]!, true);
    expect(l.pending).toHaveLength(1);
    // A fourth arrives while the three are on their way: it waits alone, and the three can't go again.
    const late = l.open("d", 4);
    expect(await l.pair(late)).toBeNull();
    expect(await l.pair(seats[0]!, true)).toBeNull();
    l.pending[0]!.finish("TABLE1");
    expect(await go).toEqual({ code: "TABLE1", picked: [seats[0], seats[1], seats[2]] });
    expect(inQueue(l.kept.get(late)!)).toBe(true);
  });

  it("lets the picked go back to the queue when no room could be made", async () => {
    const l = lobby();
    const [a, b] = ["a", "b"].map((pub) => l.open(pub));
    const failed = l.pair(b!);
    l.pending[0]!.finish(null);
    expect(await failed).toBe("failed");
    expect([a, b].every((s) => inQueue(l.kept.get(s!)!))).toBe(true);
    const again = l.pair(b!);
    l.pending[1]!.finish("ROOM03");
    expect(await again).toEqual({ code: "ROOM03", picked: [a, b] });
  });
});
