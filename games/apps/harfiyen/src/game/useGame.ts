import {
  type Action,
  apply,
  type BoardKind,
  chooseMove,
  freshSeed,
  type Game,
  type Level,
  loadGame,
  makeRules,
  newGame,
  type Refusal,
  saveGame,
  TILE_SET,
  viewOf,
} from "@harfiyen/engine";
import { readJson, writeJson } from "@travelle/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { botWords, type Lexicons } from "./lexicons.ts";
import { type PlayApi, useHand } from "./useHand.ts";

export type { Draft } from "./useHand.ts";

export const HUMAN = 0;
/** The first computer's seat; with more of them, the rest follow. */
export const BOT = 1;
/** Computers at the table, at most. */
export const MAX_BOTS = 3;
/** How long each computer takes over its move, so each word can be seen arriving. */
export const BOT_DELAY = 650;

const SAVE_KEY = "harfiyen:game:v1";
const LEVEL_KEY = "harfiyen:level:v1";
const BOARD_KEY = "harfiyen:board:v1";
const BOTS_KEY = "harfiyen:bots:v1";

interface Saved {
  game: string;
  level: Level;
  view: number[];
}

/** A new game against `bots` computers; the very first one the player starts, after that the seat after whoever started the last. */
function startGame(kind: BoardKind, bots = 1, first: number = HUMAN): Game {
  const seed = freshSeed();
  return newGame(seed, makeRules(seed, kind), TILE_SET, bots + 1, first);
}

const clampBots = (n: unknown): number => (typeof n === "number" && n >= 1 && n <= MAX_BOTS ? Math.floor(n) : 1);

function restore(): Saved | null {
  const saved = readJson<Saved>(SAVE_KEY);
  if (!saved) return null;
  const game = loadGame(saved.game);
  return game ? saved : null;
}

/**
 * A game against one to three computers, kept in this browser. The player is
 * seat 0; the computers take their turns one after another, each a beat
 * apart. Saves from before there could be more than one hold a game of two.
 */
export function useGame(lexicons: Lexicons | null) {
  const [saved] = useState(restore);
  const [level, setLevel] = useState<Level>(() => saved?.level ?? readJson<Level>(LEVEL_KEY) ?? "kolay");
  /** The board kind new games get: the fixed one, or a fresh one each game. */
  const [boardKind, setBoardKind] = useState<BoardKind>(() => readJson<BoardKind>(BOARD_KEY) ?? "klasik");
  const [game, setGame] = useState<Game>(() =>
    saved ? loadGame(saved.game)! : startGame(boardKind, clampBots(readJson<number>(BOTS_KEY))),
  );
  /** Computers in this game; new games get as many unless told otherwise. */
  const bots = game.racks.length - 1;
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [thinking, setThinking] = useState(false);

  const table = useMemo(() => viewOf(game, HUMAN), [game]);
  const yourTurn = game.turn === HUMAN && !game.over;
  const hand = useHand(table.rack, table.board, table.rules, lexicons?.full ?? null, !game.over, saved?.view);

  useEffect(() => {
    writeJson(SAVE_KEY, { game: saveGame(game), level, view: hand.view } satisfies Saved);
  }, [game, level, hand.view]);

  // Moving tiles about clears the last complaint.
  useEffect(() => setRefusal(null), [hand.draft]);

  const timer = useRef<number | undefined>(undefined);

  const run = useCallback(
    (action: Action) => {
      if (!lexicons) return;
      const outcome = apply(game, action, lexicons.full, HUMAN);
      if (!outcome.ok) {
        setRefusal(outcome.refusal);
        return;
      }
      setRefusal(null);
      setGame(outcome.game);
    },
    [game, lexicons],
  );

  // Each computer moves a beat after the one before, so its word can be seen arriving.
  useEffect(() => {
    if (!lexicons || game.over || game.turn === HUMAN) return;
    setThinking(true);
    timer.current = window.setTimeout(() => {
      const words = botWords(lexicons, level);
      const outcome = apply(game, chooseMove(game, words, level), words);
      // Its words come from the same list it's checked against, so this can't fail short of a bug; it passes then.
      const settled = outcome.ok ? outcome : apply(game, { kind: "pass" }, words);
      setThinking(false);
      if (settled.ok) setGame(settled.game);
    }, BOT_DELAY);
    return () => {
      window.clearTimeout(timer.current);
      setThinking(false);
    };
  }, [game, lexicons, level]);

  const submit = useCallback(() => {
    if (yourTurn) run({ kind: "play", placements: hand.placements });
  }, [yourTurn, run, hand.placements]);

  const swap = useCallback(
    (slots: number[]) => {
      if (yourTurn) run({ kind: "swap", tiles: slots.map((slot) => hand.view[slot]) });
    },
    [yourTurn, run, hand.view],
  );

  const pass = useCallback(() => {
    if (yourTurn) run({ kind: "pass" });
  }, [yourTurn, run]);

  /**
   * Resigning works on any turn: a computer's move, if it's thinking, never
   * lands. With the one person gone the game is over, however many computers are left.
   */
  const resign = useCallback(() => {
    if (game.over) return;
    window.clearTimeout(timer.current);
    run({ kind: "resign", final: true });
  }, [game.over, run]);

  const restart = useCallback(
    (next: Level, kind: BoardKind = boardKind, count: number = bots) => {
      window.clearTimeout(timer.current);
      const seats = clampBots(count) + 1;
      // Going first passes round the table; a change in size starts it from whoever is next in the new one.
      const fresh = startGame(kind, seats - 1, ((game.first ?? HUMAN) + 1) % seats);
      writeJson(LEVEL_KEY, next);
      writeJson(BOARD_KEY, kind);
      writeJson(BOTS_KEY, seats - 1);
      setBoardKind(kind);
      setLevel(next);
      setGame(fresh);
      setRefusal(null);
    },
    [boardKind, bots, game.first],
  );

  const api: PlayApi = { ...hand, table, refusal, yourTurn, busy: thinking, submit, swap, pass, resign };
  return { ...api, game, level, boardKind, bots, thinking, restart };
}

export type GameApi = ReturnType<typeof useGame>;
