import type { Refusal } from "../game.ts";
import { validFcmToken } from "./fcm.ts";
import { type PushSub, validSub } from "./webpush.ts";

export type { PushSub } from "./webpush.ts";

/**
 * What browsers and the server say to each other, in JSON. A version
 * travels with every call and the first message; a browser running older
 * code is told to reload rather than misunderstood.
 *
 *   GET  /api/harfiyen/oda?v&n=2|3|4                     → {code}          a new invitation for n players (2 without n)
 *   GET  /api/harfiyen/ozet?v&k=CODE,CODE (≤20)          → {rooms: Summary[]}  the account's rooms and these
 *   GET  /api/harfiyen/gecmis?v                          → {history: History}  the account's finished games
 *   GET  /api/harfiyen/bagla?v&k=CODE,…   + X-Harfiyen-Secret
 *                                                        → {codes}         rooms this browser's old device id
 *                                                                          played in, moved to the account
 *   GET  /api/harfiyen/vapid                             → {key}           for PushManager.subscribe
 *   WS   /api/harfiyen/ws/oda/:code    RoomRequest ⇄ RoomMessage
 *   WS   /api/harfiyen/ws/lobi         LobbyRequest ⇄ LobbyMessage
 *
 * Who is calling is the signed-in account (games/packages/account): the
 * Worker reads the session cookie and hands the account to the room, so no
 * message names a player. Playing online needs an account; without one,
 * calls answer `oturum` (401), sockets an `oturum` error. Every message
 * from a browser is checked here before anything acts on it.
 */
export const PROTOCOL = 3;

/** Largest message the server will read. */
export const MAX_MESSAGE = 4096;

/** Longest chat line, in characters, after cleaning. */
export const CHAT_MAX = 160;

/** How many rooms one summary request may ask about. */
export const MAX_SUMMARY = 20;

/** The fewest and most players a room seats. */
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;

/**
 * In a game of three or four, how long a turn may sit with one player before
 * the others may vote to skip it. Counted from the room's last change.
 */
export const SKIP_AFTER = 24 * 60 * 60_000;

/** Votes needed to skip a turn: most of the others still in (2 of 2, 2 of 3). `active` counts the one whose turn it is. */
export const skipVotes = (active: number): number => Math.floor((active - 1) / 2) + 1;

/** The lobby's two queues: a game for two, or a table of three or four. */
export type Queue = 2 | 4;

export type Phase = "waiting" | "playing" | "over";

export interface SeatInfo {
  name: string;
  online: boolean;
  /** The picture the account picked (account AVATARS); absent for the letter badge. */
  avatar?: string;
}

/** A room as one browser sees it. */
export interface RoomInfo {
  code: string;
  phase: Phase;
  /** This browser's seat; null for a visitor without one. */
  you: number | null;
  /** Who sits where; null for an empty seat. */
  seats: (SeatInfo | null)[];
  /** Which seat sent the invitation, while it waits. */
  host: number | null;
  /** Games played in this room so far, this one included. */
  gameNo: number;
  /** Which seats have asked for a rematch. */
  rematch: boolean[];
  /** Nudges each seat has left this game. */
  nudges: number[];
  /** Nobody moved for a month and the game was closed without a result. */
  abandoned?: boolean;
  updatedAt: number;
  /**
   * Seats the invitation was made for, 2 to 4. Always sent, and it stays as it
   * was asked for once a game begins: then `seats.length` is how many play.
   */
  max?: number;
  /** Who has left the game, by seat; only games of three or four. */
  out?: boolean[];
  /** Which seats have voted to skip the current turn; only games of three or four, while one is on. */
  skips?: boolean[];
  /** Turns each seat has had skipped in a row; a second one drops it. Only games of three or four. */
  skipped?: number[];
}

/** One line of the room's chat. `id` counts up from 1 within the room. */
export interface ChatLine {
  id: number;
  /** The seat that said it. */
  from: number;
  /** Cleaned by the server: trimmed, rude words starred, links cut. */
  text: string;
  at: number;
}

export type ErrorCode =
  /** Not signed in: online play needs an account. */
  | "oturum"
  /** No such room, or it has been cleared away. */
  | "yok"
  /** Every seat is taken. */
  | "dolu"
  /** The browser's code is older than the server's: reload. */
  | "surum"
  /** Too many messages, or too big. */
  | "limit"
  /** Online play is switched off for now. */
  | "kapali"
  /** A message that needs a seat came from a browser without one. */
  | "kimlik"
  /** The invitation was withdrawn. */
  | "iptal"
  /** Something didn't parse. */
  | "bozuk";

/** A placement on the wire: square, letter index, 1 for a joker. */
export type WirePlacement = [square: number, letter: number, joker: 0 | 1];

export type RoomRequest =
  /** `name` is the name the player chose, cleaned by the server; without one the device's default stands. */
  /** The first message on a socket. The player is the session's account. */
  | { t: "hello"; v: number }
  /** Take a free seat of an invitation; the game begins once every seat is taken. */
  | { t: "join" }
  /**
   * While the room waits, the host begins with whoever has joined (two at
   * least); empty seats go. Once a game of three or four is over, a player who
   * asked for a rematch begins it with everyone else who asked (two at least).
   */
  | { t: "start" }
  /** Give up a seat in a room that is still waiting (not the host's: the host cancels). */
  | { t: "leave" }
  /** In a game of three or four, a vote to skip the turn of a player who hasn't moved for SKIP_AFTER. */
  | { t: "skip" }
  /** `n` is the number of turns the browser has seen: an action meant for an older table is ignored. */
  | { t: "play"; n: number; p: WirePlacement[] }
  | { t: "swap"; n: number; tiles: number[] }
  | { t: "pass"; n: number }
  | { t: "resign" }
  | { t: "rematch" }
  /** The host withdraws an invitation nobody has taken. */
  | { t: "cancel" }
  /** Where to send this seat's notices while it's away; null to stop. Sent after each hello. */
  | { t: "push"; sub: PushSub | null }
  /** The same for the phone app: its Firebase Cloud Messaging token, kept next to (not instead of) a browser's subscription; null to stop. */
  | { t: "fcm"; token: string | null }
  /** Nudge the player whose turn it is: a few a game, and each player at most once every 30 s by anyone. */
  | { t: "nudge" }
  /** A chat line, as typed (or a ready phrase); the server cleans it. Seated players, once both seats are taken. */
  | { t: "say"; text: string }
  /** Stop (or start again) receiving the other players' chat, here and by push. */
  | { t: "mute"; on: boolean };

export type RoomMessage =
  /** The room, and — for a seated player once a game has begun — their table (see `tableToJson`). */
  | { t: "room"; room: RoomInfo; table: unknown | null }
  /** An action the rules turned down; the table is unchanged. */
  | { t: "refused"; n: number; refusal: Refusal }
  /** Seat `from` nudged this one: shake, ring, look. */
  | { t: "nudge"; from: number }
  /** A nudge that couldn't go: none left, or too soon after the last; `wait` ms until the next may. */
  | { t: "nudgeRefused"; left: number; wait: number }
  /**
   * The chat so far, as this seat sees it (the other's lines left out while
   * muted). Sent after a seated player's hello and after they mute or unmute.
   */
  | { t: "chat"; lines: ChatLine[]; muted: boolean }
  /** A new chat line, to both players' screens (not to one who muted its sender). */
  | { t: "said"; line: ChatLine }
  /** A skip vote that can't be cast: `wait` ms until it may (0: not in this game, or not now). */
  | { t: "skipRefused"; wait: number }
  /** A chat line that didn't go: too fast (`wait` ms until the next may), or nothing left after cleaning (`wait` 0). */
  | { t: "sayRefused"; wait: number }
  | { t: "error"; code: ErrorCode };

export type LobbyRequest =
  /** Look for a game: `n` 2 (the default) for two players, 4 for a table of three or four. */
  | { t: "seek"; v: number; n?: Queue }
  /** At a table with three looking, begin with those three instead of waiting for a fourth. */
  | { t: "go" };

export type LobbyMessage =
  /** Still looking; `seekers` counts the accounts looking in this queue right now, this one included. */
  | { t: "waiting"; seekers: number }
  /** Paired: the game is in room `code`, every seat already taken. */
  | { t: "matched"; code: string }
  | { t: "error"; code: ErrorCode };

/** One room for the list of games, read without opening it. */
export type Summary =
  | { code: string; gone: true }
  | {
      code: string;
      gone?: false;
      phase: Phase;
      you: number | null;
      turn: number | null;
      names: (string | null)[];
      /** Each seat's picture, when anyone has one; null for the letter badge. */
      avatars?: (string | null)[];
      scores: number[];
      winner: number | null;
      /** Which seats have asked for a rematch, once a game is over. */
      rematch?: boolean[];
      /** Closed for want of moves, without a result. */
      abandoned?: boolean;
      updatedAt: number;
      /** Seats the invitation was made for, 2 to 4. */
      max?: number;
      /** Who has left the game, by seat; only games of three or four. */
      out?: boolean[];
      /** Each seat's place, from 1, once the game is over. */
      places?: number[];
    };

export type PastOutcome = "won" | "lost" | "draw" | "abandoned";

/** A finished online game, as its player's history keeps it. */
export interface PastGame {
  code: string;
  /** Which game in the room: rematches count up. */
  gameNo: number;
  /** The other player's name when the game ended; null in a game of three or four. */
  opponent: string | null;
  /** The other player's picture as their account has it now; absent for the letter badge. */
  opponentAvatar?: string;
  you: number;
  /** The other player's score; in a game of three or four, the best of the others'. */
  them: number;
  outcome: PastOutcome;
  endedAt: number;
  /** How many played; absent for two. */
  players?: number;
  /** This player's place, from 1; only games of three or four. */
  place?: number;
  /** Everyone at the table, by seat; only games of three or four. */
  table?: PastSeat[];
  /** This player's seat in `table`. */
  seat?: number;
}

/** One seat of a finished game of three or four. `name` is null once its account is gone. */
export interface PastSeat {
  name: string | null;
  /** The seat's picture as its account has it now; absent for the letter badge. */
  avatar?: string;
  score: number;
  place: number;
}

/** An account's online record: the totals, and the latest games, newest first. */
export interface History {
  played: number;
  won: number;
  lost: number;
  drawn: number;
  games: PastGame[];
}

const SECRET = /^[0-9a-f]{32}$/;
const isInt = (x: unknown, min: number, max: number): x is number =>
  typeof x === "number" && Number.isInteger(x) && x >= min && x <= max;
/** An old device secret, as `bagla` takes it. */
export const isSecret = (x: unknown): x is string => typeof x === "string" && SECRET.test(x);

function parse(raw: string | ArrayBuffer): Record<string, unknown> | null {
  if (typeof raw !== "string" || raw.length > MAX_MESSAGE) return null;
  try {
    const value = JSON.parse(raw) as unknown;
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** A browser's message to a room, checked field by field; null if it isn't one. */
export function parseRoomRequest(raw: string | ArrayBuffer): RoomRequest | null {
  const m = parse(raw);
  if (!m) return null;
  switch (m.t) {
    case "hello":
      return isInt(m.v, 0, 1_000_000) ? { t: "hello", v: m.v } : null;
    case "join":
    case "start":
    case "leave":
    case "skip":
    case "resign":
    case "rematch":
    case "cancel":
    case "nudge":
      return { t: m.t };
    case "play": {
      if (!isInt(m.n, 0, 10_000) || !Array.isArray(m.p) || m.p.length < 1 || m.p.length > 7) return null;
      const p: WirePlacement[] = [];
      for (const item of m.p) {
        if (!Array.isArray(item) || item.length !== 3) return null;
        const [square, letter, joker] = item as unknown[];
        if (!isInt(square, 0, 224) || !isInt(letter, 0, 28) || (joker !== 0 && joker !== 1)) return null;
        p.push([square, letter, joker]);
      }
      return { t: "play", n: m.n, p };
    }
    case "swap":
      return isInt(m.n, 0, 10_000) &&
        Array.isArray(m.tiles) &&
        m.tiles.length >= 1 &&
        m.tiles.length <= 7 &&
        m.tiles.every((tile) => isInt(tile, 0, 29))
        ? { t: "swap", n: m.n, tiles: m.tiles as number[] }
        : null;
    case "pass":
      return isInt(m.n, 0, 10_000) ? { t: "pass", n: m.n } : null;
    case "say":
      return typeof m.text === "string" && m.text.length <= CHAT_MAX * 4 ? { t: "say", text: m.text } : null;
    case "mute":
      return typeof m.on === "boolean" ? { t: "mute", on: m.on } : null;
    case "push":
      if (m.sub === null) return { t: "push", sub: null };
      return validSub(m.sub)
        ? { t: "push", sub: { endpoint: m.sub.endpoint, keys: { p256dh: m.sub.keys.p256dh, auth: m.sub.keys.auth } } }
        : null;
    case "fcm":
      if (m.token === null) return { t: "fcm", token: null };
      return validFcmToken(m.token) ? { t: "fcm", token: m.token } : null;
    default:
      return null;
  }
}

export function parseLobbyRequest(raw: string | ArrayBuffer): LobbyRequest | null {
  const m = parse(raw);
  if (m?.t === "go") return { t: "go" };
  if (!m || m.t !== "seek" || !isInt(m.v, 0, 1_000_000)) return null;
  if (m.n === undefined || m.n === 2) return { t: "seek", v: m.v };
  return m.n === 4 ? { t: "seek", v: m.v, n: 4 } : null;
}

/** The players a new invitation is for (`n`, 2 to 4; 2 without it); null if it isn't one. */
export function playersOf(query: URLSearchParams): number | null {
  if (!query.has("n")) return 2;
  const n = Number(query.get("n"));
  return isInt(n, MIN_PLAYERS, MAX_PLAYERS) ? n : null;
}

/** The version a call's query carries (`v`); null if it carries none. */
export function versionOf(query: URLSearchParams): number | null {
  const v = Number(query.get("v"));
  return query.has("v") && isInt(v, 0, 1_000_000) ? v : null;
}

const CODE = /^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{6}$/;

/** The room codes a query lists (`k`, comma-separated, at most MAX_SUMMARY), deduplicated; null if any isn't one. */
export function codesOf(query: URLSearchParams): string[] | null {
  const raw = query.get("k");
  if (!raw) return [];
  const codes = raw.split(",");
  if (codes.length > MAX_SUMMARY || !codes.every((code) => CODE.test(code))) return null;
  return [...new Set(codes)];
}

/** A placement from the wire, for the engine. */
export const fromWire = ([square, letter, joker]: WirePlacement) => ({ square, letter, joker: joker === 1 });
export const toWire = (p: { square: number; letter: number; joker: boolean }): WirePlacement => [p.square, p.letter, p.joker ? 1 : 0];
