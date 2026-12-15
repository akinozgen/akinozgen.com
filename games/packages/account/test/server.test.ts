import { describe, expect, it } from "vitest";
import { originAllowed } from "../src/server/origin.ts";
import { clearedCookie, newSessionId, newUserId, sessionCookie, sessionHash, sessionIdOf } from "../src/server/session.ts";
import { FIREBASE_KEYS_URL, googleKeys, verifyIdToken } from "../src/server/token.ts";
import { BOARD_TOP, BOARDS, boardOf } from "../src/protocol.ts";
import { type DayLine, outcomeOf, rankDay, rankWeek, type WeekLine } from "../src/server/ranking.ts";
import { userOf } from "../src/server/user.ts";

const PROJECT = "akinozgencom-c94bd";
const NOW = Date.UTC(2026, 9, 15, 12);
const seconds = NOW / 1000;

const base64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const encode = (value: unknown): string => base64Url(new TextEncoder().encode(JSON.stringify(value)));

async function keyPair() {
  return crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
}

async function sign(privateKey: CryptoKey, header: object, claims: object): Promise<string> {
  const head = `${encode(header)}.${encode(claims)}`;
  const signature = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(head)));
  return `${head}.${base64Url(signature)}`;
}

const goodClaims = (changes: object = {}) => ({
  iss: `https://securetoken.google.com/${PROJECT}`,
  aud: PROJECT,
  sub: "firebase-uid-1",
  iat: seconds - 30,
  exp: seconds + 3000,
  auth_time: seconds - 40,
  email: "oyuncu@example.com",
  email_verified: true,
  firebase: { sign_in_provider: "google.com" },
  ...changes,
});

describe("Firebase ID tokens", () => {
  it("are read when every check passes", async () => {
    const { privateKey, publicKey } = await keyPair();
    const token = await sign(privateKey, { alg: "RS256", kid: "k1", typ: "JWT" }, goodClaims());
    const claims = await verifyIdToken(token, PROJECT, async (kid) => (kid === "k1" ? publicKey : null), NOW);
    expect(claims).toEqual({
      uid: "firebase-uid-1",
      email: "oyuncu@example.com",
      emailVerified: true,
      provider: "google.com",
      authTime: (seconds - 40) * 1000,
    });
  });

  it("are turned away for any one thing wrong", async () => {
    const { privateKey, publicKey } = await keyPair();
    const other = await keyPair();
    const keys = async (kid: string) => (kid === "k1" ? publicKey : null);
    const header = { alg: "RS256", kid: "k1" };
    const cases: [string, Promise<string>][] = [
      ["expired", sign(privateKey, header, goodClaims({ exp: seconds - 1 }))],
      ["issued in the future", sign(privateKey, header, goodClaims({ iat: seconds + 600 }))],
      ["signed in in the future", sign(privateKey, header, goodClaims({ auth_time: seconds + 600 }))],
      ["another project", sign(privateKey, header, goodClaims({ aud: "someone-else" }))],
      ["another issuer", sign(privateKey, header, goodClaims({ iss: "https://securetoken.google.com/someone-else" }))],
      ["no uid", sign(privateKey, header, goodClaims({ sub: "" }))],
      ["no provider", sign(privateKey, header, goodClaims({ firebase: {} }))],
      ["HS256", sign(privateKey, { alg: "HS256", kid: "k1" }, goodClaims())],
      ["alg none", Promise.resolve(`${encode({ alg: "none", kid: "k1" })}.${encode(goodClaims())}.`)],
      ["unknown key", sign(privateKey, { alg: "RS256", kid: "k2" }, goodClaims())],
      ["another key's signature", sign(other.privateKey, header, goodClaims())],
      ["garbage", Promise.resolve("not.a.token")],
      ["four parts", Promise.resolve("a.b.c.d")],
    ];
    for (const [what, token] of cases) {
      expect(await verifyIdToken(await token, PROJECT, keys, NOW), what).toBeNull();
    }
    // A tampered body fails the signature.
    const token = await sign(privateKey, header, goodClaims());
    const [h, , s] = token.split(".");
    const forged = `${h}.${encode(goodClaims({ sub: "someone-else" }))}.${s}`;
    expect(await verifyIdToken(forged, PROJECT, keys, NOW)).toBeNull();
  });

  it("are checked against Google's keys, fetched once and kept as Google says", async () => {
    const { privateKey, publicKey } = await keyPair();
    const jwk = { ...(await crypto.subtle.exportKey("jwk", publicKey)), kid: "k1", alg: "RS256", use: "sig" };
    let fetches = 0;
    let now = NOW;
    const fetcher = (async (url: string) => {
      expect(url).toBe(FIREBASE_KEYS_URL);
      fetches++;
      return new Response(JSON.stringify({ keys: [jwk] }), { headers: { "Cache-Control": "public, max-age=600" } });
    }) as unknown as typeof fetch;
    const keys = googleKeys(fetcher, () => now);
    const token = await sign(privateKey, { alg: "RS256", kid: "k1" }, goodClaims());
    expect(await verifyIdToken(token, PROJECT, keys, NOW)).not.toBeNull();
    expect(await verifyIdToken(token, PROJECT, keys, NOW)).not.toBeNull();
    expect(fetches).toBe(1);
    // An unknown key looks again, but not more than once a minute.
    expect(await keys("k9")).toBeNull();
    expect(fetches).toBe(1);
    now += 61_000;
    expect(await keys("k9")).toBeNull();
    expect(fetches).toBe(2);
    // Past max-age, the keys are fetched again.
    now += 600_000;
    await keys("k1");
    expect(fetches).toBe(3);
  });
});

describe("sessions", () => {
  it("are random ids in a host-only, HttpOnly, strict cookie", () => {
    const id = newSessionId();
    expect(id).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newSessionId()).not.toBe(id);
    const cookie = sessionCookie(id);
    expect(cookie).toContain(`__Host-oturum=${id}`);
    for (const part of ["Path=/", "Secure", "HttpOnly", "SameSite=Strict"]) expect(cookie).toContain(part);
    expect(cookie).not.toContain("Domain");
    expect(clearedCookie()).toContain("Max-Age=0");
  });

  it("are read back from a Cookie header, and nothing else is", () => {
    const id = newSessionId();
    expect(sessionIdOf(`theme=dark; __Host-oturum=${id}; x=1`)).toBe(id);
    expect(sessionIdOf("__Host-oturum=short")).toBeNull();
    expect(sessionIdOf(`oturum=${id}`)).toBeNull();
    expect(sessionIdOf(null)).toBeNull();
  });

  it("are kept in the database only as a hash", async () => {
    const id = newSessionId();
    const hash = await sessionHash(id);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(id);
    expect(await sessionHash(id)).toBe(hash);
  });
});

describe("accounts", () => {
  it("are named as harfiyen names devices: two words from the id and its number", () => {
    const id = newUserId();
    expect(id).toMatch(/^[0-9a-f]{64}$/);
    const row = { id, firebase_uid: "u", email: "a@b.c", provider: "google.com", name: null, created_at: 1, seen_at: 1 };
    const user = userOf(row);
    expect(user.name).toBe(`${user.base} #${user.tag}`);
    expect(user.tag).toMatch(/^\d{4}$/);
    expect(user.chosen).toBeNull();
    expect(userOf({ ...row, name: "Akın" })).toMatchObject({ base: "Akın", chosen: "Akın", name: `Akın #${user.tag}` });
  });

  it("show a picture only from the set, the letter otherwise", () => {
    const row = { id: newUserId(), firebase_uid: "u", email: null, provider: "google.com", name: null, created_at: 1, seen_at: 1 };
    expect(userOf(row).avatar).toBeNull();
    expect(userOf({ ...row, avatar: null }).avatar).toBeNull();
    expect(userOf({ ...row, avatar: "tilki" }).avatar).toBe("tilki");
    // One taken out of the set later, or anything else in the column, shows the letter.
    expect(userOf({ ...row, avatar: "ejderha" }).avatar).toBeNull();
  });
});

describe("the origin check", () => {
  const request = (headers: Record<string, string>) => new Request("https://akinozgen.com/api/hesap/ben", { headers });
  const url = new URL("https://akinozgen.com/api/hesap/ben");
  it("lets the site's own pages in and nobody else", () => {
    expect(originAllowed(request({ Origin: "https://akinozgen.com" }), url)).toBe(true);
    expect(originAllowed(request({ "Sec-Fetch-Site": "same-origin" }), url)).toBe(true);
    expect(originAllowed(request({ Origin: "https://evil.example" }), url)).toBe(false);
    expect(originAllowed(request({ "Sec-Fetch-Site": "cross-site" }), url)).toBe(false);
    expect(originAllowed(request({}), url)).toBe(false);
  });
});

describe("leaderboards", () => {
  const def = (id: string) => boardOf("ortak", id) ?? boardOf("vexle", id)!;
  const player = (id: string, listed = true) => ({ id, name: `Oyuncu ${id} #${id.padStart(4, "0")}`, avatar: null, listed });
  const day = (id: string, result: unknown, seconds: number, listed = true): DayLine => ({
    player: player(id, listed),
    outcome: outcomeOf(result)!,
    seconds,
  });

  it("read every game's result the same way", () => {
    expect(outcomeOf({ won: true, guesses: 2 })).toEqual({ won: true, guesses: 2, hints: 0, score: null, hard: false });
    expect(outcomeOf({ won: false, guesses: 6, hard: true })).toMatchObject({ won: false, hard: true });
    expect(outcomeOf({ won: true, claimed: { hard: true } })).toMatchObject({ won: true, guesses: null, hard: true });
    expect(outcomeOf({ won: true, guesses: 5, perfect: true, hints: 1 })).toMatchObject({ hints: 1 });
    expect(outcomeOf({ total: 87, greats: 2 })).toMatchObject({ won: true, score: 87 });
    expect(outcomeOf(null)).toBeNull();
    expect(outcomeOf({ guesses: 3 })).toBeNull();
  });

  it("rank a day by result, then guesses, then time, a tie sharing its place", () => {
    const board = rankDay(
      [
        day("1", { won: true, guesses: 3 }, 90),
        day("2", { won: true, guesses: 2 }, 300),
        day("3", { won: false, guesses: 5 }, 20),
        day("4", { won: true, guesses: 3 }, 90),
        day("5", { won: true, guesses: 1 }, 5, false),
      ],
      def("gunluk"),
      "5",
    );
    expect(board.top.map((entry) => [entry.rank, entry.name.split(" ")[1]])).toEqual([
      [1, "2"],
      [2, "1"],
      [2, "4"],
      [4, "3"],
    ]);
    expect(board.players).toBe(4);
    expect(board.top[0]).toMatchObject({ won: true, guesses: 2, seconds: 300 });
    // Not listed: only told where they would be, and never shown to others.
    expect(board.me).toMatchObject({ rank: 1, listed: false });
    expect(board.top.some((entry) => entry.name.includes("Oyuncu 5"))).toBe(false);
  });

  it("keep a hard board to hard results, and rank points highest first", () => {
    const hard = rankDay([day("1", { won: true, guesses: 2, hard: false }, 9), day("2", { won: true, guesses: 4, hard: true }, 9)], def("gunluk-zor"), null);
    expect(hard.top.map((entry) => entry.guesses)).toEqual([4]);
    const points = rankDay([day("1", { total: 70 }, 30), day("2", { total: 92 }, 60)], def("gunluk"), "1");
    expect(points.top.map((entry) => entry.score)).toEqual([92, 70]);
    expect(points.me).toMatchObject({ rank: 2, listed: true, score: 70 });
  });

  it("rank a week by rounds solved, then fewer rounds, or by the best points", () => {
    const won = (id: string, ok: boolean, hard = false): WeekLine => ({ player: player(id), outcome: outcomeOf({ won: ok, guesses: 3, hard })! });
    const week = rankWeek([won("1", true), won("1", false), won("1", true), won("2", true), won("2", true), won("3", true, true)], def("sonsuz"), "1");
    expect(week.top.map((entry) => [entry.rank, entry.wins, entry.played])).toEqual([
      [1, 2, 2],
      [2, 2, 3],
      [3, 1, 1],
    ]);
    expect(week.me).toMatchObject({ rank: 2, listed: true });
    expect(rankWeek([won("1", true), won("3", true, true)], def("sonsuz-zor"), null).top).toHaveLength(1);
    const best = rankWeek(
      [
        { player: player("1"), outcome: outcomeOf({ total: 60 })! },
        { player: player("1"), outcome: outcomeOf({ total: 81 })! },
        { player: player("2"), outcome: outcomeOf({ total: 75 })! },
      ],
      def("sonsuz"),
      null,
    );
    expect(best.top.map((entry) => entry.best)).toEqual([81, 75]);
  });

  it("show at most ten, and the player's own line below them", () => {
    const lines = Array.from({ length: 14 }, (_, i) => day(String(i + 1), { won: true, guesses: i + 1 }, 10));
    const board = rankDay(lines, def("gunluk"), "13");
    expect(board.top).toHaveLength(BOARD_TOP);
    expect(board.players).toBe(14);
    expect(board.me).toMatchObject({ rank: 13, listed: true });
  });

  it("are only the boards each game has", () => {
    expect(BOARDS.ortak.map((board) => board.id)).toEqual(["gunluk", "sonsuz"]);
    expect(boardOf("harfiyen", "masa")).toMatchObject({ table: true });
    expect(boardOf("ortak", "gunluk-zor")).toBeNull();
    expect(boardOf("toString", "gunluk")).toBeNull();
    expect(boardOf(null, "gunluk")).toBeNull();
  });

  it("show the account's answer: yes, no, or never asked", () => {
    const row = { id: "a".repeat(64), firebase_uid: "u", email: null, provider: "google.com", name: null, created_at: 1, seen_at: 1 };
    expect(userOf(row).leaderboard).toBeNull();
    expect(userOf({ ...row, leaderboard: 1 }).leaderboard).toBe(true);
    expect(userOf({ ...row, leaderboard: 0 }).leaderboard).toBe(false);
  });
});
