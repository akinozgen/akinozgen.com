import { readJson, writeJson } from "@travelle/core";
import type { Imported, PlayRecord } from "@akinozgen/account";
import { LIMIT, type Mode, type Result } from "@ortak/data/client";

export interface Stats {
  played: number;
  wins: number[];
  streak: number;
  best: number;
  last: string;
}
const empty = (): Stats => ({ played: 0, wins: Array(LIMIT).fill(0), streak: 0, best: 0, last: "" });
const load = (s?: Stats | null) =>
  s &&
  Number.isInteger(s.played) &&
  Array.isArray(s.wins) &&
  (s.wins.length === 3 || s.wins.length === LIMIT) &&
  s.wins.every(Number.isInteger) &&
  Number.isInteger(s.streak) &&
  Number.isInteger(s.best) &&
  typeof s.last === "string"
    ? { ...s, wins: s.wins.concat(Array(LIMIT - s.wins.length).fill(0)) }
    : empty();

const key = (mode: Mode) => "ortak:stats:v1:" + mode;
export function localStats() {
  return { daily: load(readJson<Stats>(key("daily"))), endless: load(readJson<Stats>(key("endless"))) };
}

export function deviceStats() {
  const stats = localStats();
  return stats.daily.played || stats.endless.played ? stats : null;
}

export function count(s: Stats, puzzle: string, result: Result): Stats {
  const daily = puzzle.startsWith("d:");
  if (s.last === puzzle || (daily && puzzle < s.last)) return s;
  const continues = !daily || Date.parse(puzzle.slice(2)) - Date.parse(s.last.slice(2)) === 86400000;
  const streak = result.won ? (continues ? s.streak + 1 : 1) : 0;
  const wins = s.wins.slice();
  if (result.won) wins[result.guesses - 1]++;
  return { played: s.played + 1, wins, last: puzzle, streak, best: Math.max(streak, s.best) };
}

export function saveResult(mode: Mode, puzzle: string, result: Result) {
  const stats = count(localStats()[mode], puzzle, result);
  writeJson(key(mode), stats);
  return stats;
}

export function accountStats(plays: readonly PlayRecord<Result>[], imported: Imported | null) {
  const base = imported?.stats as Partial<Record<Mode, Stats>> | undefined;
  const stats = { daily: load(base?.daily), endless: load(base?.endless) };
  const ordered = [...plays].sort((a, b) => a.finishedAt - b.finishedAt);
  const days = ordered.filter((p) => p.puzzle.startsWith("d:")).sort((a, b) => a.puzzle.localeCompare(b.puzzle));
  for (const p of days) stats.daily = count(stats.daily, p.puzzle, p.result);
  for (const p of ordered) if (p.puzzle.startsWith("e:")) stats.endless = count(stats.endless, p.puzzle, p.result);
  return stats;
}
