import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { LIMIT, originalClues } from "../src/client.ts";
import { decode, encode, lower } from "../../harfiyen/src/alphabet.ts";

const data = (file) => new URL("../data/" + file, import.meta.url);
const words = new URL("../../harfiyen/data/kelimeler.txt", import.meta.url);
const allowed = new Set(readFileSync(words, "utf8").trim().split(/\r?\n/));

/** Keep Turkish spelling in the data. Use Harfiyen's alphabet for comparisons only. */
export function key(text) {
  return text
    .normalize("NFC")
    .trim()
    .split(/\s+/)
    .map((word) => {
      const letters = encode(word);
      if (!letters?.length) throw new Error("Geçersiz ifade: " + text);
      return decode(letters);
    })
    .join(" ");
}

function validate(answer, slots) {
  const word = key(answer);
  if (!allowed.has(word) || lower(answer) !== answer || answer.trim() !== answer) {
    throw new Error("Sözlükte olmayan veya hatalı yazılan cevap: " + answer);
  }
  if (!Array.isArray(slots) || slots.length !== LIMIT || slots.some((s) => !Array.isArray(s) || !s.length)) {
    throw new Error(answer + ` için ${LIMIT} dolu ipucu grubu gerekli`);
  }
  const seen = new Set();
  for (const clue of slots.flat()) {
    const id = key(clue);
    if (
      lower(clue) !== clue ||
      clue.trim().replace(/\s+/g, " ") !== clue ||
      id.split(" ").some((part) => part.startsWith(word))
    ) {
      throw new Error("Geçersiz veya cevabı içeren ipucu: " + answer + " / " + clue);
    }
    if (allowed.has(word + id)) throw new Error("Bitişik yazımı kontrol et: " + answer + " " + clue);
    if (seen.has(id)) throw new Error("Tekrarlı ipucu: " + answer + " / " + clue);
    seen.add(id);
  }
  return word;
}

// Sort by content first, then skip recent repeats. Keep order reproducible across builds.
function order(questions, previous = []) {
  // The original three clues identify the puzzle. Adding cards must keep daily dates and endless IDs stable.
  const items = questions.map((q) => {
    const identity = { answer: q.answer, clues: originalClues(q.clues) };
    return [createHash("sha256").update(JSON.stringify(identity)).digest("hex"), q];
  });
  items.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const pending = items.map(([, q]) => q);
  const result = previous.slice(-12);
  const start = result.length;
  while (pending.length) {
    const answers = new Set(result.slice(-12).map((q) => q.answer));
    const clues = new Set(result.slice(-6).flatMap((q) => q.clues));
    const index = pending.findIndex((q) => !answers.has(q.answer) && q.clues.every((c) => !clues.has(c)));
    result.push(...pending.splice(index === -1 ? 0 : index, 1));
  }
  return result.slice(start);
}

export function build(dict, reference = []) {
  const matches = new Map();
  const answers = new Set();
  for (const [answer, slots] of Object.entries(dict)) {
    const word = validate(answer, slots);
    if (answers.has(word)) throw new Error("Tekrarlı cevap: " + word);
    answers.add(word);
    for (const clue of slots.flat()) {
      const id = key(clue);
      if (!matches.has(id)) matches.set(id, new Set());
      matches.get(id).add(word);
    }
  }

  // An outside dictionary can reject ambiguous sets, never introduce new clues.
  for (const phrase of reference) {
    if (!/^[\p{L}]+( [\p{L}]+)+$/u.test(phrase)) continue;
    const [first, ...rest] = lower(phrase).replaceAll("â", "a").replaceAll("î", "i").replaceAll("û", "u").split(" ");
    matches.get(rest.join(" "))?.add(first);
  }

  const daily = [],
    extra = [];
  for (const [answer, slots] of Object.entries(dict)) {
    const word = key(answer);
    const combinations = slots.reduce((rows, slot) => rows.flatMap((row) => slot.map((clue) => [...row, clue])), [[]]);
    for (const [i, clues] of combinations.entries()) {
      const [first, ...others] = clues.map((clue) => matches.get(key(clue)));
      for (const other of first) {
        if (other !== word && others.every((set) => set.has(other))) {
          throw new Error(`Birden fazla cevap: ${answer}, ${other} → ${clues.join(" / ")}`);
        }
      }
      (i === 0 ? daily : extra).push({ answer, clues });
    }
  }
  const days = order(daily);
  return { daily: days, extra: order(extra, days) };
}

export function serialize({ daily, extra }) {
  const lines = (rows) => rows.map((q) => "    " + JSON.stringify(q)).join(",\n");
  return `{\n  "daily": [\n${lines(daily)}\n  ],\n  "extra": [\n${lines(extra)}\n  ]\n}\n`;
}

if (import.meta.main) {
  const dict = JSON.parse(readFileSync(data("dict.json"), "utf8"));
  const reference = process.argv.includes("--gts")
    ? JSON.parse(readFileSync(0, "utf8")).flatMap((row) => [row.madde, ...(row.atasozu ?? []).map((a) => a.madde)])
    : [];
  const pool = build(dict, reference);
  writeFileSync(data("questions.json"), serialize(pool));
  console.log(
    `${pool.daily.length} günlük, ${pool.extra.length} ek, toplam ${pool.daily.length + pool.extra.length} soru.`,
  );
}
