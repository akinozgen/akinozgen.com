import { decode, encode, upper } from "../../harfiyen/src/alphabet.ts";

export const EPOCH = "2026-12-15";
export const PASS = "-";
export const LIMIT = 5;
/** Original three clues, used for stable puzzle IDs and archived plays. */
export function originalClues(clues: string[]) {
  return [clues[1], clues[3], clues[4]];
}

/** Which card opens each extra aid. Cards are counted from zero. Boxes for every letter come with the first. */
export const AIDS = { topic: 1, first: 2, hint: 3, last: 4 } as const;

export type Mode = "daily" | "endless";
export type Verdict = {
  round: number | null;
  clues: string[];
  status: "playing" | "won" | "lost";
  /** Only after the round is over. */
  answer?: string;
  /** One box per letter of the answer. Only the letters the round has opened are filled in. */
  letters?: string[];
  /** A broad subject, from the second card on. */
  topic?: string;
  /** A short description of the answer, from the fourth card on. */
  hint?: string;
  /** The submitted word completed the clues visible at the time. */
  fits: boolean;
};
export type Result = { won: boolean; guesses: number };
export function normalize(word: string): string {
  const letters = encode(word.trim().normalize("NFC"));
  return letters ? decode(letters) : "";
}
export { upper };
