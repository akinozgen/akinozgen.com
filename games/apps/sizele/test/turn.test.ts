import type { Result, RoundInfo, Shape } from "@sizele/data/client";
import { describe, expect, it } from "vitest";
import countries from "../../../packages/sizele/data/countries.json" with { type: "json" };
import { areaOf, asAsked, guessForServer, isTurned, resultAsAsked } from "../src/game/turn.ts";

interface Country {
  id: string;
  area: number;
  rings: number[][];
  centroid: [number, number];
}

const ALL = countries as unknown as Country[];
const shape = (country: Country): Shape => ({ id: country.id, rings: country.rings, centroid: country.centroid });

describe("turning rounds", () => {
  it("measures every country within a few per cent of the server's own area", () => {
    for (const country of ALL) {
      expect(Math.abs(areaOf(shape(country)) / country.area - 1), country.id).toBeLessThan(0.06);
    }
  });

  it("always knows which of two countries is bigger when a round could deal them", () => {
    // The server never deals a pair closer than 4 to 5.
    for (const a of ALL) {
      for (const b of ALL) {
        const ratio = a.area / b.area;
        if (ratio > 0.8 && ratio < 1.25) continue;
        expect(areaOf(shape(a)) < areaOf(shape(b)), `${a.id}/${b.id}`).toBe(ratio < 1);
      }
    }
  });

  it("asks the bigger country as the target, and turns guesses and results with it", () => {
    const big = ALL.reduce((a, b) => (a.area > b.area ? a : b));
    const small = ALL.find((country) => country.area < big.area / 10)!;
    const dealt: RoundInfo = { unit: shape(big), target: shape(small) };
    expect(isTurned(dealt)).toBe(true);
    expect(asAsked(dealt).target.id).toBe(big.id);
    expect(guessForServer(4, dealt)).toBe(0.25);

    const judged: Result = { unit: big.id, target: small.id, guess: 0.25, ratio: 0.2, apparent: 0.1, score: 61, areas: [10, 50] };
    expect(resultAsAsked(judged, dealt)).toEqual({ unit: small.id, target: big.id, guess: 4, ratio: 5, apparent: 10, score: 61, areas: [50, 10] });
    // A round asked the server's way stays as it was.
    const straight: RoundInfo = { unit: shape(small), target: shape(big) };
    expect(asAsked(straight)).toBe(straight);
    expect(guessForServer(4, straight)).toBe(4);
  });
});
