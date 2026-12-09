import { decode } from "./alphabet.ts";
import { type Board, copyBoard, emptyBoard, JOKER, type Placement } from "./board.ts";
import type { Lexicon } from "./lexicon.ts";
import { type Problem, readPlay } from "./play.ts";
import { type Random, seeded, shuffle } from "./rng.ts";
import type { Rules } from "./score.ts";

/**
 * A whole game as plain data, moved on only by `apply`. Nothing in here
 * reads a clock or Math.random: two browsers that start from the same seed
 * and apply the same actions hold the same game, which is all a game between
 * two of them needs.
 */
export interface Game {
  seed: string;
  rules: Rules;
  board: Board;
  /** Tiles still in the bag, in the order they'll be drawn. */
  bag: number[];
  racks: number[][];
  scores: number[];
  /** Whose turn it is. */
  turn: number;
  /** Who went first. Saves from before this was kept started with player 0. */
  first?: number;
  log: Turn[];
  /** Passes and swaps in a row, by anyone. */
  idle: number;
  /**
   * Who has left, by seat. Only games of three or four keep it: there whoever
   * resigns drops out and the rest play on. Two-player games never have it.
   */
  out?: boolean[];
  over: Ending | null;
}

export type Turn =
  | {
      player: number;
      kind: "play";
      placements: Placement[];
      /** Every word made, the one along the line first. */
      words: string[];
      /** Which letters of the first word are jokers, by position. Older saves lack it. */
      jokers?: number[];
      score: number;
      bingo: boolean;
      star: boolean;
    }
  | { player: number; kind: "swap"; count: number }
  /** `forced`: the server did it for a player who wouldn't. */
  | { player: number; kind: "pass"; forced?: true }
  | { player: number; kind: "resign"; forced?: true };

export interface Ending {
  reason: "out" | "stuck" | "resign";
  /** Null for a draw, or a shared first place. */
  winner: number | null;
  /** What each player gained or lost for the tiles left on the racks. */
  leftovers: number[];
  /**
   * Each seat's place, from 1; a tie shares it, and whoever left comes after
   * everyone who stayed. Only games of three or four have it: `placesOf`
   * gives it for any game.
   */
  places?: number[];
}

export type Action =
  | { kind: "play"; placements: Placement[] }
  | { kind: "swap"; tiles: number[] }
  | { kind: "pass"; forced?: true }
  /**
   * In a game of three or four, resigning drops that player and the rest play
   * on — unless `final`, which ends the game for everyone (a game against the
   * computer is over once its one person gives up).
   */
  | { kind: "resign"; forced?: true; final?: true };

/** `out`: that seat has left the game. */
export type Refusal =
  | Problem
  | { kind: "over" }
  | { kind: "rack" }
  | { kind: "bag" }
  | { kind: "turn" }
  | { kind: "out" };

export type Outcome = { ok: true; game: Game; turn: Turn } | { ok: false; refusal: Refusal };

/** How many of each tile go in the bag: one count per letter index, then the jokers. */
export interface TileSet {
  counts: readonly number[];
  jokers: number;
}

/**
 * Rounds of passes and swaps in a row that end the game, once the bag is
 * nearly empty (two, with under twenty tiles left). However full the bag,
 * twice that many end it too, so a game can't idle forever. A round is one
 * turn for each player still in.
 */
export const IDLE_ROUNDS = 2;
export const IDLE_HARD_ROUNDS = 4;
export const IDLE_BAG = 20;
/** The same limits in turns, for two players. */
export const IDLE_LIMIT = IDLE_ROUNDS * 2;
export const IDLE_HARD_LIMIT = IDLE_HARD_ROUNDS * 2;
/** Swapping needs at least this many tiles in the bag. */
export const SWAP_BAG = 7;

const idleOver = (idle: number, bag: number, players: number): boolean =>
  (idle >= IDLE_ROUNDS * players && bag < IDLE_BAG) || idle >= IDLE_HARD_ROUNDS * players;

/**
 * Whether one more pass or swap would end the game, so a player can be told
 * before making it. `players`: how many are still in.
 */
export const nextIdleEnds = (idle: number, bagCount: number, players = 2): boolean => idleOver(idle + 1, bagCount, players);

/** The seats still in the game, in seat order. Works on a game or a table. */
export const activeSeats = (game: { scores: readonly number[]; out?: readonly boolean[] }): number[] =>
  game.scores.flatMap((_, seat) => (game.out?.[seat] ? [] : [seat]));

/** The next seat after `seat` that's still in; `seat` itself if nobody else is. */
function nextSeat(game: Pick<Game, "racks" | "out">, seat: number): number {
  const n = game.racks.length;
  for (let step = 1; step <= n; step++) {
    const at = (seat + step) % n;
    if (!game.out?.[at]) return at;
  }
  return seat;
}

/**
 * Each seat's place, from 1. Those still in rank by score, a tie sharing the
 * place; those who left come after them, whoever left later first. A
 * two-player game given up goes to the one who stayed, whatever the scores.
 */
export function placesOf(game: Pick<Game, "scores" | "log" | "out" | "over">): number[] {
  if (game.over?.places) return game.over.places;
  if (game.over?.reason === "resign" && !game.out && game.scores.length === 2) {
    return game.scores.map((_, seat) => (seat === game.over!.winner ? 1 : 2));
  }
  const places = game.scores.map(() => 0);
  const active = activeSeats(game);
  for (const seat of active) places[seat] = 1 + active.filter((other) => game.scores[other] > game.scores[seat]).length;
  const left = game.log.flatMap((turn) => (turn.kind === "resign" && game.out?.[turn.player] ? [turn.player] : []));
  left.reverse().forEach((seat, i) => (places[seat] = active.length + 1 + i));
  return places;
}

/** Two players, or three or four: those games keep who has left in `out`. */
export function newGame(seed: string, rules: Rules, tiles: TileSet, players = 2, first = 0): Game {
  const random: Random = seeded(`${seed}:bag`);
  const bag: number[] = [];
  tiles.counts.forEach((count, letter) => {
    for (let i = 0; i < count; i++) bag.push(letter);
  });
  for (let i = 0; i < tiles.jokers; i++) bag.push(JOKER);
  shuffle(bag, random);
  const racks = Array.from({ length: players }, () => bag.splice(0, rules.rackSize));
  return {
    seed,
    rules,
    board: emptyBoard(),
    bag,
    racks,
    scores: racks.map(() => 0),
    turn: first,
    first,
    log: [],
    idle: 0,
    ...(players > 2 ? { out: racks.map(() => false) } : {}),
    over: null,
  };
}

/** Takes `tiles` off `rack`, or null if it doesn't hold them. A placed joker comes off as a joker. */
function takeFrom(rack: readonly number[], tiles: readonly number[]): number[] | null {
  const left = [...rack];
  for (const tile of tiles) {
    const at = left.indexOf(tile);
    if (at === -1) return null;
    left.splice(at, 1);
  }
  return left;
}

const rackValue = (rack: readonly number[], rules: Rules): number =>
  rack.reduce((sum, tile) => sum + (tile === JOKER ? 0 : rules.values[tile]), 0);

/**
 * The game moved on by one action of `by`, the player whose turn it is
 * unless said otherwise: anyone still in may resign at any time, everything
 * else waits for its turn. The old game is left as it was.
 */
export function apply(game: Game, action: Action, lexicon: Lexicon, by: number = game.turn): Outcome {
  if (game.over) return { ok: false, refusal: { kind: "over" } };
  if (game.out?.[by]) return { ok: false, refusal: { kind: "out" } };
  if (by !== game.turn && action.kind !== "resign") return { ok: false, refusal: { kind: "turn" } };
  const player = by;
  const next: Game = {
    ...game,
    racks: game.racks.map((rack) => [...rack]),
    scores: [...game.scores],
    bag: [...game.bag],
    log: [...game.log],
  };
  let turn: Turn;

  switch (action.kind) {
    case "play": {
      const left = takeFrom(
        game.racks[player],
        action.placements.map((p) => (p.joker ? JOKER : p.letter)),
      );
      if (!left) return { ok: false, refusal: { kind: "rack" } };
      const reading = readPlay(game.board, action.placements, game.rules, lexicon);
      if (!reading.ok) return { ok: false, refusal: reading.problem };
      const { play } = reading;
      next.board = copyBoard(game.board);
      for (const p of action.placements) {
        next.board.cells[p.square] = p.letter;
        next.board.joker[p.square] = p.joker ? 1 : 0;
      }
      next.racks[player] = [...left, ...next.bag.splice(0, game.rules.rackSize - left.length)];
      next.scores[player] += play.score;
      next.idle = 0;
      turn = {
        player,
        kind: "play",
        placements: action.placements.map((p) => ({ ...p })),
        words: play.words.map((word) => decode(word.letters)),
        jokers: play.words[0].squares.flatMap((square, i) => (next.board.joker[square] ? [i] : [])),
        score: play.score,
        bingo: play.bingo,
        star: play.star,
      };
      break;
    }
    case "swap": {
      if (action.tiles.length === 0) return { ok: false, refusal: { kind: "nothing" } };
      if (game.bag.length < SWAP_BAG) return { ok: false, refusal: { kind: "bag" } };
      const left = takeFrom(game.racks[player], action.tiles);
      if (!left) return { ok: false, refusal: { kind: "rack" } };
      const drawn = next.bag.splice(0, action.tiles.length);
      // What goes back is mixed in by the game's own seed, so both sides agree on the order.
      next.bag = shuffle([...next.bag, ...action.tiles], seeded(`${game.seed}:swap:${game.log.length}`));
      next.racks[player] = [...left, ...drawn];
      next.idle = game.idle + 1;
      turn = { player, kind: "swap", count: action.tiles.length };
      break;
    }
    case "pass":
      next.idle = game.idle + 1;
      turn = { player, kind: "pass", ...(action.forced ? { forced: true as const } : {}) };
      break;
    case "resign":
      turn = { player, kind: "resign", ...(action.forced ? { forced: true as const } : {}) };
      if (game.out) {
        // Dropping out of a bigger game: the tiles go back in the bag, mixed by the seed.
        next.out = game.out.map((out, seat) => out || seat === player);
        next.bag = shuffle([...next.bag, ...game.racks[player]], seeded(`${game.seed}:leave:${game.log.length}`));
        next.racks[player] = [];
      }
      break;
  }

  next.log.push(turn);
  // Resigning out of turn leaves the turn where it was.
  next.turn = player === game.turn ? nextSeat(next, game.turn) : game.turn;
  next.over = ending(next, turn, action.kind === "resign" && action.final === true);
  return { ok: true, game: next, turn };
}

/** Whether that turn ended the game, and how the leftover tiles settle. */
function ending(game: Game, turn: Turn, final: boolean): Ending | null {
  const { rules } = game;
  const leftovers = game.racks.map(() => 0);
  const active = activeSeats(game);
  let reason: Ending["reason"];
  if (turn.kind === "resign" && (!game.out || final || active.length < 2)) {
    reason = "resign";
  } else if (turn.kind === "resign") {
    return null;
  } else if (turn.kind === "play" && game.bag.length === 0 && game.racks[turn.player].length === 0) {
    // Going out: everyone else loses what they hold, and the player who went out gains it.
    reason = "out";
    game.racks.forEach((rack, i) => {
      if (i === turn.player) return;
      const value = rackValue(rack, rules);
      leftovers[i] -= value;
      leftovers[turn.player] += value;
    });
  } else if ((turn.kind === "pass" || turn.kind === "swap") && idleOver(game.idle, game.bag.length, active.length)) {
    // Nobody can move: the scores stand as they are, leftover tiles and all.
    reason = "stuck";
  } else {
    return null;
  }
  leftovers.forEach((change, i) => (game.scores[i] += change));
  if (!game.out) {
    let winner: number | null;
    if (reason === "resign") {
      winner = game.racks.length === 2 ? 1 - turn.player : null;
    } else {
      const best = Math.max(...game.scores);
      const leaders = game.scores.flatMap((score, i) => (score === best ? [i] : []));
      winner = leaders.length === 1 ? leaders[0] : null;
    }
    return { reason, winner, leftovers };
  }
  // Three or four: whoever is still in ranks by score, the one left alone wins.
  const places = placesOf({ ...game, over: null });
  const firsts = places.flatMap((place, seat) => (place === 1 ? [seat] : []));
  return { reason, winner: firsts.length === 1 ? firsts[0] : null, leftovers, places };
}
