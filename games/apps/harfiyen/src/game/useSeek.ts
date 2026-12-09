import { type ErrorCode, type LobbyMessage, PROTOCOL, type Queue } from "@harfiyen/engine";
import { useCallback, useEffect, useRef, useState } from "react";
import { sessionLost } from "./session.ts";
import { type Link, type LinkState, openLink, type SocketConstructor, socketUrl } from "./socket.ts";

/** After this long without a partner, the other ways to play are offered beside the search. */
export const FALLBACK_AFTER = 20_000;

/** At a table, this many looking may begin without waiting for a fourth. */
export const GO_WITH = 3;

export interface Seek {
  searching: boolean;
  /** What is looked for: a game for two, or a table of three or four. */
  queue: Queue;
  /** Everyone looking in this queue right now, this player included; null until the lobby says. */
  seekers: number | null;
  /** Seconds since the search began. */
  elapsed: number;
  connection: LinkState;
  error: ErrorCode | null;
  start: (queue?: Queue) => void;
  stop: () => void;
  /** At a table with three looking: begin with them rather than wait for a fourth. */
  go: () => void;
}

/**
 * Looking for a random opponent, or a table of three or four: the lobby's
 * socket, open while the search lasts. Pairing hands back a room code; the search never gives up by
 * itself — after a while the other ways to play are offered beside it.
 */
export function useSeek(onMatched: (code: string) => void, options: { WebSocket?: SocketConstructor } = {}): Seek {
  const [searching, setSearching] = useState(false);
  const [queue, setQueue] = useState<Queue>(2);
  const [seekers, setSeekers] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [connection, setConnection] = useState<LinkState>("closed");
  const [error, setError] = useState<ErrorCode | null>(null);
  const link = useRef<Link | null>(null);
  const matched = useRef(onMatched);
  matched.current = onMatched;
  const WebSocketImpl = options.WebSocket;

  const stop = useCallback(() => {
    link.current?.close();
    link.current = null;
    setSearching(false);
    setSeekers(null);
    setConnection("closed");
  }, []);

  const start = useCallback((wanted: Queue = 2) => {
    if (link.current) return;
    setQueue(wanted);
    setError(null);
    setSeekers(null);
    setElapsed(0);
    setSearching(true);
    link.current = openLink<LobbyMessage>({
      url: socketUrl("/api/harfiyen/ws/lobi"),
      // A game for two asks as it always has; a table says so.
      greeting: () => (wanted === 4 ? { t: "seek", v: PROTOCOL, n: 4 } : { t: "seek", v: PROTOCOL }),
      final: ["surum", "kapali", "oturum"],
      WebSocket: WebSocketImpl,
      onState: setConnection,
      onMessage: (message) => {
        if (message.t === "waiting") setSeekers(message.seekers);
        else if (message.t === "matched") {
          link.current?.close();
          link.current = null;
          setSearching(false);
          matched.current(message.code);
        } else if (message.t === "error") {
          setError(message.code);
          if (message.code === "surum" || message.code === "kapali" || message.code === "oturum") {
            link.current = null;
            setSearching(false);
          }
          if (message.code === "oturum") sessionLost();
        }
      },
    });
  }, [WebSocketImpl]);

  useEffect(() => {
    if (!searching) return;
    const began = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - began) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [searching]);

  const go = useCallback(() => {
    if (queue === 4 && seekers !== null && seekers >= GO_WITH) link.current?.send({ t: "go" });
  }, [queue, seekers]);

  // Leaving the page ends the search.
  useEffect(() => () => link.current?.close(), []);

  return { searching, queue, seekers, elapsed, connection, error, start, stop, go };
}
