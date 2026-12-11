import { RATIO_MAX } from "@sizele/data/client";

/**
 * Ratios as people say them: "2.5 times", "12 times". A round always asks
 * how many of the smaller country fit in the bigger (see turn.ts), so a guess
 * is one or more; only what the map makes of a pair can fall below one, and
 * that reads as a decimal too: a fraction among decimals reads as a puzzle.
 */

/** The slider's ends: a guess is one or more, up to the server's limit. */
export const GUESS_MIN = 1;
export const GUESS_MAX = RATIO_MAX;

/** The value a guess reads as: whole numbers from ten up, one decimal below. */
export function nice(ratio: number): number {
  const r = Math.min(GUESS_MAX, Math.max(GUESS_MIN, ratio));
  return r >= 10 ? Math.round(r) : Math.round(r * 10) / 10;
}

/** "2,5", "12", or what the map makes of a pair below one, "0,89": the player's own number style, never a fraction. */
export function ratioText(ratio: number, language: string): string {
  if (ratio < 0.95) return new Intl.NumberFormat(language, { maximumSignificantDigits: 2 }).format(ratio);
  const value = ratio >= 10 ? Math.round(ratio) : Math.max(1, Math.round(ratio * 10) / 10);
  return new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(value);
}

/** The steps − and + walk along: round numbers a person would pick. */
const LADDER = [1, 1.1, 1.2, 1.3, 1.5, 1.7, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 50];

export function step(ratio: number, direction: 1 | -1): number {
  if (direction > 0) return LADDER.find((value) => value > ratio * 1.001) ?? GUESS_MAX;
  return [...LADDER].reverse().find((value) => value < ratio / 1.001) ?? GUESS_MIN;
}
