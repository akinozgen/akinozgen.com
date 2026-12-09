import type { Queue } from "./protocol.ts";

/**
 * Who the lobby pairs, as a pure function of who is looking. Two queues: a
 * game for two pairs the first two accounts; a table pairs four as soon as
 * four look, or three once one of them asks to go ahead.
 */

/** One socket in the lobby that has asked for a game. */
export interface Looking {
  pub: string;
  since: number;
  n: Queue;
}

/** The longest-waiting socket of each account in `queue`, oldest first. */
function queued(looking: readonly Looking[], queue: Queue): number[] {
  const seen = new Set<string>();
  return looking
    .map((seeker, i) => ({ seeker, i }))
    .filter(({ seeker }) => seeker.n === queue)
    .sort((a, b) => a.seeker.since - b.seeker.since || a.i - b.i)
    .flatMap(({ seeker, i }) => {
      if (seen.has(seeker.pub)) return [];
      seen.add(seeker.pub);
      return [i];
    });
}

/** Accounts looking in `queue` right now. */
export const lookingIn = (looking: readonly Looking[], queue: Queue): number => queued(looking, queue).length;

/**
 * The sockets (indexes into `looking`) to put in a room now that `me` has
 * asked for a game — or, with `go`, asked to begin a table of three — or null
 * to keep waiting. `me` is always among them; the others are whoever has
 * waited longest, one socket per account. A game for two lists the partner
 * first.
 */
export function matchFor(looking: readonly Looking[], me: number, go = false): number[] | null {
  const self = looking[me];
  if (!self) return null;
  const others = queued(looking, self.n).filter((i) => looking[i]!.pub !== self.pub);
  if (self.n === 2) return others.length >= 1 ? [others[0]!, me] : null;
  if (others.length >= 3) return [...others.slice(0, 3), me];
  if (go && others.length === 2) return [...others, me];
  return null;
}

/** What the lobby keeps on each socket, so it survives the object sleeping. */
export interface Seeker {
  /** The account, once it has asked for a game. */
  pub: string | null;
  /** The account, as the router named it when the socket opened. */
  who: { pub: string; name: string };
  since: number;
  /** The queue it looks in, once it has asked. */
  n?: Queue;
  /** Picked for a room that is being made: out of the queue, its messages ignored. */
  claimed?: true;
}

/** Whether a socket is in a queue: it has asked, and isn't already on its way to a room. */
export const inQueue = (seeker: Seeker): boolean => seeker.pub !== null && !seeker.claimed;

/**
 * Pairs `me` with whoever it can be paired with now and has the room made.
 * The picked sockets are claimed before the room is asked for — making it
 * waits on another object, and the lobby takes new messages meanwhile, so
 * nobody may be picked twice — and let go again if no room could be made.
 * Null: nobody to pair with yet; `failed`: no room could be made.
 */
export async function pairUp<S>(
  sockets: readonly S[],
  me: S,
  go: boolean,
  read: (socket: S) => Seeker,
  write: (socket: S, seeker: Seeker) => void,
  create: (players: string[], names: string[]) => Promise<string | null>,
): Promise<{ code: string; picked: S[] } | "failed" | null> {
  const queue = sockets.filter((socket) => inQueue(read(socket)));
  const seekers = queue.map(read);
  const at = queue.indexOf(me);
  if (at === -1) return null;
  const indexes = matchFor(
    seekers.map((s) => ({ pub: s.pub!, since: s.since, n: s.n ?? 2 })),
    at,
    go,
  );
  if (!indexes) return null;
  const picked = indexes.map((i) => queue[i]!);
  indexes.forEach((i) => write(queue[i]!, { ...seekers[i]!, claimed: true }));
  let code: string | null = null;
  try {
    code = await create(
      indexes.map((i) => seekers[i]!.pub!),
      indexes.map((i) => seekers[i]!.who.name),
    );
  } finally {
    if (code === null) indexes.forEach((i) => write(queue[i]!, seekers[i]!));
  }
  return code === null ? "failed" : { code, picked };
}
