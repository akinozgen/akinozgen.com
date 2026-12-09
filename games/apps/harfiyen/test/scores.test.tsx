import { makeRules, newGame, type Table, TILE_SET, type Turn, viewOf } from "@harfiyen/engine";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { botPlayers, onlinePlayers, PlayersProvider, shortNames } from "../src/components/players.tsx";
import { ScoreChart, spreadLabels } from "../src/components/ScoreChart.tsx";
import { leadOf, runningTotals, Scoreboard } from "../src/components/Scores.tsx";
import { emptyStats, readStats, record } from "../src/components/stats.ts";

const play = (player: number, score: number): Turn => ({
  player,
  kind: "play",
  placements: [],
  words: ["ev"],
  score,
  bingo: false,
  star: false,
});

/** A table of `players` with this log played out, scores to match. */
function table(players: number, log: Turn[], seed = "scores-test"): Table {
  const game = newGame(seed, makeRules(seed), TILE_SET, players);
  game.log = log;
  for (const turn of log) if (turn.kind === "play") game.scores[turn.player] += turn.score;
  return viewOf(game, 0);
}

describe("running totals", () => {
  it("keeps one total a seat, turn by turn", () => {
    const game = table(4, [play(0, 10), play(1, 7), { player: 2, kind: "pass" }, play(3, 4), play(0, 5)]);
    expect(runningTotals(game)).toEqual([
      [0, 0, 0, 0],
      [10, 0, 0, 0],
      [10, 7, 0, 0],
      [10, 7, 0, 0],
      [10, 7, 0, 4],
      [15, 7, 0, 4],
    ]);
  });

  it("ends on the scores after the leftovers, when they moved anything", () => {
    const game = table(3, [play(0, 10), play(1, 7), play(2, 3)]);
    game.scores = [14, 5, 1];
    game.over = { reason: "out", winner: 0, leftovers: [4, -2, -2], places: [1, 2, 3] };
    const totals = runningTotals(game);
    expect(totals).toHaveLength(5);
    expect(totals[4]).toEqual([14, 5, 1]);
  });

  it("is the same for two players as it always was", () => {
    const game = table(2, [play(1, 8), play(0, 12)]);
    expect(runningTotals(game)).toEqual([
      [0, 0],
      [0, 8],
      [12, 8],
    ]);
  });
});

describe("the lead", () => {
  it("is measured against the best of the others", () => {
    expect(leadOf([30, 12, 45, 20], 0)).toBe(-15);
    expect(leadOf([50, 12, 45, 20], 0)).toBe(5);
    expect(leadOf([10, 20], 1)).toBe(10);
  });
});

describe("the chart's end labels", () => {
  it("never sit on each other, and keep their order", () => {
    const placed = spreadLabels([50, 52, 49, 100], 12, 0, 150);
    const sorted = [...placed].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeGreaterThanOrEqual(12);
    expect(placed[2]).toBeLessThan(placed[0]);
    expect(placed[0]).toBeLessThan(placed[1]);
    expect(placed[3]).toBe(100);
  });

  it("stay inside the chart when bunched at the bottom", () => {
    const placed = spreadLabels([148, 149, 150], 12, 0, 150);
    expect(Math.max(...placed)).toBeLessThanOrEqual(150);
    expect(Math.min(...placed)).toBeGreaterThanOrEqual(0);
  });
});

describe("the chart at a table", () => {
  it("labels each line's end in its own colour, the higher above, each joined to its own dot", () => {
    const game = table(4, [play(0, 113), play(1, 170), play(2, 128), play(3, 114)]);
    const { container } = render(
      <PlayersProvider value={botPlayers(3)}>
        <ScoreChart game={game} />
      </PlayersProvider>,
    );
    const label = (seat: number) => container.querySelector<SVGTextElement>(`.chart__value[data-seat="${seat}"]`)!;
    expect(label(0).textContent).toBe("113");
    expect(label(0).classList.contains("chart__value--you")).toBe(true);
    expect(label(3).textContent).toBe("114");
    expect(label(3).classList.contains("chart__value--fourth")).toBe(true);
    // 114 sits above 113, though their dots almost touch.
    expect(Number(label(3).getAttribute("y"))).toBeLessThan(Number(label(0).getAttribute("y")) - 8);
    // The player's leader runs from their dot to their own label.
    const leader = container.querySelector(".chart__leader--you")!.getAttribute("d")!;
    const end = Number(leader.split(" ").at(-1));
    expect(Math.abs(end + 4 - Number(label(0).getAttribute("y")))).toBeLessThan(0.2);
  });
});

describe("the strip on a phone", () => {
  it("at a table, the computer's chip keeps its points to itself while it thinks: no dots on them", () => {
    const game = { ...table(4, [play(0, 120), play(1, 113)]), turn: 1 };
    const { container } = render(
      <PlayersProvider value={botPlayers(3)}>
        <Scoreboard game={game} thinking compact />
      </PlayersProvider>,
    );
    expect(container.querySelector(".score.is-turn")?.textContent).toContain("113");
    expect(container.querySelector(".score .dots")).toBeNull();
  });

  it("two players keep the dots beside the computer", () => {
    const game = { ...table(2, [play(0, 12)]), turn: 1 };
    const { container } = render(
      <PlayersProvider value={botPlayers(1)}>
        <Scoreboard game={game} thinking compact />
      </PlayersProvider>,
    );
    expect(container.querySelector(".score.is-turn .dots")).not.toBeNull();
  });
});

describe("short names on a phone's chips", () => {
  it("a default name goes by its animal, whole up to six letters, a longer word cut", () => {
    expect(shortNames(["Neşeli Kirpi #4821", "Uykucu Baykuş #1203", "Hünerli Kaplumbağa #0042"])).toEqual(["Kirpi", "Baykuş", "Kaplu."]);
  });

  it("a name of one's own goes by its first word", () => {
    expect(shortNames(["Hakan #0001", "Bulut Han #0002", "Ayşe Teyze #0003"])).toEqual(["Hakan", "Bulut", "Ayşe"]);
  });

  it("never gives two the same: the other word, then the number", () => {
    expect(shortNames(["Neşeli Kirpi #4821", "Sakin Kirpi #0007", "Uykucu Baykuş #1203"])).toEqual(["Neşeli", "Sakin", "Baykuş"]);
    expect(shortNames(["Neşeli Kirpi #4821", "Neşeli Kirpi #0007", "Uykucu Baykuş #1203"])).toEqual(["Kir21", "Kir07", "Baykuş"]);
  });

  it("two players keep \"Rakip\"", () => {
    const players = onlinePlayers(0, ["Sakin Köpek", "Neşeli Kirpi"], undefined, ["Sakin Köpek #0007", "Neşeli Kirpi #4821"]);
    expect(players.short(1)).toBe("Rakip");
    const table = onlinePlayers(0, ["Sakin Köpek", "Neşeli Kirpi", "Neşeli Kirpi"], undefined, ["Sakin Köpek #0007", "Neşeli Kirpi #4821", "Neşeli Kirpi #0009"]);
    expect([table.short(0), table.short(1), table.short(2)]).toEqual(["Sen", "Kir21", "Kir09"]);
  });
});

describe("seats and colours", () => {
  it("numbers the computers when there's more than one", () => {
    const players = botPlayers(3);
    expect(players.others).toEqual([1, 2, 3]);
    expect([0, 1, 2, 3].map(players.name)).toEqual(["Sen", "Bilgisayar 1", "Bilgisayar 2", "Bilgisayar 3"]);
    expect([0, 1, 2, 3].map(players.tone)).toEqual(["you", "bot", "third", "fourth"]);
    expect(botPlayers(1).name(1)).toBe("Bilgisayar");
  });

  it("gives an online player's others the colours round the table from their seat", () => {
    const players = onlinePlayers(2, ["Ayşe", "Mehmet", "Can", "Zeynep"]);
    expect(players.others).toEqual([3, 0, 1]);
    expect([0, 1, 2, 3].map(players.tone)).toEqual(["third", "fourth", "you", "bot"]);
    expect(onlinePlayers(1, ["Ayşe", "Can"]).others).toEqual([0]);
    expect(onlinePlayers(1, ["Ayşe", "Can"]).short(0)).toBe("Rakip");
  });
});

describe("the record", () => {
  it("reads one kept before tables of three and four", () => {
    localStorage.setItem(
      "harfiyen:stats:v1",
      JSON.stringify({
        played: 3,
        won: 2,
        drawn: 0,
        best: 310,
        points: 800,
        bestMove: { score: 64, word: "KALEM" },
        bingos: 1,
        levels: { kolay: { played: 3, won: 2 }, orta: { played: 0, won: 0 }, zor: { played: 0, won: 0 } },
        recent: [
          { you: 300, bot: 250, level: "kolay" },
          { you: 200, bot: 260, level: "kolay", result: "lost" },
        ],
        seeds: ["a", "b", "c"],
      }),
    );
    const stats = readStats();
    expect(stats.played).toBe(3);
    expect(stats.recent).toHaveLength(2);
    // A game of four goes on top of it.
    const game = table(4, [play(0, 30), play(1, 12), play(2, 45), play(3, 20)], "record-four");
    game.over = { reason: "stuck", winner: 2, leftovers: [0, 0, 0, 0], places: [2, 4, 1, 3] };
    const after = record(stats, game, "kolay");
    expect(after).toMatchObject({ played: 4, won: 2, drawn: 0 });
    expect(after.recent[2]).toEqual({ you: 30, bot: 45, level: "kolay", result: "lost", players: 4, place: 2 });
  });

  it("counts only a first place of one's own as a win, a shared one as a draw", () => {
    const won = table(3, [play(0, 30), play(1, 12)], "record-won");
    won.over = { reason: "stuck", winner: 0, leftovers: [0, 0, 0], places: [1, 2, 3] };
    expect(record(emptyStats(), won, "zor")).toMatchObject({ won: 1, drawn: 0 });
    const shared = table(3, [play(0, 30), play(1, 30)], "record-shared");
    shared.over = { reason: "stuck", winner: null, leftovers: [0, 0, 0], places: [1, 1, 3] };
    expect(record(emptyStats(), shared, "zor")).toMatchObject({ won: 0, drawn: 1 });
    const two = table(2, [play(0, 10), play(1, 30)], "record-two");
    two.over = { reason: "stuck", winner: 1, leftovers: [0, 0] };
    const after = record(emptyStats(), two, "zor");
    expect(after.recent[0]).toEqual({ you: 10, bot: 30, level: "zor", result: "lost" });
  });
});
