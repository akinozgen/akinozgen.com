import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { encode } from "../src/alphabet.ts";
import { CENTER, JOKER, type Placement, SIZE } from "../src/board.ts";
import { chooseMove } from "../src/bot.ts";
import {
  type Action,
  activeSeats,
  apply,
  type Game,
  IDLE_HARD_LIMIT,
  newGame,
  nextIdleEnds,
  placesOf,
} from "../src/game.ts";
import { Lexicon } from "../src/lexicon.ts";
import { classicRules, TILE_SET, VALUES } from "../src/rules.ts";
import { loadGame, saveGame } from "../src/save.ts";

const lexicon = Lexicon.fromWords(["kalem", "elma", "el", "masa", "at", "kat", "ata", "ama", "tam", "kale", "ek"]);
const L = (word: string): number[] => encode(word)!;
const v = (word: string): number => L(word).reduce((sum, l) => sum + VALUES[l], 0);

/** A game whose first rack is the given letters, with the ★ out of the way. */
function setUp(rack: string, other = "aaaaaaa"): Game {
  const game = newGame("test", { ...classicRules("test"), star: 0 }, TILE_SET);
  game.racks = [L(rack).concat([]), L(other)];
  return game;
}

const across = (word: string, row: number, col: number, jokers: number[] = []): Placement[] =>
  L(word).map((letter, i) => ({ square: row * SIZE + col + i, letter, joker: jokers.includes(i) }));

function must(game: Game, action: Action): Game {
  const outcome = apply(game, action, lexicon);
  if (!outcome.ok) throw new Error(`refused: ${JSON.stringify(outcome.refusal)}`);
  return outcome.game;
}

describe("a new game", () => {
  it("deals seven each from a shuffled bag of a hundred", () => {
    const game = newGame("deal", classicRules("deal"), TILE_SET);
    expect(game.racks.map((r) => r.length)).toEqual([7, 7]);
    expect(game.bag.length).toBe(86);
    const all = [...game.bag, ...game.racks.flat()];
    expect(all.filter((t) => t === JOKER).length).toBe(2);
    expect(newGame("deal", classicRules("deal"), TILE_SET)).toEqual(game);
    expect(newGame("other", classicRules("other"), TILE_SET).bag).not.toEqual(game.bag);
  });
});

describe("playing a word", () => {
  it("scores the opening word, draws back up and passes the turn", () => {
    const game = setUp("kalemaa");
    const next = must(game, { kind: "play", placements: across("kalem", 7, 5) });
    // Row 7 from column 5 to 9 holds no multiplier on the fixed board.
    expect(next.scores[0]).toBe(v("kalem"));
    expect(next.racks[0].length).toBe(7);
    expect(next.bag.length).toBe(game.bag.length - 5);
    expect(next.turn).toBe(1);
    expect(next.log[0]).toMatchObject({ kind: "play", words: ["kalem"], bingo: false, star: false });
    // The old game is untouched.
    expect(game.board.cells[CENTER]).toBe(-1);
    expect(game.scores[0]).toBe(0);
  });

  it("refuses what the rules don't allow", () => {
    const game = setUp("kalemat");
    const refuse = (placements: Placement[]) => {
      const outcome = apply(game, { kind: "play", placements }, lexicon);
      return outcome.ok ? null : outcome.refusal.kind;
    };
    expect(refuse(across("kalem", 3, 3))).toBe("center");
    expect(refuse(across("klm", 7, 6))).toBe("words");
    expect(refuse([...across("ka", 7, 6), ...across("em", 7, 9)])).toBe("gap");
    expect(refuse([{ square: CENTER, letter: L("k")[0], joker: false }, { square: CENTER + SIZE + 1, letter: L("a")[0], joker: false }])).toBe("line");
    expect(refuse(across("masa", 7, 5))).toBe("rack");
    expect(refuse([])).toBe("nothing");
  });

  it("must touch what's on the board after the first word", () => {
    let game = must(setUp("kalemaa", "elmaata"), { kind: "play", placements: across("kalem", 7, 5) });
    expect(apply(game, { kind: "play", placements: across("elma", 2, 2) }, lexicon)).toMatchObject({
      ok: false,
      refusal: { kind: "detached" },
    });
    // Down from the E of KALEM: E-L-M-A, three new tiles.
    const down = L("lma").map((letter, i) => ({ square: (8 + i) * SIZE + 8, letter, joker: false }));
    game = must(game, { kind: "play", placements: down });
    expect(game.log[1]).toMatchObject({ kind: "play", words: ["elma"] });
  });

  it("counts a joker as nothing", () => {
    const game = setUp("kaleaa");
    game.racks[0] = [...L("kale"), JOKER, ...L("aa")];
    const next = must(game, { kind: "play", placements: across("kalem", 7, 5, [4]) });
    expect(next.scores[0]).toBe(v("kale"));
    expect(next.board.joker[7 * SIZE + 9]).toBe(1);
    expect(next.log[0]).toMatchObject({ words: ["kalem"], jokers: [4] });
  });

  it("adds 30 for all seven tiles and 25 for the ★, once each", () => {
    const words = Lexicon.fromWords(["kalemat"]);
    const game = setUp("kalemat");
    game.rules = { ...game.rules, star: 7 * SIZE + 4 };
    const outcome = apply(game, { kind: "play", placements: across("kalemat", 7, 4) }, words);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.turn).toMatchObject({ bingo: true, star: true });
    // Row 7 has a K² at column 2 and 12, none under 4..10: plain letters.
    expect(outcome.game.scores[0]).toBe(v("kalemat") + 30 + 25);
  });
});

describe("swapping and passing", () => {
  it("swaps tiles for as many from the bag, keeping the bag's size", () => {
    const game = setUp("kalemat");
    const next = must(game, { kind: "swap", tiles: L("ka") });
    expect(next.bag.length).toBe(game.bag.length);
    expect(next.racks[0].length).toBe(7);
    expect(next.idle).toBe(1);
    expect(next.log[0]).toEqual({ player: 0, kind: "swap", count: 2 });
  });

  it("won't swap from a bag of fewer than seven, or tiles you lack", () => {
    const game = setUp("kalemat");
    expect(apply(game, { kind: "swap", tiles: L("zz") }, lexicon)).toMatchObject({ ok: false, refusal: { kind: "rack" } });
    expect(apply({ ...game, bag: game.bag.slice(0, 6) }, { kind: "swap", tiles: L("k") }, lexicon)).toMatchObject({
      ok: false,
      refusal: { kind: "bag" },
    });
  });

  it("ends after four idle turns once the bag is under twenty, scores as they stand", () => {
    let game = setUp("kalemat");
    game = { ...game, bag: game.bag.slice(0, 19), scores: [40, 30] };
    for (let i = 0; i < 3; i++) {
      expect(nextIdleEnds(game.idle, game.bag.length)).toBe(false);
      game = must(game, { kind: "pass" });
    }
    expect(game.over).toBeNull();
    expect(nextIdleEnds(game.idle, game.bag.length)).toBe(true);
    game = must(game, { kind: "pass" });
    expect(game.over).toEqual({ reason: "stuck", winner: 0, leftovers: [0, 0] });
    expect(game.scores).toEqual([40, 30]);
    expect(apply(game, { kind: "pass" }, lexicon)).toMatchObject({ ok: false, refusal: { kind: "over" } });
  });

  it("goes on through idle turns with a full bag, up to a limit", () => {
    let game = setUp("kalemat");
    for (let i = 0; i < IDLE_HARD_LIMIT - 1; i++) game = must(game, { kind: "pass" });
    expect(game.over).toBeNull();
    game = must(game, { kind: "pass" });
    expect(game.over?.reason).toBe("stuck");
  });

  it("starts the count again after a word", () => {
    let game = setUp("kalemat");
    game = { ...game, bag: game.bag.slice(0, 10) };
    game = must(game, { kind: "pass" });
    game = must(game, { kind: "pass" });
    game = must(game, { kind: "play", placements: across("kalem", 7, 5) });
    expect(game.idle).toBe(0);
  });
});

describe("the end", () => {
  it("going out takes the other rack's points from them and gives them to you", () => {
    let game = setUp("at", "kalemaa");
    game = { ...game, bag: [] };
    game.racks[0] = L("at");
    game = must(game, { kind: "play", placements: across("at", 7, 7) });
    const left = v("kalemaa");
    expect(game.over).toEqual({ reason: "out", winner: 0, leftovers: [left, -left] });
    expect(game.scores).toEqual([v("at") + left, -left]);
  });

  it("resigning hands the game over, even out of turn", () => {
    const game = must(setUp("kalemat"), { kind: "resign" });
    expect(game.over).toMatchObject({ reason: "resign", winner: 1 });
    const early = apply(setUp("kalemat"), { kind: "resign" }, lexicon, 1);
    expect(early.ok && early.game.over).toMatchObject({ reason: "resign", winner: 0 });
    expect(apply(setUp("kalemat"), { kind: "pass" }, lexicon, 1)).toMatchObject({ ok: false, refusal: { kind: "turn" } });
  });
});

describe("saving", () => {
  it("comes back exactly as it was", () => {
    const game = must(setUp("kalemat"), { kind: "play", placements: across("kalem", 7, 5) });
    const back = loadGame(saveGame(game));
    expect(back).toEqual(game);
    expect(back!.board.cells).toBeInstanceOf(Int8Array);
    expect(loadGame("{nope")).toBeNull();
    expect(loadGame("{}")).toBeNull();
  });
});

describe("two browsers", () => {
  it("agree on everything given the same seed and the same actions", () => {
    const play = (): Game => {
      let game = newGame("shared", classicRules("shared"), TILE_SET);
      game = must(game, { kind: "swap", tiles: game.racks[0].slice(0, 3) });
      game = must(game, { kind: "pass" });
      return game;
    };
    expect(play()).toEqual(play());
  });
});

/** A game of `players` with the ★ out of the way, each rack seven A's. */
function table(players: number, seed = "many"): Game {
  const game = newGame(seed, { ...classicRules(seed), star: 0 }, TILE_SET, players);
  game.racks = game.racks.map(() => L("aaaaaaa"));
  return game;
}

function by(game: Game, action: Action, seat: number): Game {
  const outcome = apply(game, action, lexicon, seat);
  if (!outcome.ok) throw new Error(`refused: ${JSON.stringify(outcome.refusal)}`);
  return outcome.game;
}

const sorted = (tiles: readonly number[]): number[] => [...tiles].sort((a, b) => a - b);

describe("three or four players", () => {
  it("deals seven each and keeps track of who's still in", () => {
    for (const players of [3, 4]) {
      const game = newGame("deal", classicRules("deal"), TILE_SET, players);
      expect(game.racks.map((r) => r.length)).toEqual(new Array(players).fill(7));
      expect(game.bag.length).toBe(100 - 7 * players);
      expect(game.out).toEqual(new Array(players).fill(false));
      expect(activeSeats(game)).toEqual([...Array(players).keys()]);
    }
    expect(newGame("deal", classicRules("deal"), TILE_SET).out).toBeUndefined();
  });

  it("goes round every seat in turn", () => {
    let game = table(4);
    const turns: number[] = [];
    for (let i = 0; i < 5; i++) {
      turns.push(game.turn);
      game = must(game, { kind: "pass" });
    }
    expect(turns).toEqual([0, 1, 2, 3, 0]);
  });

  it("drops whoever resigns, puts their tiles back in the bag and plays on", () => {
    const game = newGame("leave", classicRules("leave"), TILE_SET, 3);
    const next = by(game, { kind: "resign" }, 1);
    expect(next.over).toBeNull();
    expect(next.out).toEqual([false, true, false]);
    expect(next.racks[1]).toEqual([]);
    expect(next.bag.length).toBe(game.bag.length + 7);
    expect(sorted(next.bag)).toEqual(sorted([...game.bag, ...game.racks[1]]));
    expect(next.log).toEqual([{ player: 1, kind: "resign" }]);
    expect(activeSeats(next)).toEqual([0, 2]);
    // The old game is untouched.
    expect(game.out).toEqual([false, false, false]);
    expect(game.racks[1].length).toBe(7);
  });

  it("leaves the turn where it was when someone else resigns, and skips them after", () => {
    let game = by(table(3), { kind: "resign" }, 1);
    expect(game.turn).toBe(0);
    game = must(game, { kind: "pass" });
    expect(game.turn).toBe(2);
    game = must(game, { kind: "pass" });
    expect(game.turn).toBe(0);
    // Resigning on your own turn hands it on, past anyone who has left.
    game = by(table(4), { kind: "resign" }, 2);
    game = by(game, { kind: "pass" }, 0);
    game = by(game, { kind: "resign" }, 1);
    expect(game.turn).toBe(3);
  });

  it("refuses anything from a seat that has left", () => {
    const game = by(table(3), { kind: "resign" }, 1);
    for (const action of [{ kind: "resign" }, { kind: "pass" }] as Action[]) {
      expect(apply(game, action, lexicon, 1)).toMatchObject({ ok: false, refusal: { kind: "out" } });
    }
  });

  it("ends when one is left, and they win whatever the scores", () => {
    let game = { ...table(3), scores: [80, 60, 10] };
    game = by(game, { kind: "resign" }, 1);
    game = by(game, { kind: "resign" }, 0);
    expect(game.over).toEqual({ reason: "resign", winner: 2, leftovers: [0, 0, 0], places: [2, 3, 1] });
    expect(game.out).toEqual([true, true, false]);
  });

  it("ends for everyone on a final resign, the one who gave up last", () => {
    let game = { ...table(4), scores: [90, 20, 50, 50] };
    game = by(game, { kind: "resign", final: true }, 0);
    expect(game.over).toEqual({ reason: "resign", winner: null, leftovers: [0, 0, 0, 0], places: [4, 3, 1, 1] });
    // Between two it's the same old resign.
    const two = must(setUp("kalemat"), { kind: "resign", final: true });
    expect(two.over).toEqual({ reason: "resign", winner: 1, leftovers: [0, 0] });
  });

  it("idles two rounds near the end, four with a full bag, a round being one turn each", () => {
    for (const players of [3, 4]) {
      let game = { ...table(players), bag: table(players).bag.slice(0, 19) };
      for (let i = 0; i < 2 * players - 1; i++) {
        expect(nextIdleEnds(game.idle, game.bag.length, players)).toBe(false);
        game = must(game, { kind: "pass" });
      }
      expect(nextIdleEnds(game.idle, game.bag.length, players)).toBe(true);
      game = must(game, { kind: "pass" });
      expect(game.over?.reason).toBe("stuck");

      game = table(players);
      for (let i = 0; i < 4 * players - 1; i++) game = must(game, { kind: "pass" });
      expect(game.over).toBeNull();
      game = must(game, { kind: "pass" });
      expect(game.over?.reason).toBe("stuck");
    }
    expect(nextIdleEnds(3, 19)).toBe(true);
    expect(nextIdleEnds(2, 19)).toBe(false);
  });

  it("counts the limit by who's still in, but a leaving never ends it by itself", () => {
    // Four players, seven idle turns with a low bag: one short of four's limit, past three's.
    let game = { ...table(4), bag: table(4).bag.slice(0, 12), idle: 7 };
    game = by(game, { kind: "resign" }, 3);
    expect(game.over).toBeNull();
    expect(game.idle).toBe(7);
    expect(nextIdleEnds(game.idle, game.bag.length, activeSeats(game).length)).toBe(true);
    game = must(game, { kind: "pass" });
    expect(game.over?.reason).toBe("stuck");
  });

  it("ranks by score with ties sharing a place, and those who left after everyone", () => {
    // Each leaving puts seven back: the bag ends up at nineteen.
    let game = { ...table(4), bag: table(4).bag.slice(0, 12), scores: [99, 50, 50, 10] };
    game = by(game, { kind: "resign" }, 0);
    for (let i = 0; i < 6; i++) game = must(game, { kind: "pass" });
    expect(game.over).toEqual({ reason: "stuck", winner: null, leftovers: [0, 0, 0, 0], places: [4, 1, 1, 3] });

    game = { ...table(4), bag: table(4).bag.slice(0, 5), scores: [30, 40, 20, 10] };
    game = by(game, { kind: "resign" }, 3);
    game = by(game, { kind: "resign" }, 0);
    for (let i = 0; i < 4; i++) game = must(game, { kind: "pass" });
    // The one who left later places higher.
    expect(game.over).toMatchObject({ reason: "stuck", winner: 1, places: [3, 1, 2, 4] });
  });

  it("going out takes every other rack's points", () => {
    let game: Game = { ...table(3), bag: [] };
    game.racks = [L("at"), L("kale"), L("ma")];
    game = must(game, { kind: "play", placements: across("at", 7, 7) });
    expect(game.over).toEqual({
      reason: "out",
      winner: 0,
      leftovers: [v("kale") + v("ma"), -v("kale"), -v("ma")],
      places: [1, 3, 2],
    });
  });

  it("marks what the server did for a player", () => {
    const pass = apply(table(3), { kind: "pass", forced: true }, lexicon);
    expect(pass.ok && pass.turn).toEqual({ player: 0, kind: "pass", forced: true });
    const resign = apply(table(3), { kind: "resign", forced: true }, lexicon);
    expect(resign.ok && resign.turn).toEqual({ player: 0, kind: "resign", forced: true });
    expect(must(table(3), { kind: "pass" }).log[0]).toEqual({ player: 0, kind: "pass" });
  });

  it("comes out the same in every browser, leavings included", () => {
    const play = (): Game => {
      let game = newGame("shared4", classicRules("shared4"), TILE_SET, 4, 2);
      game = must(game, { kind: "swap", tiles: game.racks[2].slice(0, 3) });
      game = by(game, { kind: "resign" }, 0);
      game = must(game, { kind: "pass" });
      return game;
    };
    expect(play()).toEqual(play());
    expect(loadGame(saveGame(play()))).toEqual(play());
  });
});

describe("places", () => {
  it("come from the scores in a game of two, or from who stayed after a resign", () => {
    expect(placesOf({ scores: [40, 30], log: [], over: null })).toEqual([1, 2]);
    expect(placesOf({ scores: [30, 30], log: [], over: null })).toEqual([1, 1]);
    const resigned = must({ ...setUp("kalemat"), scores: [90, 10] }, { kind: "resign" });
    expect(placesOf(resigned)).toEqual([2, 1]);
  });
});

describe("a saved game of two from before there were more", () => {
  const text = readFileSync(new URL("./fixtures/two-player-save.json", import.meta.url), "utf8");
  const words = Lexicon.parse(readFileSync(new URL("../data/yaygin.txt", import.meta.url), "utf8"));

  it("plays on to the same end as before", () => {
    let game = loadGame(text)!;
    expect(game.out).toBeUndefined();
    while (!game.over) {
      const outcome = apply(game, chooseMove(game, words, "orta"), words);
      if (!outcome.ok) throw new Error("refused");
      game = outcome.game;
    }
    // What the engine of two players only made of it.
    expect(game.over).toEqual({ reason: "out", winner: 0, leftovers: [4, -4] });
    expect(game.scores).toEqual([340, 258]);
    expect(game.log.length).toBe(32);
    expect(game.turn).toBe(1);
    expect(game.out).toBeUndefined();
  });

  it("still ends on a resign, even out of turn", () => {
    const game = loadGame(text)!;
    const outcome = apply(game, { kind: "resign" }, words, 1 - game.turn);
    expect(outcome.ok && outcome.game.over).toEqual({ reason: "resign", winner: game.turn, leftovers: [0, 0] });
  });
});
