import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleOrtak, ortakRules } from "../src/server.ts";
import { EPOCH, normalize } from "../src/client.ts";
import { judgeRecorded } from "../../core/src/record.ts";
import questions from "../data/questions.json" with { type: "json" };
import aids from "../data/hints.json" with { type: "json" };

const words = new Set(
  readFileSync(new URL("../../harfiyen/data/kelimeler.txt", import.meta.url), "utf8")
    .trim()
    .split(/\r?\n/),
);
const query = (...moves) => {
  const q = new URLSearchParams({ d: EPOCH });
  for (const m of moves) q.append("g", m);
  return q;
};
const judge = (q, finished) => handleOrtak(q, words, new Date(EPOCH), finished);
const ask = (...moves) => judge(query(...moves));

test("only earned clues are sent, and each wrong turn opens one more aid", () => {
  const clues = ["dönemi", "havası", "şenliği", "yorgunluğu", "temizliği"];
  const misses = ["seçim", "dağ", "gül", "elma", "çay"];
  const [topic, hint] = aids.bahar;
  const steps = [
    { letters: ["", "", "", "", ""] },
    { letters: ["", "", "", "", ""], topic },
    { letters: ["b", "", "", "", ""], topic },
    { letters: ["b", "", "", "", ""], topic, hint },
    { letters: ["b", "", "", "", "r"], topic, hint },
  ];
  assert.equal(ask("seçim").body.fits, true);
  for (let i = 0; i < 5; i++) {
    const { body } = ask(...misses.slice(0, i));
    assert.equal(body.status, "playing");
    assert.deepEqual(body.clues, clues.slice(0, i + 1));
    assert.deepEqual({ letters: body.letters, topic: body.topic, hint: body.hint }, { topic: undefined, hint: undefined, ...steps[i] });
    assert.equal(body.answer, undefined);
  }
  assert.equal(ask(...misses).body.status, "lost");
  assert.equal(ask(...misses).body.answer, "bahar");
  assert.equal(ask("-", "-", "-", "-", "BAHAR").body.status, "won");
  assert.deepEqual(ask("bahar").body.clues, clues);
  assert.equal(ask("bahar").body.hint, hint);
});

test("a two-letter answer only ever shows its first letter", () => {
  const round = [...questions.daily, ...questions.extra].findIndex((q) => q.answer.length === 2);
  const { answer } = [...questions.daily, ...questions.extra][round];
  const q = new URLSearchParams({ e: String(round) });
  for (const g of ["-", "-", "-", "-"]) q.append("g", g);
  assert.deepEqual(judge(q).body.letters, [answer[0], ""]);
});

test("letters keep the circumflex the answer is written with", () => {
  const round = [...questions.daily, ...questions.extra].findIndex((q) => q.answer === "rüzgâr");
  const q = new URLSearchParams({ e: String(round) });
  for (const g of ["-", "-", "-", "-"]) q.append("g", g);
  assert.deepEqual(judge(q).body.letters, ["r", "", "", "", "", "r"]);
});

test("invalid plays and unavailable dates are rejected", () => {
  for (const moves of [
    ["zzz"],
    ["çay", "ÇAY"],
    ["-", "-", "-", "-", "-"],
    ["-", "-", "-", "-", "dağ", "bahar"],
    ["bahar", "gül"],
    [""],
  ]) {
    assert.ok(ask(...moves).status >= 400);
  }
  for (const params of ["d=2026-12-14", "d=2027-02-30", "d=2026-12-17", "e=-1", "e=1&d=" + EPOCH]) {
    assert.equal(judge(new URLSearchParams(params)).status, 400);
  }
});

test("an endless opening skips today's answer, then keeps its deal", () => {
  const q = query();
  q.set("deal", "0");
  const { round, clues } = judge(q).body;
  assert.equal(round, 1);
  assert.deepEqual(judge(new URLSearchParams({ e: String(round) })).body.clues, clues);
});

test("all questions can be solved with the real word list", () => {
  for (const [i, question] of [...questions.daily, ...questions.extra].entries()) {
    const q = new URLSearchParams({ e: String(i), g: normalize(question.answer) });
    assert.equal(judge(q).body.answer, question.answer);
  }
});

test("records survive reload and reject attempts to rewrite finished plays", async () => {
  let play = null;
  const store = {
    load: async () => play,
    save: async (moves, result) => {
      play = { moves, result, finishedAt: result ? 1 : null };
    },
  };
  const send = (q) => judgeRecorded(ortakRules(q), store, async (params) => judge(params), q);
  await send(query("çay"));
  assert.deepEqual((await send(query())).body.moves, ["çay"]);
  await send(query("çay", "bahar"));
  assert.deepEqual(play.result, { won: true, guesses: 2 });
  assert.equal((await send(query("bahar"))).status, 409);
});

test("a completed three-attempt loss stays closed, but a new three-attempt round can continue", async () => {
  const moves = ["çay", "yaz", "kış"];
  const q = query(...moves);
  const store = {
    load: async () => ({ moves, finishedAt: 1 }),
    save: async () => assert.fail("rewrote an archived play"),
  };
  const { body } = await judgeRecorded(ortakRules(q), store, async (params, finished) => judge(params, finished), q);
  assert.equal(body.status, "lost");
  assert.equal(body.answer, "bahar");
  assert.deepEqual(body.clues, ["havası", "yorgunluğu", "temizliği"]);
  assert.equal(judge(q).body.status, "playing");
});
