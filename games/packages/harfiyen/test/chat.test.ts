import { describe, expect, it } from "vitest";
import { type Chat, CHAT_BURST, CHAT_KEEP, CHAT_PUSH_GAP, canChat, chatFor, chatResent, cleanChat, emptyChat, mute, pushDue, pushed, reseatChat, say } from "../src/server/chat.ts";
import { CHAT_MAX } from "../src/server/protocol.ts";
import { createInvite, createMatched, type Deps, handle } from "../src/server/room.ts";
import { seeded } from "../src/rng.ts";
import { loadGame } from "../src/save.ts";
import { Lexicon } from "../src/lexicon.ts";

const T = 1_760_000_000_000;

/** Says each text a minute apart, so the rate limit stays out of the way. */
function talk(texts: [seat: number, text: string][]) {
  let chat = emptyChat();
  texts.forEach(([seat, text], i) => {
    const result = say(chat, seat, text, T + i * 60_000);
    if ("refused" in result) throw new Error(`refused: ${text}`);
    chat = result.chat;
  });
  return chat;
}

describe("chat lines", () => {
  it("are trimmed, squeezed and cut to length", () => {
    expect(cleanChat("  İyi   oyunlar!\n\nHadi bakalım  ")).toBe("İyi oyunlar! Hadi bakalım");
    expect(cleanChat("a‮b\u0000c")).toBe("a b c");
    expect([...cleanChat("ş".repeat(CHAT_MAX + 50))].length).toBe(CHAT_MAX);
    expect(cleanChat("👨‍👩‍👧 güzel")).toBe("👨‍👩‍👧 güzel");
  });

  it("have rude words starred, however they are spelled", () => {
    expect(cleanChat("Merhaba amk")).toBe("Merhaba ***");
    expect(cleanChat("AMK!")).toBe("***!");
    expect(cleanChat("s1kt1r git")).toBe("****** git");
    expect(cleanChat("orospular")).toBe("********");
    expect(cleanChat("amk'yı")).toBe("******");
    expect(cleanChat("s i k t i r lan")).toBe("* * * * * * lan");
    expect(cleanChat("s.i.k.t.i.r")).toBe("********");
    expect(cleanChat("fuck this")).toBe("**** this");
  });

  it("keep the everyday words the lists also hold", () => {
    for (const fine of [
      "Allah Allah, ne şans",
      "Allah'tan bitti",
      "Puanım azdır",
      "kelime cikar mi",
      "kaşar yazdım 30 puan",
      "saksofon çalıyorum",
      "Sikke ve sıkı fıkı",
      "Ananas yazacaktım",
      "Malatyalıyım",
      "Atkafası seni",
      "Salak hamle oldu",
      "Ben de avelim işte",
      "a b c de",
      "harfiyen çok iyi",
      "Penisilin kelimesi var mı",
    ]) {
      expect(cleanChat(fine), fine).toBe(fine);
    }
  });

  it("have links cut", () => {
    expect(cleanChat("bak https://evil.example/x tamam")).toBe("bak [bağlantı] tamam");
    expect(cleanChat("www.ornek.com.tr")).toBe("[bağlantı]");
    expect(cleanChat("site: kazan.xyz")).toBe("site: [bağlantı]");
    expect(cleanChat("bitti. sıra sende")).toBe("bitti. sıra sende");
  });
});

describe("a room's chat", () => {
  it("numbers its lines and keeps the latest", () => {
    const chat = talk(Array.from({ length: CHAT_KEEP + 5 }, (_, i) => [i % 2, `satır ${i}`] as [number, string]));
    expect(chat.lines).toHaveLength(CHAT_KEEP);
    expect(chat.lines[0]!.id).toBe(6);
    expect(chat.lines.at(-1)).toMatchObject({ id: CHAT_KEEP + 5, from: 0, text: `satır ${CHAT_KEEP + 4}` });
    expect(chat.next).toBe(CHAT_KEEP + 6);
  });

  it("holds a fast talker back: a second between lines, ten a minute", () => {
    let chat = emptyChat();
    const first = say(chat, 0, "bir", T);
    if ("refused" in first) throw new Error("refused");
    chat = first.chat;
    expect(say(chat, 0, "iki", T + 400)).toEqual({ refused: 600 });
    // The other seat has its own allowance.
    expect("line" in say(chat, 1, "selam", T + 400)).toBe(true);
    for (let i = 1; i < CHAT_BURST; i++) {
      const next = say(chat, 0, `satır ${i}`, T + i * 1_000);
      if ("refused" in next) throw new Error(`refused at ${i}`);
      chat = next.chat;
    }
    expect(say(chat, 0, "bir daha", T + CHAT_BURST * 1_000)).toEqual({ refused: 60_000 - CHAT_BURST * 1_000 });
    expect("line" in say(chat, 0, "şimdi oldu", T + 60_000)).toBe(true);
  });

  it("turns away a line with nothing left to say", () => {
    for (const empty of ["", "   ", "\u0000‮", "...", "!!"]) expect(say(emptyChat(), 0, empty, T), JSON.stringify(empty)).toEqual({ refused: 0 });
    expect("line" in say(emptyChat(), 0, "🙂", T)).toBe(true);
  });

  it("hides the other's lines from a seat that muted them, and shows them again after", () => {
    const chat = talk([
      [0, "selam"],
      [1, "merhaba"],
      [0, "iyi oyunlar"],
    ]);
    const muted = mute(chat, 1, true)!;
    expect(mute(muted, 1, true)).toBeNull();
    expect(chatFor(muted, 1)).toEqual({ t: "chat", lines: [chat.lines[1]], muted: true });
    expect(chatFor(muted, 0).lines).toHaveLength(3);
    expect(chatFor(mute(muted, 1, false)!, 1)).toEqual({ t: "chat", lines: chat.lines, muted: false });
  });

  it("tells an absent player by push now and then, and never one who muted", () => {
    let chat = emptyChat();
    expect(pushDue(chat, 1, T)).toBe(true);
    chat = pushed(chat, 1, T);
    expect(pushDue(chat, 1, T + CHAT_PUSH_GAP - 1)).toBe(false);
    expect(pushDue(chat, 1, T + CHAT_PUSH_GAP)).toBe(true);
    expect(pushDue(mute(chat, 1, true)!, 1, T + CHAT_PUSH_GAP)).toBe(false);
  });

  it("opens once both seats are taken", () => {
    let now = T;
    const deps: Deps = { now: () => now++, seed: () => "s", random: seeded("chat"), lexicon: () => { throw new Error("no words"); } };
    const invite = createInvite("K7Q2XM", "a".repeat(64), deps);
    expect(canChat(invite, invite.host)).toBe(false);
    const matched = createMatched("K7Q2XN", ["a".repeat(64), "b".repeat(64)], deps);
    expect(canChat(matched, 0)).toBe(true);
    expect(canChat(matched, null)).toBe(false);
  });

  it("keeps a line, a mute and a push for each of three or four seats", () => {
    let chat = emptyChat(3);
    expect(chat).toEqual({ lines: [], next: 1, sent: [[], [], []], muted: [false, false, false], pushedAt: [0, 0, 0] });
    for (const [i, seat] of [0, 1, 2].entries()) {
      const result = say(chat, seat, `selam ${seat}`, T + i * 60_000);
      if ("refused" in result) throw new Error("refused");
      chat = result.chat;
    }
    chat = mute(chat, 2, true)!;
    expect(chatFor(chat, 2).lines.map((line) => line.from)).toEqual([2]);
    expect(chatFor(chat, 0).lines).toHaveLength(3);
    chat = pushed(chat, 1, T);
    expect([pushDue(chat, 0, T), pushDue(chat, 1, T), pushDue(chat, 2, T)]).toEqual([true, false, false]);
    let now = T;
    const deps: Deps = { now: () => now++, seed: () => "s", random: seeded("chat3"), lexicon: () => { throw new Error("no words"); } };
    const invite = createInvite("K7Q2XM", "a".repeat(64), deps, undefined, 3);
    expect(canChat(invite, invite.host)).toBe(false);
    const table = createMatched("K7Q2XN", ["a".repeat(64), "b".repeat(64), "c".repeat(64)], deps);
    expect([0, 1, 2].every((seat) => canChat(table, seat))).toBe(true);
  });

  it("follows its seats into a rematch of fewer, the lines of those who went dropped", () => {
    const chat = mute(talk([
      [0, "bir"],
      [1, "iki"],
      [2, "üç"],
    ]), 2, true)!;
    const next = reseatChat(chat, [2, 0]);
    expect(next.lines.map((line) => [line.from, line.text])).toEqual([
      [1, "bir"],
      [0, "üç"],
    ]);
    expect(next.muted).toEqual([true, false]);
    expect(next.sent).toHaveLength(2);
    expect(next.next).toBe(chat.next);
  });

  it("reads a chat stored when rooms had two seats", () => {
    const old: Chat = JSON.parse('{"lines":[{"id":1,"from":1,"text":"selam","at":1}],"next":2,"sent":[[],[1]],"muted":[false,false],"pushedAt":[0,0]}');
    const result = say(old, 0, "merhaba", T);
    if ("refused" in result) throw new Error("refused");
    expect(result.chat.lines.map((line) => line.from)).toEqual([1, 0]);
    expect(chatFor(mute(result.chat, 0, true)!, 0).lines).toHaveLength(1);
  });

  it("goes to every screen again when a rematch moves the seats, numbered by the new ones", () => {
    let now = T;
    const deps: Deps = { now: () => now++, seed: () => `s${now}`, random: seeded("resend"), lexicon: () => Lexicon.parse("") };
    const [a, b, c] = ["a", "b", "c"].map((x) => x.repeat(64));
    let room = createMatched("K7Q2XN", [a!, b!, c!], deps);
    const chat = talk(room.seats.map((_, seat) => [seat, `ben ${seat}`] as [number, string]));
    const quitters = room.seats.filter((_, seat) => seat !== loadGame(room.game!)!.turn);
    for (const pub of quitters) room = handle(room, pub!, { t: "resign" }, deps).room!;
    expect(room.phase).toBe("over");
    // The two who had the lines 0 and 2 ask, and start.
    room = handle(room, room.seats[0]!, { t: "rematch" }, deps).room!;
    room = handle(room, room.seats[2]!, { t: "rematch" }, deps).room!;
    const started = handle(room, room.seats[0]!, { t: "start" }, deps);
    expect(chatResent(room, started.room!)).toBe(true);
    const moved = reseatChat(chat, started.reseated!);
    for (const [seat, pub] of started.room!.seats.entries()) {
      // Each line shows under the one who said it, whatever their new seat.
      const said = chatFor(moved, seat).lines.find((line) => line.from === seat)!;
      expect(said.text).toBe(`ben ${room.seats.indexOf(pub)}`);
    }
    // A game beginning opens it; a move, a two-player rematch and a waiting room don't send it again.
    const invite = createInvite("K7Q2XM", a!, deps, undefined, 3);
    expect(chatResent(invite, invite)).toBe(false);
    const two = createMatched("K7Q2XP", [a!, b!], deps);
    expect(chatResent({ ...two, phase: "waiting" }, two)).toBe(true);
    expect(chatResent(two, { ...two, gameNo: 2 })).toBe(false);
  });
});
