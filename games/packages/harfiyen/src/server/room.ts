import { type Action, activeSeats, apply, type Game, newGame, placesOf } from "../game.ts";
import type { Lexicon } from "../lexicon.ts";
import { isAvatar } from "../../../account/src/protocol.ts";
import { cleanName, defaultName, displayName } from "../names.ts";
import { makeRules, TILE_SET } from "../rules.ts";
import { loadGame, saveGame } from "../save.ts";
import { tableToJson, viewOf } from "../view.ts";
import { upper } from "../alphabet.ts";
import type { Turn } from "../game.ts";
import { fromWire, type Phase, type PushSub, type RoomInfo, type RoomMessage, type RoomRequest, SKIP_AFTER, skipVotes, type Summary } from "./protocol.ts";
import type { Notice } from "./webpush.ts";

/**
 * One online room, as plain data and pure functions: who sits where, the
 * game, what a request does to them. The Durable Object around it only
 * stores this record, carries messages and keeps the sockets; everything
 * here can be tested without Cloudflare.
 *
 * The whole room is one record, so each move is one row written.
 *
 * A room seats two to four. Rooms stored before there were more than two
 * lack `max` and the vote fields; everything here reads them with defaults,
 * so such a room plays on to its end as it always did.
 */
export interface Room {
  v: 1;
  code: string;
  phase: Phase;
  createdAt: number;
  updatedAt: number;
  /** The seat that sent the invitation, while it waits for an answer. */
  host: number | null;
  /** Seats the invitation was made for, 2 to 4; older rooms lack it (two). */
  max?: number;
  /**
   * Each seat's public id, or null while empty. While the room waits there
   * are `max`; once a game begins, the empty ones are gone.
   */
  seats: (string | null)[];
  /** The names the players chose, cleaned; null keeps the device's default. */
  names?: (string | null)[];
  /**
   * The pictures the players picked on their accounts (account AVATARS), by
   * public id rather than seat, so they need nothing when seats move; only
   * seated players are kept. Missing: the letter badge.
   */
  avatars?: Record<string, string>;
  /** Games started in this room. */
  gameNo: number;
  rematch: boolean[];
  /** The game, as `saveGame` writes it; null before the first one starts. */
  game: string | null;
  /** Nobody moved for too long, and the game was closed without a result. */
  abandoned?: boolean;
  /** Where to send each seat's notices while it's away. */
  push?: (PushSub | null)[];
  /** Where to send each seat's notices on a phone (FCM token), whatever its browser subscription says. */
  fcm?: (string | null)[];
  /** Nudges each seat has used this game, and when each seat was last nudged (by anyone). */
  nudged?: number[];
  nudgedAt?: number[];
  /** Games of three or four: who has voted to skip the current turn (cleared by any move). */
  skips?: boolean[];
  /** Games of three or four: turns each seat has had skipped in a row. */
  skipped?: number[];
}

/** Nudges a player gets per game. */
export const NUDGES = 5;
/** How long a player waits between nudges. */
export const NUDGE_GAP = 30_000;

const DAY = 86_400_000;
/** An invitation nobody answers is cleared after a week. */
export const INVITE_TTL = 7 * DAY;
/** A game nobody moves in for a month is closed. */
export const IDLE_TTL = 30 * DAY;
/** A finished room stays a week, for the result and a rematch. */
export const OVER_TTL = 7 * DAY;

/** What the room needs from outside: the time, fresh randomness and the dictionary. */
export interface Deps {
  now: () => number;
  /** A fresh, unguessable seed. */
  seed: () => string;
  /** A number in [0, 1). */
  random: () => number;
  lexicon: () => Lexicon;
}

/** What handling a request comes to. */
export interface Outcome {
  room: Room | null;
  /** The record changed and must be stored (null: delete the room). */
  changed: boolean;
  /** Everyone connected should get the new state. */
  broadcast: boolean;
  /** A message for the sender alone. */
  reply?: RoomMessage;
  /** The sender's view is out of date: send them the current state. */
  resend?: boolean;
  /** The sender nudged this seat. */
  nudge?: number;
  /**
   * A game began with only some of the seats, or in a new order: the old seat
   * of each new one. Whatever else is kept by seat (the chat) follows it.
   */
  reseated?: number[];
}

/** Seats the room was made for: older rooms, without `max`, have two. */
export const maxOf = (room: Room): number => room.max ?? room.seats.length;

/** An array of `n` with a default for what a shorter (older) one lacks. */
const filled = <T>(values: readonly T[] | undefined, n: number, value: T): T[] =>
  Array.from({ length: n }, (_, i) => values?.[i] ?? value);

/**
 * The room with only the seats `order` names, in that order (old seat
 * numbers): their ids, names, push subscriptions and phone tokens move with them.
 */
function reseat(room: Room, order: readonly number[]): Room {
  const pick = <T>(values: readonly T[] | undefined, value: T): T[] => order.map((seat) => values?.[seat] ?? value);
  return {
    ...room,
    seats: pick(room.seats, null),
    names: pick(room.names, null),
    ...(room.push ? { push: pick(room.push, null) } : {}),
    ...(room.fcm ? { fcm: pick(room.fcm, null) } : {}),
  };
}

function start(room: Room, deps: Deps, first: number): Room {
  const seed = deps.seed();
  const n = room.seats.length;
  const game = newGame(seed, makeRules(seed, "klasik"), TILE_SET, n, first);
  const now = deps.now();
  return {
    ...room,
    phase: "playing",
    game: saveGame(game),
    gameNo: room.gameNo + 1,
    rematch: filled([], n, false),
    nudged: filled([], n, 0),
    nudgedAt: filled([], n, 0),
    skips: undefined,
    skipped: undefined,
    updatedAt: now,
    host: null,
    abandoned: undefined,
  };
}

/**
 * A game begins with the seats `order` names (old seat numbers). Two of two
 * keep their seats and draw who goes first; any other table is mixed, and
 * whoever comes first in it goes first.
 */
function begin(room: Room, deps: Deps, order: number[]): { room: Room; order: number[] } {
  if (order.length === 2 && maxOf(room) === 2 && room.seats.length === 2) {
    return { room: start(room, deps, deps.random() < 0.5 ? 0 : 1), order };
  }
  const mixed = [...order];
  for (let i = mixed.length - 1; i > 0; i--) {
    const j = Math.floor(deps.random() * (i + 1));
    [mixed[i], mixed[j]] = [mixed[j]!, mixed[i]!];
  }
  return { room: start(reseat(room, mixed), deps, 0), order: mixed };
}

const seated = (room: Room): number[] => room.seats.flatMap((pub, seat) => (pub ? [seat] : []));

/**
 * A new invitation for `max` players (2 to 4): the host takes a seat chosen
 * at random, the others wait for whoever opens the link.
 */
export function createInvite(code: string, host: string, deps: Deps, name?: string, max = 2): Room {
  const seat = Math.min(max - 1, Math.floor(deps.random() * max));
  const seats: (string | null)[] = filled([], max, null);
  const names: (string | null)[] = filled([], max, null);
  seats[seat] = host;
  names[seat] = cleanName(name);
  const now = deps.now();
  return { v: 1, code, phase: "waiting", createdAt: now, updatedAt: now, host: seat, max, seats, names, gameNo: 0, rematch: filled([], max, false), game: null };
}

/** Players paired by the lobby (two to four): all seated, the game under way. */
export function createMatched(code: string, players: readonly string[], deps: Deps, chosen: readonly (string | undefined)[] = []): Room {
  const names = players.map((_, i) => cleanName(chosen[i]));
  const now = deps.now();
  const base = { v: 1 as const, code, phase: "waiting" as const, createdAt: now, updatedAt: now, host: null, max: players.length, gameNo: 0, game: null };
  if (players.length === 2) {
    // Two: who sits where and who goes first, drawn as they always were.
    const flip = deps.random() < 0.5;
    const room: Room = {
      ...base,
      seats: flip ? [players[1]!, players[0]!] : [...players],
      names: flip ? [names[1] ?? null, names[0] ?? null] : [names[0] ?? null, names[1] ?? null],
      rematch: [false, false],
    };
    return start(room, deps, deps.random() < 0.5 ? 0 : 1);
  }
  const room: Room = { ...base, seats: [...players], names, rematch: filled([], players.length, false) };
  return begin(room, deps, seated(room)).room;
}

export const seatOf = (room: Room, pub: string | null): number | null => {
  if (!pub) return null;
  const seat = room.seats.indexOf(pub);
  return seat === -1 ? null : seat;
};

const gameOf = (room: Room): Game | null => (room.game ? loadGame(room.game) : null);

/** What others see a seat called: its chosen name or the device's default, and its number. */
export const nameAt = (room: Room, seat: number): string | null => {
  const pub = room.seats[seat];
  return pub ? displayName(room.names?.[seat] ?? defaultName(pub), pub) : null;
};

/** The picture a seat's account picked; null for the letter badge (or an empty seat). */
export const avatarAt = (room: Room, seat: number): string | null => {
  const pub = room.seats[seat];
  return (pub && room.avatars?.[pub]) || null;
};

/**
 * A seated player's picture, as their account had it when their socket
 * opened ("" or anything not in the set: none); null if it changes nothing
 * or they have no seat. Pictures of those no longer seated go with it.
 */
export function repicture(room: Room, pub: string, avatar: string | undefined): Room | null {
  if (seatOf(room, pub) === null || avatar === undefined) return null;
  const picked = isAvatar(avatar) ? avatar : null;
  if ((room.avatars?.[pub] ?? null) === picked) return null;
  const avatars: Record<string, string> = {};
  for (const seated of room.seats) {
    const kept = seated && seated !== pub ? room.avatars?.[seated] : undefined;
    if (seated && kept) avatars[seated] = kept;
  }
  if (picked) avatars[pub] = picked;
  return { ...room, avatars };
}

/** A seated player's chosen name, as their latest hello gave it; null if it changes nothing. */
export function rename(room: Room, pub: string, name: string | undefined): Room | null {
  const seat = seatOf(room, pub);
  if (seat === null || name === undefined) return null;
  const clean = cleanName(name);
  const names = filled(room.names, room.seats.length, null);
  if ((names[seat] ?? null) === clean) return null;
  names[seat] = clean;
  return { ...room, names };
}

/** The room as `pub` sees it; `online` says which seats have a socket open. */
export function roomInfo(room: Room, pub: string | null, online: readonly boolean[]): RoomInfo {
  const game = room.phase === "waiting" ? null : gameOf(room);
  const voting = game?.out && room.phase === "playing";
  return {
    code: room.code,
    phase: room.phase,
    you: seatOf(room, pub),
    seats: room.seats.map((seat, i) => {
      if (!seat) return null;
      const avatar = avatarAt(room, i);
      return { name: nameAt(room, i)!, online: online[i] ?? false, ...(avatar ? { avatar } : {}) };
    }),
    host: room.phase === "waiting" ? room.host : null,
    gameNo: room.gameNo,
    rematch: [...room.rematch],
    nudges: room.seats.map((_, i) => NUDGES - (room.nudged?.[i] ?? 0)),
    ...(room.abandoned ? { abandoned: true } : {}),
    updatedAt: room.updatedAt,
    max: maxOf(room),
    ...(game?.out ? { out: [...game.out] } : {}),
    ...(voting ? { skips: filled(room.skips, room.seats.length, false), skipped: filled(room.skipped, room.seats.length, 0) } : {}),
  };
}

/** The state message for one browser: the room, and its own table if it has a seat and a game is on. */
export function stateFor(room: Room, pub: string | null, online: readonly boolean[]): RoomMessage {
  const seat = seatOf(room, pub);
  const game = seat === null ? null : gameOf(room);
  return {
    t: "room",
    room: roomInfo(room, pub, online),
    table: game && seat !== null ? tableToJson(viewOf(game, seat, `${room.code}:${room.gameNo}`)) : null,
  };
}

/** The room for the list of games, as `pub` sees it. */
export function summaryOf(room: Room | null, code: string, pub: string): Summary {
  if (!room) return { code, gone: true };
  const game = gameOf(room);
  return {
    code,
    phase: room.phase,
    you: seatOf(room, pub),
    turn: game && !game.over && room.phase === "playing" ? game.turn : null,
    names: room.seats.map((_, i) => nameAt(room, i)),
    ...(room.avatars && Object.keys(room.avatars).length > 0 ? { avatars: room.seats.map((_, i) => avatarAt(room, i)) } : {}),
    scores: game ? [...game.scores] : room.seats.map(() => 0),
    winner: game?.over?.winner ?? null,
    rematch: [...room.rematch],
    ...(room.abandoned ? { abandoned: true } : {}),
    updatedAt: room.updatedAt,
    max: maxOf(room),
    ...(game?.out ? { out: [...game.out] } : {}),
    ...(game?.over ? { places: placesOf(game) } : {}),
  };
}

const unchanged = (room: Room, reply?: RoomMessage): Outcome => ({ room, changed: false, broadcast: false, reply });

/**
 * A request from the browser whose device is `pub` (already identified by
 * its `hello`). Rules and turns are the engine's; the room adds seats, the
 * stale-action check, rematches and withdrawing an invitation.
 */
export function handle(
  room: Room,
  pub: string,
  /** Chat (`say`, `mute`) is the chat's business, not the room's. */
  request: Exclude<RoomRequest, { t: "hello" | "say" | "mute" }>,
  deps: Deps,
  /** The name the sender's hello gave, for taking a seat. */
  name?: string,
): Outcome {
  const seat = seatOf(room, pub);
  const now = deps.now();

  switch (request.t) {
    case "join": {
      if (seat !== null) return unchanged(room);
      if (room.phase !== "waiting") return unchanged(room, { t: "error", code: "dolu" });
      const free = room.seats.indexOf(null);
      if (free === -1) return unchanged(room, { t: "error", code: "dolu" });
      const seats = [...room.seats];
      seats[free] = pub;
      const names = filled(room.names, seats.length, null);
      names[free] = cleanName(name);
      const joined: Room = { ...room, seats, names };
      // Every seat taken: the game begins.
      if (!seats.includes(null)) return began(joined, deps, seated(joined));
      return { room: { ...joined, updatedAt: now }, changed: true, broadcast: true };
    }
    case "cancel": {
      if (room.phase !== "waiting" || seat === null || seat !== room.host) return unchanged(room);
      return { room: null, changed: true, broadcast: true };
    }
    case "leave": {
      if (room.phase !== "waiting" || seat === null || seat === room.host) return unchanged(room);
      const seats = [...room.seats];
      const names = filled(room.names, seats.length, null);
      seats[seat] = null;
      names[seat] = null;
      const push = room.push ? filled(room.push, seats.length, null) : undefined;
      if (push) push[seat] = null;
      const fcm = room.fcm ? filled(room.fcm, seats.length, null) : undefined;
      if (fcm) fcm[seat] = null;
      return { room: { ...room, seats, names, ...(push ? { push } : {}), ...(fcm ? { fcm } : {}), updatedAt: now }, changed: true, broadcast: true };
    }
    case "start": {
      if (seat === null) return unchanged(room);
      if (room.phase === "waiting") {
        const players = seated(room);
        if (seat !== room.host || players.length < 2) return unchanged(room);
        return began(room, deps, players);
      }
      // A rematch of three or four, with those who asked for it.
      const game = gameOf(room);
      if (room.phase !== "over" || !game || room.seats.length < 3 || !room.rematch[seat]) return unchanged(room);
      const askers = room.seats.flatMap((_, i) => (room.rematch[i] ? [i] : []));
      if (askers.length < 2) return unchanged(room);
      return began(room, deps, askers);
    }
    case "skip":
      return skip(room, seat, deps);
    case "nudge": {
      const game = gameOf(room);
      if (seat === null || room.phase !== "playing" || !game || game.turn === seat || game.out?.[seat]) return unchanged(room);
      // Each player has a few nudges a game; whoever has the turn hears at most one every NUDGE_GAP, from anyone.
      const target = game.turn;
      const used = room.nudged?.[seat] ?? 0;
      const wait = Math.max(0, (room.nudgedAt?.[target] ?? 0) + NUDGE_GAP - now);
      if (used >= NUDGES || wait > 0) return unchanged(room, { t: "nudgeRefused", left: NUDGES - used, wait });
      const nudged = filled(room.nudged, room.seats.length, 0);
      const nudgedAt = filled(room.nudgedAt, room.seats.length, 0);
      nudged[seat] = used + 1;
      nudgedAt[target] = now;
      return { room: { ...room, nudged, nudgedAt }, changed: true, broadcast: true, nudge: target };
    }
    case "push": {
      if (seat === null) return unchanged(room);
      const push = filled(room.push, room.seats.length, null);
      if (JSON.stringify(push[seat]) === JSON.stringify(request.sub)) return unchanged(room);
      push[seat] = request.sub;
      return { room: { ...room, push }, changed: true, broadcast: false };
    }
    case "fcm": {
      if (seat === null) return unchanged(room);
      const fcm = filled(room.fcm, room.seats.length, null);
      if (fcm[seat] === request.token) return unchanged(room);
      fcm[seat] = request.token;
      return { room: { ...room, fcm }, changed: true, broadcast: false };
    }
    case "rematch": {
      const game = gameOf(room);
      if (seat === null || room.phase !== "over" || !game || room.rematch[seat]) return unchanged(room);
      const rematch = [...room.rematch];
      rematch[seat] = true;
      if (rematch.every(Boolean)) {
        // Two: whoever didn't start the last game starts this one. More: everyone again, the order mixed anew.
        if (room.seats.length === 2) return { room: start({ ...room, rematch }, deps, 1 - (game.first ?? 0)), changed: true, broadcast: true };
        return began({ ...room, rematch }, deps, seated(room));
      }
      return { room: { ...room, rematch, updatedAt: now }, changed: true, broadcast: true };
    }
    default: {
      if (seat === null) return unchanged(room, { t: "error", code: "kimlik" });
      const game = gameOf(room);
      if (!game || room.phase !== "playing") return unchanged(room);
      let action: Action;
      switch (request.t) {
        case "play":
          action = { kind: "play", placements: request.p.map(fromWire) };
          break;
        case "swap":
          action = { kind: "swap", tiles: request.tiles };
          break;
        case "pass":
          action = { kind: "pass" };
          break;
        case "resign":
          action = { kind: "resign" };
          break;
      }
      // An action meant for a table the browser no longer has (a double tap, a crossed message) is
      // dropped; the sender gets the current state back.
      if (request.t !== "resign" && request.n !== game.log.length) return { room, changed: false, broadcast: false, resend: true };
      const outcome = apply(game, action, deps.lexicon(), seat);
      if (!outcome.ok) {
        return unchanged(room, { t: "refused", n: game.log.length, refusal: outcome.refusal });
      }
      return { room: moved(room, outcome.game, now, seat), changed: true, broadcast: true };
    }
  }
}

/** A game began: the room, and the seats it moved, if any. */
function began(room: Room, deps: Deps, order: number[]): Outcome {
  const result = begin(room, deps, order);
  const same = result.order.length === room.seats.length && result.order.every((old, seat) => old === seat);
  return { room: result.room, changed: true, broadcast: true, ...(same ? {} : { reseated: result.order }) };
}

/**
 * The room after a move by `by`: the votes to skip are over, and a player who
 * moved of their own accord has no skipped turns held against them.
 */
function moved(room: Room, game: Game, now: number, by: number, forced = false): Room {
  let skipped = room.skipped;
  if (!forced && skipped?.[by]) {
    skipped = [...skipped];
    skipped[by] = 0;
  }
  return {
    ...room,
    game: saveGame(game),
    phase: game.over ? "over" : "playing",
    updatedAt: now,
    ...(room.skips ? { skips: undefined } : {}),
    ...(skipped !== room.skipped ? { skipped } : {}),
  };
}

export { skipVotes };

/**
 * A vote to skip the turn of a player who hasn't moved for SKIP_AFTER, in a
 * game of three or four with at least three still in. Enough votes and the
 * server passes for them; a player skipped a second time in a row is made to
 * resign, and drops out. Checked when a vote comes: no timers.
 */
function skip(room: Room, seat: number | null, deps: Deps): Outcome {
  const game = gameOf(room);
  if (seat === null || room.phase !== "playing" || !game?.out || game.out[seat] || game.turn === seat) return unchanged(room);
  const active = activeSeats(game);
  if (active.length < 3) return unchanged(room, { t: "skipRefused", wait: 0 });
  const now = deps.now();
  const wait = room.updatedAt + SKIP_AFTER - now;
  if (wait > 0) return unchanged(room, { t: "skipRefused", wait });
  if (room.skips?.[seat]) return unchanged(room);
  const skips = filled(room.skips, room.seats.length, false);
  skips[seat] = true;
  const votes = active.filter((other) => other !== game.turn && skips[other]).length;
  if (votes < skipVotes(active.length)) return { room: { ...room, skips }, changed: true, broadcast: true };

  const target = game.turn;
  const strikes = room.skipped?.[target] ?? 0;
  const action: Action = strikes >= 1 ? { kind: "resign", forced: true } : { kind: "pass", forced: true };
  const outcome = apply(game, action, deps.lexicon(), target);
  if (!outcome.ok) return unchanged(room);
  const skipped = filled(room.skipped, room.seats.length, 0);
  skipped[target] = strikes + 1;
  return { room: moved({ ...room, skipped }, outcome.game, now, target, true), changed: true, broadcast: true };
}

/**
 * The room's alarm: an unanswered invitation is cleared, an idle game
 * closed, a finished room cleared. Returns the room (null: delete it) and
 * when to look again.
 */
export function onAlarm(room: Room, now: number): { room: Room | null; changed: boolean; next: number | null } {
  if (room.phase === "waiting") {
    const due = room.createdAt + INVITE_TTL;
    return now >= due ? { room: null, changed: true, next: null } : { room, changed: false, next: due };
  }
  if (room.phase === "playing") {
    const due = room.updatedAt + IDLE_TTL;
    if (now < due) return { room, changed: false, next: due };
    return { room: { ...room, phase: "over", abandoned: true, updatedAt: now }, changed: true, next: now + OVER_TTL };
  }
  const due = room.updatedAt + OVER_TTL;
  return now >= due ? { room: null, changed: true, next: null } : { room, changed: false, next: due };
}

const said = (turn: Turn): string => {
  switch (turn.kind) {
    case "play":
      return `${turn.words.map(upper).join(", ")} yazdı, +${turn.score}`;
    case "swap":
      return `${turn.count} harf değiştirdi`;
    case "pass":
      return "pas geçti";
    case "resign":
      return "pes etti";
  }
};

/** How a finished game came out for `seat`, in a few words. */
function endFor(game: Game, seat: number, name: (seat: number) => string): string {
  const places = placesOf(game);
  const firsts = places.flatMap((place, i) => (place === 1 ? [i] : []));
  const score = `${game.scores[seat]} puan`;
  if (game.over?.winner === seat) return `Kazandın, ${score}.`;
  if (places[seat] === 1) return `Birinciliği paylaştın, ${score}.`;
  if (firsts.length === 1) return `${name(firsts[0]!)} kazandı. ${places[seat]}. oldun, ${score}.`;
  return `${places[seat]}. oldun, ${score}.`;
}

/**
 * Where a notice to `seat` goes: its browser subscription if the server has a
 * VAPID key, its phone token if the server has an FCM key, each on its own.
 * Both null when there is nowhere to send, which is every seat without keys.
 */
export function targetsFor(room: Room, seat: number, keys: { vapid: boolean; fcm: boolean }): { push: PushSub | null; fcm: string | null } {
  return { push: keys.vapid ? (room.push?.[seat] ?? null) : null, fcm: keys.fcm ? (room.fcm?.[seat] ?? null) : null };
}

/**
 * What each seat should hear about a change, if it isn't there to see it:
 * its turn has come, its invitation was taken, the game ended, a rematch
 * was asked for or started, its turn was skipped. The room decides who is
 * away; this only says what to tell them.
 */
export function noticesFor(before: Room, after: Room): { seat: number; notice: Notice }[] {
  const url = `#/oda/${after.code}`;
  const tag = after.code;
  const name = (seat: number): string => nameAt(after, seat) ?? "Rakibin";
  const out: { seat: number; notice: Notice }[] = [];
  const everyone = after.seats.map((_, seat) => seat);

  // Someone took a seat of a bigger invitation that still waits: the host hears.
  if (after.phase === "waiting" && before.phase === "waiting" && after.host !== null) {
    const joined = after.seats.findIndex((pub, seat) => pub && !before.seats.includes(pub) && seat !== after.host);
    if (joined !== -1) {
      const taken = after.seats.filter(Boolean).length;
      out.push({ seat: after.host, notice: { title: "Davetine katılan var", body: `${name(joined)} katıldı (${taken}/${maxOf(after)}).`, url, tag } });
    }
    return out;
  }

  const game = gameOf(after);
  if (!game) return out;

  const started = after.gameNo > before.gameNo;
  if (started && before.phase === "waiting" && before.host !== null && maxOf(before) === 2) {
    const host = before.host;
    out.push({
      seat: host,
      notice: { title: "Davetin kabul edildi", body: `${name(1 - host)} katıldı. ${game.turn === host ? "İlk hamle senin." : "İlk hamle onda."}`, url, tag },
    });
    return out;
  }
  if (started) {
    // A rematch, or a table that has filled up: whoever asked first may have gone.
    const title = before.phase === "waiting" ? "Oyun başladı" : "Rövanş başladı";
    for (const seat of everyone) {
      out.push({ seat, notice: { title, body: game.turn === seat ? "İlk hamle senin." : `İlk hamle ${name(game.turn)}'de.`, url, tag } });
    }
    return out;
  }

  const was = before.game ? loadGame(before.game) : null;
  if (was && game.log.length > was.log.length) {
    const turn = game.log[game.log.length - 1];
    const forced = (turn.kind === "pass" || turn.kind === "resign") && turn.forced === true;
    if (game.out) {
      // Three or four.
      if (game.over) {
        for (const seat of everyone) {
          if (seat === turn.player && !forced) continue;
          const body = turn.kind === "resign" && seat !== turn.player ? `${name(turn.player)} pes etti. ${endFor(game, seat, name)}` : endFor(game, seat, name);
          out.push({ seat, notice: { title: "Oyun bitti", body, url, tag } });
        }
        return out;
      }
      if (forced) {
        const body = turn.kind === "resign" ? "Sıran ikinci kez atlandı; oyundan çıktın." : "Uzun süre hamle yapmadığın için sıran atlandı.";
        out.push({ seat: turn.player, notice: { title: turn.kind === "resign" ? "Oyundan çıkarıldın" : "Sıran atlandı", body, url, tag } });
      }
      if (game.turn !== was.turn) {
        const what = forced ? (turn.kind === "resign" ? "oyundan çıkarıldı" : "sırası atlandı") : said(turn);
        out.push({ seat: game.turn, notice: { title: "Sıra sende", body: `${name(turn.player)} ${what}.`, url, tag } });
      }
      return out;
    }
    const other = 1 - turn.player;
    if (game.over) {
      const winner = game.over.winner;
      const score = `${game.scores[other]}–${game.scores[turn.player]}`;
      const body =
        turn.kind === "resign"
          ? `${name(turn.player)} pes etti. Kazandın.`
          : winner === other
            ? `Kazandın, ${score}.`
            : winner === null
              ? `Berabere, ${score}.`
              : `${name(turn.player)} kazandı, ${score}.`;
      out.push({ seat: other, notice: { title: "Oyun bitti", body, url, tag } });
    } else if (game.turn === other) {
      out.push({ seat: other, notice: { title: "Sıra sende", body: `${name(turn.player)} ${said(turn)}.`, url, tag } });
    }
    return out;
  }

  for (const seat of everyone) {
    if (after.rematch[seat] && !before.rematch[seat]) {
      for (const to of everyone) {
        if (to !== seat && !after.rematch[to]) out.push({ seat: to, notice: { title: "Rövanş", body: `${name(seat)} rövanş istiyor.`, url, tag } });
      }
    }
  }
  return out;
}
