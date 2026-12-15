import { gameFinished, RecordConflict, useAccount, usePuzzleRecords } from "@akinozgen/account/client";
import { readJson, writeJson } from "@travelle/core";
import { ENDLESS_DECK, MAX_GUESSES, type Status, TILES, type VexleResult, type VexleVerdict } from "@vexle/data/client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { judge, judgeEndless } from "./api.ts";
import {
  countRound,
  deviceStats,
  emptyStats,
  ENDLESS_STATS_KEY,
  importedStats,
  movesOf,
  type Stats,
  STATS_KEY,
  statsFromRecords,
} from "./records.ts";

export { emptyStats, type Stats };

/** Day 1 of vexle. */
export const EPOCH = "2026-10-04";

const pad = (n: number): string => String(n).padStart(2, "0");

/** Today where the player is: the daily turns over at their midnight. */
export function localDate(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * The day to play. Before the first flag's local midnight, the first flag
 * itself: it has already begun somewhere east, so the server will serve it.
 */
export function playDate(now: Date = new Date()): string {
  const today = localDate(now);
  return today < EPOCH ? EPOCH : today;
}

/** Puzzle number for a local date; the epoch is #1. */
export function numberFor(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const [ey, em, ed] = EPOCH.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ey, em - 1, ed)) / 86_400_000) + 1;
}

interface SavedGame {
  /** Endless only: the deck being played, picked at random by this browser… */
  round?: number;
  /** …and the card in it. Absent on rounds saved before the decks. */
  index?: number;
  guesses: string[];
  /** The die has been rolled, so its tile is shown. */
  rolled?: boolean;
  /** Whether the saved verdict's tiles came back grey. */
  verdictHard?: boolean;
  /** Every guess so far was made with hard mode on, and it was never switched off. */
  hardAll: boolean;
  /** The server's word on exactly these guesses. */
  verdict?: VexleVerdict;
}

const GAME_PREFIX = "vexle:game:v1:";
const ENDLESS_KEY = "vexle:endless:v1";

/** A fresh endless round: 32 random bits, meaningless without the server's secret. */
function freshRound(): number {
  const bits = new Uint32Array(1);
  crypto.getRandomValues(bits);
  return bits[0];
}

export type Mode = "daily" | "endless";

/** Which endless round a saved game is, for counting it once. */
const roundKey = (game: SavedGame): number | string | null =>
  game.round === undefined ? null : game.index === undefined ? game.round : `${game.round}:${game.index}`;

/** Whether today's daily is over, read straight from storage. */
export function dailyFinished(date: string = playDate()): boolean {
  const saved = readJson<SavedGame>(`${GAME_PREFIX}${date}`);
  return !!saved?.verdict && saved.verdict.status !== "playing";
}
const HARD_KEY = "vexle:hard:v1";
const KEEP_GAMES = 14;

/** Old rounds carry their tiles; a fortnight of them is plenty. */
function prune(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(GAME_PREFIX)) keys.push(key);
    }
    keys.sort();
    for (const key of keys.slice(0, Math.max(0, keys.length - KEEP_GAMES))) {
      localStorage.removeItem(key);
    }
  } catch {
    // Storage blocked: nothing was saved, so nothing needs pruning.
  }
}

export interface Vexle {
  mode: Mode;
  date: string;
  number: number;
  /** Endless only: the round being played, as "deck:card". */
  round: number | string | null;
  guesses: string[];
  verdict: VexleVerdict | null;
  status: Status;
  /** A call is in flight; further guesses wait for it. */
  pending: boolean;
  /** The last call failed and its guess was not kept. */
  failed: boolean;
  hard: boolean;
  /** This round counts as played in hard mode. */
  hardAll: boolean;
  /** Guesses this round allows. */
  limit: number;
  /** The die is waiting to be rolled: its tile is held back until then. */
  needsRoll: boolean;
  roll: () => void;
  /** The record: the account's while someone is signed in, the browser's own otherwise. */
  stats: Stats;
  /** Signed in: how many of the record's rounds came from this device's record before the account. */
  imported: number;
  guess: (code: string) => "accepted" | "duplicate" | "busy";
  setHard: (hard: boolean) => void;
  retry: () => void;
  /** Endless only: deal a new flag. */
  next: () => void;
}

/**
 * One mode's round. The daily is the day's flag, kept per date; endless is
 * whatever round this browser last dealt itself, kept in one slot, with a
 * record of its own so practice never touches the daily streak.
 */
export function useVexle(mode: Mode = "daily", active = true): Vexle {
  const endless = mode === "endless";
  const [date] = useState(() => playDate());
  const number = numberFor(date);
  const key = endless ? ENDLESS_KEY : `${GAME_PREFIX}${date}`;
  const statsKey = endless ? ENDLESS_STATS_KEY : STATS_KEY;
  const [saved, setSaved] = useState<SavedGame>(() => {
    const stored = readJson<SavedGame>(key);
    if (stored) return stored;
    return endless ? { round: freshRound(), index: 0, guesses: [], hardAll: true } : { guesses: [], hardAll: true };
  });
  const [hard, setHardState] = useState<boolean>(() => readJson<boolean>(HARD_KEY) ?? false);
  const [stats, setStats] = useState<Stats>(() => ({ ...emptyStats, ...readJson<Stats>(statsKey) }));
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);
  const lastAttempt = useRef<{ next: SavedGame; hard: boolean } | null>(null);
  const savedRef = useRef(saved);
  savedRef.current = saved;
  const account = useAccount();
  const signedIn = account.status === "in";
  // While the account may be signed in, its record decides: answers skip the browser's cache.
  const maybeSignedIn = account.status !== "out";
  const records = usePuzzleRecords<VexleResult>("vexle", deviceStats);

  useEffect(prune, []);

  /**
   * Asks the server about `next`, and keeps it once it has answered. If the
   * account has the round further along (played on another device), the
   * page takes up the guesses on record instead and asks about those.
   */
  const submit = useCallback(
    (next: SavedGame, withHard: boolean, adopting = false): boolean => {
      if (inFlight.current) return false;
      inFlight.current = true;
      lastAttempt.current = { next, hard: withHard };
      setPending(true);
      setFailed(false);
      let adopted: SavedGame | null = null;
      (endless
        ? judgeEndless(next.round ?? 0, next.guesses, withHard, next.index, maybeSignedIn)
        : judge(date, next.guesses, withHard, maybeSignedIn)
      )
        .then((verdict) => {
          const stored = { ...next, verdict, verdictHard: withHard };
          savedRef.current = stored;
          setSaved(stored);
          writeJson(key, stored);
        })
        .catch((error: unknown) => {
          const moves = error instanceof RecordConflict && !adopting ? movesOf(error.moves) : null;
          if (!moves) {
            setFailed(true);
            return;
          }
          const { verdict: _, verdictHard: __, ...kept } = next;
          adopted = {
            ...kept,
            guesses: moves.g,
            hardAll: moves.g.length > 0 ? moves.hard : next.hardAll,
            rolled: next.rolled || moves.g.length > 0,
          };
          savedRef.current = adopted;
          setSaved(adopted);
          writeJson(key, adopted);
        })
        .finally(() => {
          inFlight.current = false;
          setPending(false);
          if (adopted) submitRef.current(adopted, withHard, true);
        });
      return true;
    },
    [date, key, endless, maybeSignedIn],
  );
  const submitRef = useRef(submit);
  submitRef.current = submit;

  // The round's opening state (the die's tile), or a verdict that never
  // arrived, is asked for once the round is on screen.
  useEffect(() => {
    if (active && saved.verdict?.results.length !== saved.guesses.length && !inFlight.current) {
      submit(saved, hard);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, saved.round, saved.index]);

  // Signed in, the round is asked about once with what this page has, so a
  // round played on to elsewhere (or finished there) is taken up here.
  const asked = useRef<string | null>(null);
  const asking = signedIn && active ? `${key}\u0000${saved.round}:${saved.index}\u0000${account.user?.tag}` : null;
  useEffect(() => {
    if (asking === null || pending || asked.current === asking) return;
    if (submit(savedRef.current, hard)) asked.current = asking;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asking, pending, submit]);

  // Verdicts saved before the die existed carry no rules: they were day 1's.
  const verdict =
    saved.verdict && saved.verdict.results.length === saved.guesses.length
      ? { ...saved.verdict, limit: saved.verdict.limit ?? 6, free: saved.verdict.free ?? 0 }
      : null;
  const status: Status = verdict?.status ?? "playing";

  // Count the round exactly once, when it ends. Another tab may have counted
  // a round since this one loaded, so the record is read afresh first.
  useEffect(() => {
    if (status === "playing") return;
    const stats = { ...emptyStats, ...readJson<Stats>(statsKey) };
    const counted = endless ? stats.lastRound === roundKey(saved) : stats.lastNumber === number;
    if (counted) {
      setStats(stats);
      return;
    }
    // A daily streak is consecutive days; an endless run is consecutive rounds solved.
    const round = { won: status === "won", guesses: saved.guesses.length, hard: saved.hardAll };
    const next = countRound(stats, round, endless, number, roundKey(saved));
    setStats(next);
    writeJson(statsKey, next);
  }, [status, number, saved.guesses.length, saved.hardAll, saved.round, saved.index, endless, statsKey]);

  // Signed in, a round that ends here is on the account's record by now: count it.
  const wasPlaying = useRef(false);
  const { refresh } = records;
  useEffect(() => {
    if (status === "playing") wasPlaying.current = true;
    else if (wasPlaying.current && signedIn) {
      wasPlaying.current = false;
      gameFinished();
      refresh();
    }
  }, [status, signedIn, refresh]);

  // Signed in, the record is the account's, counted from the server's verdicts;
  // until it arrives, nothing is shown rather than this browser's own.
  const kind = endless ? "endless" : "daily";
  const shown = useMemo(() => {
    if (records.status === "ready") return statsFromRecords(records.plays, records.imported, kind, EPOCH);
    return records.status === "loading" ? emptyStats : stats;
  }, [records.status, records.plays, records.imported, kind, stats]);
  const imported = records.status === "ready" ? (importedStats(records.imported, kind)?.played ?? 0) : 0;

  const guess = useCallback(
    (code: string) => {
      if (status !== "playing" || inFlight.current) return "busy" as const;
      if (saved.guesses.includes(code)) return "duplicate" as const;
      const guesses = [...saved.guesses, code];
      submit(
        { ...saved, guesses, hardAll: saved.guesses.length === 0 ? hard : saved.hardAll && hard },
        hard,
      );
      return "accepted" as const;
    },
    [status, saved, hard, submit],
  );

  const setHard = useCallback(
    (next: boolean) => {
      // Mid-round, a guess in flight would race the switch; it waits instead.
      // Before the first guess there is nothing to race.
      if (inFlight.current && saved.guesses.length > 0) return;
      setHardState(next);
      writeJson(HARD_KEY, next);
      // Switching off mid-round forfeits the mark.
      if (status === "playing" && saved.guesses.length > 0 && !next && saved.hardAll) {
        const updated = { ...saved, hardAll: false };
        setSaved(updated);
        writeJson(key, updated);
      }
    },
    [status, saved, key],
  );

  // Open tiles in the wrong colour for the switch (it was flipped since they
  // came back) are fetched again. Only while it is still a puzzle: the
  // finished flag is always shown in colour.
  useEffect(() => {
    if (!active || inFlight.current || status !== "playing" || !saved.verdict) return;
    const shown = saved.verdict.opened.length > 0;
    if (shown && (saved.verdictHard ?? false) !== hard) submit(saved, hard);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, hard, saved.verdict, status]);

  const retry = useCallback(() => {
    const last = lastAttempt.current;
    if (last) submit(last.next, last.hard);
  }, [submit]);

  const next = useCallback(() => {
    if (!endless || inFlight.current) return;
    // The next card of the deck; a spent deck (or a round from before the
    // decks) starts a new one.
    const card = saved.index === undefined ? ENDLESS_DECK : saved.index + 1;
    const fresh: SavedGame =
      card < ENDLESS_DECK
        ? { round: saved.round, index: card, guesses: [], hardAll: hard }
        : { round: freshRound(), index: 0, guesses: [], hardAll: hard };
    lastAttempt.current = null;
    setFailed(false);
    setSaved(fresh);
    writeJson(key, fresh);
    submit(fresh, hard);
  }, [endless, hard, key, submit, saved.round, saved.index]);

  const roll = useCallback(() => {
    setSaved((current) => {
      const next = { ...current, rolled: true };
      writeJson(key, next);
      return next;
    });
  }, [key]);

  // A round with guesses in it has had its die rolled, whatever was saved.
  const needsRoll =
    !!verdict && verdict.free > 0 && status === "playing" && saved.guesses.length === 0 && !saved.rolled;

  return {
    mode,
    date,
    number,
    round: endless ? roundKey(saved) : null,
    guesses: verdict ? saved.guesses : saved.guesses.slice(0, 0),
    verdict,
    status,
    pending,
    failed,
    hard,
    hardAll: saved.guesses.length > 0 ? saved.hardAll : hard,
    limit: verdict?.limit ?? MAX_GUESSES,
    needsRoll,
    roll,
    stats: shown,
    imported,
    guess,
    setHard,
    retry,
    next,
  };
}

/**
 * The text a player pastes: score, then the tiles — the die's, the ones
 * misses cost, and the ones never needed.
 */
export function shareText(
  number: number,
  verdict: VexleVerdict,
  guesses: number,
  hardTag: string | null,
): string {
  const won = verdict.status === "won";
  const misses = won ? guesses - 1 : guesses;
  const die = new Set(verdict.opened.slice(0, verdict.free));
  const spent = new Set(verdict.opened.slice(verdict.free, verdict.free + misses));
  const cells = Array.from({ length: TILES }, (_, i) => (die.has(i) ? "🎲" : spent.has(i) ? "🟥" : "🟩"));
  const head = `vexle #${number} ${won ? guesses : "X"}/${verdict.limit}${hardTag ? ` · ${hardTag}` : ""}`;
  return [head, cells.slice(0, 3).join(""), cells.slice(3).join(""), "akinozgen.com/games/vexle"].join("\n");
}
