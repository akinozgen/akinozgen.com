import questions from "../data/questions.json" with { type: "json" };
import aids from "../data/hints.json" with { type: "json" };
import { dailyPuzzle, isPrefix, type PlayRules, type Reply, roundNumber, sameJson } from "../../core/src/record.ts";
import { AIDS, EPOCH, LIMIT, normalize, originalClues, PASS, type Result, type Verdict } from "./client.ts";

const { daily, extra } = questions;
const endless = [...daily, ...extra];
const phrases = new Set(endless.flatMap((q) => q.clues.map((c) => normalize(q.answer) + " " + c)));

function dailyFor(date: string, now: Date) {
  const time = Date.parse(date);
  const latest = new Date(now.getTime() + 14 * 3600_000).toISOString().slice(0, 10);
  if (
    !dailyPuzzle(date) ||
    !Number.isFinite(time) ||
    date < EPOCH ||
    date > latest ||
    new Date(time).toISOString().slice(0, 10) !== date
  )
    return null;
  return daily[((time - Date.parse(EPOCH)) / 86400_000) % daily.length];
}

const reply = (status: number, body: unknown): Reply => ({ status, body, cache: "no-store" });

/** Help for a player who is stuck. `card` is the newest open card, counted from zero. */
function helpFor(answer: string, card: number) {
  const [topic, hint] = (aids as Record<string, string[]>)[answer] ?? [];
  const letters = Array.from(answer.normalize("NFC"));
  const shown = (i: number) =>
    (card >= AIDS.first && i === 0) || (card >= AIDS.last && letters.length > 2 && i === letters.length - 1);
  return {
    letters: letters.map((letter, i) => (shown(i) ? letter : "")),
    ...(topic && card >= AIDS.topic ? { topic } : {}),
    ...(hint && card >= AIDS.hint ? { hint } : {}),
  };
}

/** An endless deal skips today's solution. Once dealt, its id survives midnight. */
export function handleOrtak(
  query: URLSearchParams,
  words: ReadonlySet<string>,
  now = new Date(),
  finished = false,
): Reply {
  const day = dailyFor(query.get("d") ?? "", now);
  const moves = query.getAll("g");
  let round = roundNumber(query.get("e"));
  if (query.has("deal")) {
    round = roundNumber(query.get("deal"));
    if (round === null || !day || moves.length || query.has("e")) return reply(400, { error: "round" });
    while (endless[round % endless.length].answer === day.answer) round = (round + 1) >>> 0;
  } else if (query.has("e") && (round === null || query.has("d"))) return reply(400, { error: "round" });
  const puzzle = round === null ? day : endless[round % endless.length];
  if (!puzzle) return reply(400, { error: "date" });
  if (moves.length > LIMIT) return reply(400, { error: "moves" });

  const answer = normalize(puzzle.answer);
  const seen = new Set<string>();
  let won = false,
    fits = false;
  for (const [i, guess] of moves.entries()) {
    if (won) return reply(400, { error: "finished" });
    if (guess === PASS) {
      if (i === LIMIT - 1) return reply(400, { error: "pass" });
      fits = false;
      continue;
    }
    const word = normalize(guess);
    if (!words.has(word) || word.length < 2 || guess.length > 15) return reply(422, { error: "unknown" });
    if (seen.has(word)) return reply(422, { error: "repeat" });
    seen.add(word);
    won = word === answer;
    fits = puzzle.clues.slice(0, i + 1).every((c) => phrases.has(word + " " + c));
  }
  // Only the account store can confirm a finished three-move loss from the original rules.
  const archived = finished && !won && moves.length === 3;
  const over = won || archived || moves.length === LIMIT;
  return reply(200, {
    round,
    status: won ? "won" : over ? "lost" : "playing",
    clues: archived ? originalClues(puzzle.clues) : puzzle.clues.slice(0, over ? LIMIT : moves.length + 1),
    ...helpFor(puzzle.answer, over ? LIMIT - 1 : moves.length),
    ...(over ? { answer: puzzle.answer } : {}),
    fits,
  } satisfies Verdict);
}

export function ortakRules(query: URLSearchParams): PlayRules<string[], Result> | null {
  if (query.has("deal")) return null;
  const round = roundNumber(query.get("e"));
  const puzzle = query.has("e") ? (round === null ? null : "e:" + round) : dailyPuzzle(query.get("d"));
  if (!puzzle) return null;
  return {
    puzzle,
    moves: query.getAll("g"),
    extend: (stored, next) => (!stored || isPrefix(stored, next) ? next : null),
    same: sameJson,
    replay: (moves) => {
      const replay = new URLSearchParams(query);
      replay.delete("g");
      for (const word of moves) replay.append("g", word);
      return replay;
    },
    result: (body, moves) => {
      const { status } = body as Verdict;
      return status === "playing" ? null : { won: status === "won", guesses: moves.length };
    },
  };
}
