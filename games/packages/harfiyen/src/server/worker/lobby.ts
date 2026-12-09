import { DurableObject } from "cloudflare:workers";
import { newCode } from "../codes.ts";
import { inQueue, lookingIn, pairUp, type Seeker } from "../match.ts";
import { type LobbyMessage, parseLobbyRequest, PROTOCOL } from "../protocol.ts";
import type { HarfiyenEnv } from "./env.ts";
import { playerOf } from "./room.ts";

/** Nobody waits in a queue longer than this many others; past it, try later. */
const MAX_SEEKERS = 200;

/**
 * The one lobby: browsers looking for others to play right now. It writes
 * nothing to storage and sets no alarm — the queues are the open sockets
 * themselves, and their attachments survive the object sleeping. Two queues
 * (see match.ts): a game for two pairs two devices at once; a table pairs
 * four, or three once one of them says go. A room is made for them, and each
 * is told where to go.
 */
export class HarfiyenLobby extends DurableObject<HarfiyenEnv> {
  constructor(ctx: DurableObjectState, env: HarfiyenEnv) {
    super(ctx, env);
    // Searching can take a while; keep-alive pings are answered without waking the lobby.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("upgrade required", { status: 426 });
    const who = playerOf(request);
    if (!who) return new Response("no player", { status: 401 });
    if (this.ctx.getWebSockets().length >= MAX_SEEKERS) return new Response("lobby full", { status: 429 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ pub: null, who, since: Date.now() } satisfies Seeker);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const request = parseLobbyRequest(raw);
    const seeker = ws.deserializeAttachment() as Seeker;
    // Already on its way to a room: whatever it says now changes nothing.
    if (seeker.claimed) return;
    if (request?.t === "go") {
      // Only at a table, after asking; anything else is a browser misbehaving.
      if (seeker.pub === null || seeker.n !== 4) {
        send(ws, { t: "error", code: "bozuk" });
        ws.close(1008, "lobby");
        return;
      }
      if (!(await this.pair(ws, true))) this.counts();
      return;
    }
    if (!request || seeker.pub) {
      send(ws, { t: "error", code: request ? "limit" : "bozuk" });
      ws.close(1008, "lobby");
      return;
    }
    if (request.v !== PROTOCOL) {
      send(ws, { t: "error", code: "surum" });
      ws.close(1000, "surum");
      return;
    }
    ws.serializeAttachment({ ...seeker, pub: seeker.who.pub, since: Date.now(), n: request.n ?? 2 } satisfies Seeker);
    if (!(await this.pair(ws, false))) this.counts();
  }

  /** Puts `ws` in a room with whoever it can be paired with now; false if nobody yet. */
  private async pair(ws: WebSocket, go: boolean): Promise<boolean> {
    const result = await pairUp(
      this.ctx.getWebSockets(),
      ws,
      go,
      (socket) => socket.deserializeAttachment() as Seeker,
      (socket, seeker) => {
        try {
          socket.serializeAttachment(seeker);
        } catch {
          // closed meanwhile: nothing left to keep
        }
      },
      async (players, names) => {
        for (let attempt = 0; attempt < 4; attempt++) {
          const code = newCode(Math.random);
          const room = this.env.HARFIYEN_ROOM.get(this.env.HARFIYEN_ROOM.idFromName(code));
          if (await room.createMatched(code, players, names)) return code;
        }
        return null;
      },
    ).catch(() => "failed" as const);
    if (result === null) return false;
    if (result === "failed") {
      // Everyone picked is back in the queue; this one hears it went wrong.
      send(ws, { t: "error", code: "limit" });
      this.counts();
      return true;
    }
    for (const socket of result.picked) {
      send(socket, { t: "matched", code: result.code });
      socket.close(1000, "matched");
    }
    this.counts(result.picked);
    return true;
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    try {
      ws.close(1000, "bye");
    } catch {
      // already closed
    }
    this.counts([ws]);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  /** Tells everyone looking how many are looking in their queue. */
  private counts(leaving: WebSocket[] = []): void {
    const sockets = this.ctx.getWebSockets().filter((ws) => !leaving.includes(ws) && inQueue(ws.deserializeAttachment() as Seeker));
    const looking = sockets.map((ws) => {
      const s = ws.deserializeAttachment() as Seeker;
      return { pub: s.pub!, since: s.since, n: s.n ?? 2 };
    });
    const counts = { 2: lookingIn(looking, 2), 4: lookingIn(looking, 4) };
    sockets.forEach((ws, i) => send(ws, { t: "waiting", seekers: counts[looking[i]!.n] }));
  }
}

function send(ws: WebSocket, message: LobbyMessage): void {
  try {
    ws.send(JSON.stringify(message));
  } catch {
    // closed under us
  }
}
