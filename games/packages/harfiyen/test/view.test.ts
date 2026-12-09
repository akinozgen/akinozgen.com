import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { JOKER } from "../src/board.ts";
import { chooseMove } from "../src/bot.ts";
import { apply, newGame } from "../src/game.ts";
import { Lexicon } from "../src/lexicon.ts";
import { NAME_WORDS, newSecret, playerName, publicId } from "../src/names.ts";
import { makeRules, TILE_SET } from "../src/rules.ts";
import { tableFromJson, tableToJson, unseenTiles, viewOf } from "../src/view.ts";

describe("a player's view", () => {
  const game = newGame("view", makeRules("view"), TILE_SET);

  it("shows one rack and how full the bag is, nothing more", () => {
    const table = viewOf(game, 1, "room:1");
    expect(table.rack).toEqual(game.racks[1]);
    expect(table.bagCount).toBe(game.bag.length);
    const json = JSON.stringify(tableToJson(table));
    expect(json).not.toContain("view:bag");
    expect(json).not.toContain('"seed"');
    expect(json).not.toContain('"bag"');
    expect(json).not.toContain(JSON.stringify(game.racks[0]));
    expect(table.finalRacks).toBeUndefined();
  });

  it("counts unseen tiles as the bag and the other rack, before and after moves", () => {
    const words = Lexicon.parse(readFileSync(new URL("../data/yaygin.txt", import.meta.url), "utf8"));
    let g = game;
    for (let turn = 0; turn < 6; turn++) {
      const expected = new Array(30).fill(0);
      for (const tile of [...g.bag, ...g.racks[1 - g.turn]]) expected[tile === JOKER ? 29 : tile]++;
      expect(unseenTiles(viewOf(g, g.turn), TILE_SET)).toEqual(expected);
      const outcome = apply(g, chooseMove(g, words, "zor"), words);
      if (!outcome.ok) throw new Error("refused");
      g = outcome.game;
    }
  });

  it("travels as JSON and comes back the same", () => {
    const table = viewOf(game, 0);
    expect(tableFromJson(JSON.parse(JSON.stringify(tableToJson(table))))).toEqual(table);
    expect(tableFromJson({})).toBeNull();
  });
});

describe("a view of four", () => {
  const words = Lexicon.parse(readFileSync(new URL("../data/yaygin.txt", import.meta.url), "utf8"));

  it("shows only your own rack, and counts the bag and all three others as unseen", () => {
    let g = newGame("view4", makeRules("view4"), TILE_SET, 4);
    for (let turn = 0; turn < 8; turn++) {
      for (let seat = 0; seat < 4; seat++) {
        const table = viewOf(g, seat, "room:4");
        expect(table.rack).toEqual(g.racks[seat]);
        expect(Object.keys(table)).not.toContain("racks");
        expect(table.finalRacks).toBeUndefined();
        const json = JSON.stringify(tableToJson(table));
        expect(json).not.toContain('"seed"');
        expect(json).not.toContain('"bag"');
        const expected = new Array(30).fill(0);
        const others = g.racks.filter((_, i) => i !== seat).flat();
        for (const tile of [...g.bag, ...others]) expected[tile === JOKER ? 29 : tile]++;
        expect(unseenTiles(table, TILE_SET)).toEqual(expected);
      }
      const outcome = apply(g, chooseMove(g, words, "zor"), words);
      if (!outcome.ok) throw new Error("refused");
      g = outcome.game;
    }
  });

  it("says who has left, and only in a game of more than two", () => {
    const g = newGame("view3", makeRules("view3"), TILE_SET, 3);
    const outcome = apply(g, { kind: "resign" }, words, 2);
    if (!outcome.ok) throw new Error("refused");
    const table = viewOf(outcome.game, 0);
    expect(table.out).toEqual([false, false, true]);
    expect(viewOf(outcome.game, 2).rack).toEqual([]);
    expect(tableFromJson(JSON.parse(JSON.stringify(tableToJson(table))))).toEqual(table);
    const two = newGame("view", makeRules("view"), TILE_SET);
    expect("out" in viewOf(two, 0)).toBe(false);
  });
});

describe("names", () => {
  it("come from the device, the same every time, and differ between devices", async () => {
    const secret = newSecret();
    const pub = await publicId(secret);
    expect(pub).toMatch(/^[0-9a-f]{64}$/);
    expect(playerName(pub)).toBe(playerName(await publicId(secret)));
    expect(playerName(pub)).toMatch(/^[A-ZÇĞİÖŞÜ][^#]+ #\d{4}$/u);
    const names = new Set<string>();
    for (let i = 0; i < 200; i++) names.add(playerName(await publicId(newSecret())));
    expect(names.size).toBe(200);
  });

  it("have plenty of words to draw from", () => {
    expect(NAME_WORDS.adjectives.length).toBeGreaterThanOrEqual(60);
    expect(NAME_WORDS.nouns.length).toBeGreaterThanOrEqual(60);
    expect(new Set(NAME_WORDS.adjectives).size).toBe(NAME_WORDS.adjectives.length);
    expect(new Set(NAME_WORDS.nouns).size).toBe(NAME_WORDS.nouns.length);
  });
});
