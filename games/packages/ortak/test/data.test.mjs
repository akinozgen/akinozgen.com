import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { build, key, serialize } from "../scripts/build.mjs";

const read = (file) => readFileSync(new URL("../data/" + file, import.meta.url), "utf8");
const dict = JSON.parse(read("dict.json"));
const { daily, extra } = JSON.parse(read("questions.json"));
const all = [...daily, ...extra];

test("checked-in data is reproducible from the dictionary", () => {
  assert.equal(serialize(build(dict)), read("questions.json"));
});

test("each answer has one daily question with the five preferred clues", () => {
  assert.ok(daily.length >= 365);
  assert.equal(daily.length, Object.keys(dict).length);
  assert.equal(new Set(daily.map((q) => key(q.answer))).size, daily.length);
  for (const q of daily)
    assert.deepEqual(
      q.clues,
      dict[q.answer].map((slot) => slot[0]),
    );
  assert.deepEqual(daily.find((q) => q.answer === "kum").clues, ["yığını", "torbası", "ocağı", "fırtınası", "saati"]);
});

test("each combination appears once, even ignoring the order of the clues", () => {
  const seen = new Set();
  for (const { answer, clues } of all) {
    assert.equal(clues.length, 5);
    assert.equal(new Set(clues).size, 5);
    clues.forEach((c, i) => assert.ok(dict[answer][i].includes(c)));
    const id = clues.map(key).sort().join("|");
    assert.ok(!seen.has(id), id);
    seen.add(id);
  }
  const size = Object.values(dict).reduce(
    (n, slots) => n + slots.reduce((product, slot) => product * slot.length, 1),
    0,
  );
  assert.equal(all.length, size);
});

test("five-card expansion preserves the existing calendar and endless round IDs", () => {
  const originals = (deck) => deck.map(({ answer, clues }) => ({ answer, clues: [clues[1], clues[3], clues[4]] }));
  const firstEdition = JSON.stringify({ daily: originals(daily), extra: originals(extra) });
  assert.equal(
    createHash("sha256").update(firstEdition).digest("hex"),
    "3c94ff616b0fc3e4f1fbec6aa4dd51dce8fee44fa51be0c8966c8f796cffc03d",
  );
});

test("weekly clue spacing and 12 intervening turns per answer, including wraparound", () => {
  for (const deck of [daily, all]) {
    const answers = new Map(),
      clues = new Map();
    for (const [i, q] of [...deck, ...deck.slice(0, 12)].entries()) {
      if (answers.has(q.answer)) assert.ok(i - answers.get(q.answer) > 12, q.answer);
      answers.set(q.answer, i);
      for (const c of q.clues.map(key)) {
        if (clues.has(c)) assert.ok(i - clues.get(c) > 6, c);
        clues.set(c, i);
      }
    }
  }
});

test("Harfiyen normalization keeps dotted and dotless i distinct", () => {
  assert.equal(key("  KÂĞIT "), "kağıt");
  assert.equal(key("İĞNE"), "iğne");
  assert.equal(key("IŞIK"), "ışık");
  assert.notEqual(key("KIR"), key("KİR"));
});

test("ambiguous combinations fail even when the other answer only fits an extra question", () => {
  const common = ["yolu", "aracı", "boşluğu", "üssü", "sahası"];
  const hava = common.map((c) => [c]);
  const uzay = [["istasyonu", "yolu"], ...hava.slice(1)];
  assert.throws(() => build({ uzay, hava }), /Birden fazla cevap/);
  assert.throws(
    () =>
      build(
        { uzay },
        common.map((c) => "hava " + c),
      ),
    /Birden fazla cevap/,
  );
  assert.doesNotThrow(() =>
    build(
      { uzay },
      common.slice(1).map((c) => "hava " + c),
    ),
  );
});

test("missing groups, repeated clues, answer leaks and joined words fail validation", () => {
  const withLast = (clue) => [...dict.kum.slice(0, 4), [clue]];
  assert.throws(() => build({ zzzzz: dict.kum }), /Sözlükte/);
  assert.throws(() => build({ kum: dict.kum.slice(0, 3) }), /5 dolu/);
  assert.throws(() => build({ kum: [...dict.kum.slice(0, 4), []] }), /5 dolu/);
  assert.throws(() => build({ kum: withLast("torbası") }), /Tekrarlı/);
  assert.throws(() => build({ omuz: withLast("omuza") }), /cevabı içeren/);
  assert.throws(() => build({ gök: withLast("kuşağı") }), /Bitişik/);
});

test("each answer has a shared topic and a short description that keep it hidden", () => {
  const aids = JSON.parse(read("hints.json"));
  assert.deepEqual(Object.keys(aids), Object.keys(dict));
  const words = (text) =>
    text
      .toLocaleLowerCase("tr")
      .replace(/[âîû]/g, (c) => ({ â: "a", î: "i", û: "u" })[c])
      .split(/[^\p{L}]+/u)
      .filter(Boolean);
  const topics = new Map();
  for (const [answer, [topic, hint]] of Object.entries(aids)) {
    const word = key(answer);
    topics.set(topic, (topics.get(topic) ?? 0) + 1);
    assert.match(hint, /^\p{Lu}[^!?"]*\.$/u, answer);
    assert.ok(hint.length <= 48, `${answer}: ${hint}`);
    for (const part of [...words(topic), ...words(hint)]) {
      const leak = word.length < 3 ? part === word : part.startsWith(word) || (part.length > 2 && word.startsWith(part));
      assert.ok(!leak, `${answer} → ${part}`);
    }
    // The description should describe the word, not repeat the cards, even in another form ("saati", "saatte").
    const cards = dict[answer].flat().flatMap(words);
    const stems = new Set(cards.filter((w) => w.length >= 4).map((w) => w.slice(0, 4)));
    for (const part of words(hint)) {
      const repeat = cards.includes(part) || (part.length >= 4 && stems.has(part.slice(0, 4)));
      assert.ok(part.length < 3 || !repeat, `${answer} → ${part}`);
    }
  }
  // A topic only one answer uses would name the answer.
  for (const [topic, n] of topics) assert.ok(n >= 3, topic);
});
