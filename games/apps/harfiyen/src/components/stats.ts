import { type Table, type Level, placesOf, upper } from "@harfiyen/engine";
import { readJson, writeJson } from "@travelle/core";
import { useEffect, useState } from "react";

const STATS_KEY = "harfiyen:stats:v1";
/** How many finished games' seeds are kept, so one game is never counted twice. */
const SEEN = 40;
const RECENT = 12;

export interface Stats {
  played: number;
  won: number;
  drawn: number;
  /** The highest final score. */
  best: number;
  /** Every final score added up, for the average. */
  points: number;
  /** `jokers`: which letters of the word were jokers, by position. */
  bestMove: { score: number; word: string; jokers?: number[] } | null;
  bingos: number;
  levels: Record<Level, { played: number; won: number }>;
  /**
   * The last few games, oldest first. `bot`: the best of the others' scores.
   * `players` and `place` only for games of three or four; older saves lack `result`.
   */
  recent: { you: number; bot: number; level: Level; result?: "won" | "lost" | "draw"; players?: number; place?: number }[];
  seeds: string[];
}

export const emptyStats = (): Stats => ({
  played: 0,
  won: 0,
  drawn: 0,
  best: 0,
  points: 0,
  bestMove: null,
  bingos: 0,
  levels: { kolay: { played: 0, won: 0 }, orta: { played: 0, won: 0 }, zor: { played: 0, won: 0 } },
  recent: [],
  seeds: [],
});

export function readStats(): Stats {
  const saved = readJson<Partial<Stats>>(STATS_KEY);
  return saved ? { ...emptyStats(), ...saved } : emptyStats();
}

/**
 * A finished game folded into the record; a game already in it is left out.
 * Only a first place of one's own is a win; a shared first is a draw, any
 * other place a loss. In a game of three or four the place is kept as well.
 */
export function record(stats: Stats, game: Table, level: Level): Stats {
  if (!game.over || stats.seeds.includes(game.id)) return stats;
  const me = game.seat;
  const you = game.scores[me];
  const bot = Math.max(...game.scores.filter((_, seat) => seat !== me));
  const places = placesOf(game);
  const place = places[me];
  const won = place === 1 && game.over.winner === me;
  const drawn = place === 1 && !won;
  const players = game.scores.length;
  let bestMove = stats.bestMove;
  let bingos = stats.bingos;
  for (const turn of game.log) {
    if (turn.player !== me || turn.kind !== "play") continue;
    if (turn.bingo) bingos++;
    if (!bestMove || turn.score > bestMove.score) {
      bestMove = { score: turn.score, word: upper(turn.words[0] ?? ""), jokers: turn.jokers ?? [] };
    }
  }
  const levels = { ...stats.levels };
  levels[level] = { played: levels[level].played + 1, won: levels[level].won + (won ? 1 : 0) };
  return {
    played: stats.played + 1,
    won: stats.won + (won ? 1 : 0),
    drawn: stats.drawn + (drawn ? 1 : 0),
    best: Math.max(stats.best, you),
    points: stats.points + you,
    bestMove,
    bingos,
    levels,
    recent: [
      ...stats.recent,
      {
        you,
        bot,
        level,
        result: won ? ("won" as const) : drawn ? ("draw" as const) : ("lost" as const),
        ...(players > 2 ? { players, place } : {}),
      },
    ].slice(-RECENT),
    seeds: [...stats.seeds, game.id].slice(-SEEN),
  };
}

/** The record, kept up to date: a game is added the moment it ends, once. */
export function useStats(game: Table, level: Level): Stats {
  const [stats, setStats] = useState<Stats>(readStats);
  useEffect(() => {
    if (!game.over) return;
    // Read again rather than trust state: another tab may have counted this game already.
    const before = readStats();
    const after = record(before, game, level);
    if (after !== before) writeJson(STATS_KEY, after);
    setStats(after);
  }, [game, level]);
  return stats;
}
