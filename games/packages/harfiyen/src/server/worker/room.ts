import { DurableObject } from "cloudflare:workers";
import { cleanName } from "../../names.ts";
import { freshSeed } from "../../rng.ts";
import { canChat, type Chat, chatFor, chatResent, emptyChat, mute, pushDue, pushed, reseatChat, say } from "../chat.ts";
import { parseRoomRequest, PROTOCOL, type RoomMessage, type RoomRequest, type Summary } from "../protocol.ts";
import {
  createInvite,
  createMatched,
  type Deps,
  handle,
  IDLE_TTL,
  INVITE_TTL,
  maxOf,
  nameAt,
  OVER_TTL,
  noticesFor,
  onAlarm,
  rename,
  repicture,
  type Room,
  seatOf,
  stateFor,
  summaryOf,
  targetsFor,
} from "../room.ts";
import { type Fcm, usableSender } from "../fcm.ts";
import { type Notice, type PushSub, pushRequest, vapidKeys } from "../webpush.ts";
import type { HarfiyenEnv } from "./env.ts";
import { leftWith } from "../results.ts";
import { forgetRoom, recordResult, rememberRoom } from "./records.ts";
import { lexicon } from "./words.ts";

/** Who the push services hear from (RFC 8292's subject). */
const PUSH_SUBJECT = "https://akinozgen.com";

let vapid: Promise<{ privateKey: CryptoKey; publicKey: string }> | null = null;
/** The VAPID keys, read once per isolate from the secret; null without one. */
export function vapidFrom(env: HarfiyenEnv): Promise<{ privateKey: CryptoKey; publicKey: string }> | null {
  if (!env.HARFIYEN_VAPID) return null;
  vapid ??= vapidKeys(JSON.parse(env.HARFIYEN_VAPID) as JsonWebKey);
  return vapid;
}

let fcmReady: Promise<Fcm | null> | null = null;
let fcm: Fcm | null = null;
/**
 * The FCM sender, made once per isolate (and so keeping its key and access
 * token) from the secret; null without a usable one, a key that can't be
 * imported included. Settles `fcmFrom`.
 */
export function fcmSettled(env: HarfiyenEnv): Promise<Fcm | null> {
  fcmReady ??= usableSender(env.HARFIYEN_FCM, { fetch: (input, init) => fetch(input, init), now: () => Date.now() }).then((sender) => (fcm = sender));
  return fcmReady;
}
/** The FCM sender once `fcmSettled` has; null until then, and without a usable secret. */
export function fcmFrom(): Fcm | null {
  return fcm;
}

/** The headers the router hands a room the signed-in account in; a browser's own are never passed on. */
export const PLAYER_HEADER = "X-Harfiyen-Player";
export const NAME_HEADER = "X-Harfiyen-Name";
export const AVATAR_HEADER = "X-Harfiyen-Avatar";

/**
 * The account the router says is behind a socket: its id, its own words for
 * a name ("" for the default) and its picture ("" for the letter badge).
 */
export function playerOf(request: Request): { pub: string; name: string; avatar: string } | null {
  const pub = request.headers.get(PLAYER_HEADER);
  if (!pub || !/^[0-9a-f]{64}$/.test(pub)) return null;
  let name = "";
  try {
    name = decodeURIComponent(request.headers.get(NAME_HEADER) ?? "");
  } catch {
    // a name that doesn't decode is no name
  }
  return { pub, name, avatar: request.headers.get(AVATAR_HEADER) ?? "" };
}

/** Kept on each socket, so it survives the object sleeping between messages. */
interface Attachment {
  /** The account behind the socket, once it has said hello. */
  pub: string | null;
  /** The account, as the router named it when the socket opened (sockets from before pictures lack `avatar`). */
  who: { pub: string; name: string; avatar?: string };
  /** The account's own words for a name, for taking a seat. */
  name?: string;
  /** Messages in the current window, for the rate limit. */
  count: number;
  window: number;
}

const KEY = "room";
/** The chat lives in a row of its own. */
const CHAT_KEY = "chat";
/** A browser sends a few messages a minute; this many in ten seconds is something else. */
const RATE = { window: 10_000, max: 40 };
/** Sockets one room keeps per seat: each player with a spare tab or a reconnect in flight, and a visitor. */
const SOCKETS_PER_SEAT = 3;

/**
 * One room, one Durable Object. Sockets are accepted for hibernation — the
 * object sleeps between moves and costs nothing while it does — and the ping
 * a browser sends to keep its connection is answered without waking it. No
 * timers: the only clock is the alarm, which clears the room in the end.
 */
export class HarfiyenRoom extends DurableObject<HarfiyenEnv> {
  private room: Room | null | undefined;
  private chat: Chat | undefined;

  constructor(ctx: DurableObjectState, env: HarfiyenEnv) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    // Whether the phone app can be told anything is known before the first message is handled.
    ctx.blockConcurrencyWhile(async () => void (await fcmSettled(env)));
  }

  private deps(): Deps {
    return { now: () => Date.now(), seed: freshSeed, random: Math.random, lexicon };
  }

  private async load(): Promise<Room | null> {
    if (this.room === undefined) this.room = (await this.ctx.storage.get<Room>(KEY)) ?? null;
    return this.room;
  }

  private async store(room: Room | null): Promise<void> {
    this.room = room;
    if (room) {
      await this.ctx.storage.put(KEY, room);
    } else {
      this.chat = undefined;
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
    }
  }

  private async loadChat(room: Room): Promise<Chat> {
    this.chat ??= (await this.ctx.storage.get<Chat>(CHAT_KEY)) ?? emptyChat(room.seats.length);
    return this.chat;
  }

  private async storeChat(chat: Chat): Promise<void> {
    this.chat = chat;
    await this.ctx.storage.put(CHAT_KEY, chat);
  }

  /** A new invitation for `max` players under `code`, the host's picture on it; false if the code is taken. */
  async createInvite(code: string, host: string, name?: string, max = 2, avatar?: string): Promise<boolean> {
    if (await this.load()) return false;
    const invited = createInvite(code, host, this.deps(), name, max);
    // Whoever opens the link sees it even before the host's own page has said hello.
    const room = repicture(invited, host, avatar) ?? invited;
    await this.store(room);
    await this.ctx.storage.setAlarm(room.createdAt + INVITE_TTL);
    this.record(rememberRoom(this.env.DB, room, Date.now()));
    return true;
  }

  /** A game for the players (two to four) the lobby paired; false if the code is taken. */
  async createMatched(code: string, players: string[], names: (string | undefined)[] = []): Promise<boolean> {
    if (await this.load()) return false;
    const room = createMatched(code, players, this.deps(), names);
    await this.store(room);
    await this.ctx.storage.setAlarm(room.updatedAt + IDLE_TTL);
    this.record(rememberRoom(this.env.DB, room, Date.now()));
    return true;
  }

  /**
   * An account takes over the seat an old device id held in this room (the
   * player signed in on that browser and moved their games over). False if
   * the device has no seat here, or the account already has one.
   */
  async adopt(from: string, to: string, name: string): Promise<boolean> {
    const room = await this.load();
    if (!room) return false;
    const seat = room.seats.indexOf(from);
    if (seat === -1 || room.seats.includes(to)) return false;
    const seats = [...room.seats];
    const names = room.seats.map((_, i) => room.names?.[i] ?? null);
    seats[seat] = to;
    names[seat] = cleanName(name);
    const next: Room = { ...room, seats, names };
    await this.store(next);
    this.record(rememberRoom(this.env.DB, next, Date.now()));
    this.broadcast(next);
    return true;
  }

  /** A write to the accounts' database, in the background: a missed record never holds up or breaks a game. */
  private record(write: Promise<void>): void {
    this.ctx.waitUntil(write.catch(() => undefined));
  }

  async summary(code: string, pub: string): Promise<Summary> {
    return summaryOf(await this.load(), code, pub);
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("upgrade required", { status: 426 });
    const who = playerOf(request);
    if (!who) return new Response("no player", { status: 401 });
    const room = await this.load();
    if (this.ctx.getWebSockets().length >= SOCKETS_PER_SEAT * (room ? maxOf(room) : 2)) return new Response("too many connections", { status: 429 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ pub: null, who, count: 0, window: Date.now() } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const attachment = ws.deserializeAttachment() as Attachment;
    const now = Date.now();
    if (now - attachment.window > RATE.window) {
      attachment.window = now;
      attachment.count = 0;
    }
    if (++attachment.count > RATE.max) {
      send(ws, { t: "error", code: "limit" });
      ws.close(1008, "limit");
      return;
    }
    ws.serializeAttachment(attachment);

    const request = parseRoomRequest(raw);
    if (!request) {
      send(ws, { t: "error", code: "bozuk" });
      return;
    }
    const room = await this.load();
    if (!room) {
      send(ws, { t: "error", code: "yok" });
      ws.close(1000, "yok");
      return;
    }

    if (request.t === "hello") {
      if (request.v !== PROTOCOL) {
        send(ws, { t: "error", code: "surum" });
        ws.close(1000, "surum");
        return;
      }
      attachment.pub = attachment.who.pub;
      attachment.name = attachment.who.name;
      ws.serializeAttachment(attachment);
      // A player who changed their name or picture since: the room takes the new one.
      const renamed = rename(room, attachment.pub, attachment.name);
      const changed = repicture(renamed ?? room, attachment.pub, attachment.who.avatar) ?? renamed;
      if (changed) await this.store(changed);
      // The newcomer gets the room; the others learn they're here.
      this.broadcast(changed ?? room);
      // A player gets the chat so far.
      const seat = seatOf(room, attachment.pub);
      if (canChat(room, seat)) send(ws, chatFor(await this.loadChat(room), seat));
      return;
    }
    if (!attachment.pub) {
      send(ws, { t: "error", code: "kimlik" });
      return;
    }
    if (request.t === "say" || request.t === "mute") {
      await this.talk(ws, room, attachment.pub, request);
      return;
    }

    const outcome = handle(room, attachment.pub, request, this.deps(), attachment.name);
    // Taking a seat brings the account's picture to it.
    const pictured = outcome.changed && outcome.room ? repicture(outcome.room, attachment.pub, attachment.who.avatar) : null;
    if (pictured) outcome.room = pictured;
    if (outcome.changed) {
      await this.store(outcome.room);
      // A game begun with only some of the seats, or in a new order: the chat follows its seats.
      if (outcome.room && outcome.reseated) {
        const chat = await this.loadChat(room);
        if (chat.next > 1) await this.storeChat(reseatChat(chat, outcome.reseated));
        else this.chat = emptyChat(outcome.room.seats.length);
      }
      if (outcome.room) this.notify(room, outcome.room);
      if (outcome.room && (outcome.room.seats.length !== room.seats.length || outcome.room.seats.some((pub, i) => pub !== room.seats[i]))) {
        this.record(rememberRoom(this.env.DB, outcome.room, Date.now()));
        // Whoever gave up their seat, or stayed out of a rematch, leaves the room's list.
        const gone = room.seats.filter((pub): pub is string => pub !== null && !outcome.room!.seats.includes(pub));
        if (gone.length) this.record(forgetRoom(this.env.DB, room.code, gone));
      }
      if (outcome.room?.phase === "over" && room.phase !== "over") {
        this.record(recordResult(this.env.DB, outcome.room, Date.now()));
        // A finished room is cleared a week after the game ended, not when the idle clock would have run out.
        await this.ctx.storage.setAlarm(outcome.room.updatedAt + OVER_TTL);
      } else if (outcome.room) {
        // Someone left a game of three or four that goes on: their result is final now.
        const left = leftWith(room, outcome.room);
        if (left.length) this.record(recordResult(this.env.DB, outcome.room, Date.now(), left));
      }
      if (!outcome.room) {
        for (const socket of this.ctx.getWebSockets()) {
          send(socket, { t: "error", code: "iptal" });
          socket.close(1000, "iptal");
        }
        return;
      }
    }
    if (outcome.reply) send(ws, outcome.reply);
    const current = outcome.room ?? room;
    if (outcome.broadcast) this.broadcast(current);
    else if (outcome.resend) send(ws, stateFor(current, attachment.pub, this.online(current)));
    if (outcome.nudge !== undefined) this.nudge(current, outcome.nudge, seatOf(current, attachment.pub)!);
    // The game has begun and the players may talk now, or the seats moved under the lines: everyone gets the chat anew.
    if (outcome.room && chatResent(room, outcome.room)) {
      const chat = await this.loadChat(outcome.room);
      for (const socket of this.ctx.getWebSockets()) {
        const seat = seatOf(outcome.room, (socket.deserializeAttachment() as Attachment).pub);
        if (canChat(outcome.room, seat)) send(socket, chatFor(chat, seat));
      }
    }
  }

  /**
   * A chat line or a mute. A line goes to every player's screen — not to one
   * who muted the others — and, to each who has none open, by push, now and
   * then. A mute sends the seat its chat as it now sees it.
   */
  private async talk(ws: WebSocket, room: Room, pub: string, request: Extract<RoomRequest, { t: "say" | "mute" }>): Promise<void> {
    const seat = seatOf(room, pub);
    if (!canChat(room, seat)) return;
    const chat = await this.loadChat(room);
    const sockets = this.ctx.getWebSockets().map((socket) => ({ socket, seat: seatOf(room, (socket.deserializeAttachment() as Attachment).pub) }));
    if (request.t === "mute") {
      const next = mute(chat, seat, request.on);
      if (next) await this.storeChat(next);
      for (const to of sockets) if (to.seat === seat) send(to.socket, chatFor(next ?? chat, seat));
      return;
    }
    const now = Date.now();
    const result = say(chat, seat, request.text, now);
    if ("refused" in result) {
      send(ws, { t: "sayRefused", wait: result.refused });
      return;
    }
    let next = result.chat;
    for (let other = 0; other < room.seats.length; other++) {
      if (other === seat) continue;
      const away = !sockets.some((to) => to.seat === other);
      if (away && this.reachable(room, other) && pushDue(next, other, now)) {
        next = pushed(next, other, now);
        const notice = { title: nameAt(room, seat) ?? "Rakibin", body: result.line.text, url: `#/oda/${room.code}`, tag: `${room.code}:sohbet` };
        this.deliver(room, other, notice);
      }
    }
    await this.storeChat(next);
    for (const to of sockets) {
      if (to.seat === seat || (to.seat !== null && !next.muted[to.seat])) send(to.socket, { t: "said", line: result.line });
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.gone(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.gone(ws);
  }

  /** A socket went away: finish closing it, and tell the others their opponent left. */
  private async gone(ws: WebSocket): Promise<void> {
    try {
      ws.close(1000, "bye");
    } catch {
      // already closed
    }
    const room = await this.load();
    if (room) this.broadcast(room, ws);
  }

  async alarm(): Promise<void> {
    const room = await this.load();
    if (!room) {
      await this.ctx.storage.deleteAll();
      return;
    }
    const result = onAlarm(room, Date.now());
    if (result.changed) await this.store(result.room);
    if (result.room?.phase === "over" && room.phase !== "over") this.record(recordResult(this.env.DB, result.room, Date.now()));
    if (!result.room) {
      for (const socket of this.ctx.getWebSockets()) {
        send(socket, { t: "error", code: "yok" });
        socket.close(1000, "yok");
      }
      return;
    }
    if (result.next !== null) await this.ctx.storage.setAlarm(result.next);
    if (result.changed) this.broadcast(result.room);
  }

  /** A nudge from `from`: a shake on every screen the seat has open, or — if it has none — a push. */
  private nudge(room: Room, seat: number, from: number): void {
    const target = room.seats[seat];
    const sockets = this.ctx.getWebSockets().filter((ws) => (ws.deserializeAttachment() as Attachment).pub === target);
    for (const ws of sockets) send(ws, { t: "nudge", from });
    if (sockets.length === 0 && this.reachable(room, seat)) {
      const notice = { title: "Dürtüldün", body: `${nameAt(room, from) ?? "Rakibin"} seni dürttü. Sıra sende.`, url: `#/oda/${room.code}`, tag: room.code };
      this.deliver(room, seat, notice);
    }
  }

  /** Tells the players who aren't here what changed, by push, if they asked for notices. */
  private notify(before: Room, after: Room): void {
    const online = this.online(after);
    for (const { seat, notice } of noticesFor(before, after)) {
      if (!online[seat]) this.deliver(after, seat, notice);
    }
  }

  private targets(room: Room, seat: number): ReturnType<typeof targetsFor> {
    return targetsFor(room, seat, { vapid: !!this.env.HARFIYEN_VAPID, fcm: fcmFrom() !== null });
  }

  /** Whether a notice to `seat` has anywhere to go. */
  private reachable(room: Room, seat: number): boolean {
    const to = this.targets(room, seat);
    return to.push !== null || to.fcm !== null;
  }

  /** The notice to every place `seat` asked for notices: its browser and its phone are told independently. */
  private deliver(room: Room, seat: number, notice: Notice): void {
    const to = this.targets(room, seat);
    if (to.push) this.ctx.waitUntil(this.push(seat, to.push, notice));
    if (to.fcm) this.ctx.waitUntil(this.sendFcm(seat, to.fcm, notice));
  }

  private async sendFcm(seat: number, token: string, notice: Notice): Promise<void> {
    const sender = fcmFrom();
    if (!sender) return;
    // Gone for good: the app was uninstalled or its token replaced.
    if ((await sender.send(token, notice)) === "gone") {
      const room = await this.load();
      if (room?.fcm?.[seat] === token) {
        const next = [...room.fcm];
        next[seat] = null;
        await this.store({ ...room, fcm: next });
      }
    }
  }

  private async push(seat: number, sub: PushSub, notice: Notice): Promise<void> {
    const keys = vapidFrom(this.env);
    if (!keys) return;
    try {
      const response = await fetch(sub.endpoint, await pushRequest(sub, notice, await keys, PUSH_SUBJECT, Date.now()));
      // Gone for good: the browser unsubscribed or the subscription expired.
      if (response.status === 404 || response.status === 410) {
        const room = await this.load();
        if (room?.push?.[seat]?.endpoint === sub.endpoint) {
          const push = [...room.push];
          push[seat] = null;
          await this.store({ ...room, push });
        }
      }
    } catch {
      // A push that doesn't go out is a notice missed, nothing more.
    }
  }

  /** Which seats have a socket open, leaving out one that is on its way out. */
  private online(room: Room, leaving?: WebSocket): boolean[] {
    const pubs = new Set(
      this.ctx
        .getWebSockets()
        .filter((ws) => ws !== leaving)
        .map((ws) => (ws.deserializeAttachment() as Attachment).pub),
    );
    return room.seats.map((seat) => seat !== null && pubs.has(seat));
  }

  /** Everyone gets the room as they see it. */
  private broadcast(room: Room, leaving?: WebSocket): void {
    const online = this.online(room, leaving);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === leaving) continue;
      const { pub } = ws.deserializeAttachment() as Attachment;
      if (pub) send(ws, stateFor(room, pub, online));
    }
  }
}

function send(ws: WebSocket, message: RoomMessage): void {
  try {
    ws.send(JSON.stringify(message));
  } catch {
    // The socket closed under us; the close handler will tidy up.
  }
}
