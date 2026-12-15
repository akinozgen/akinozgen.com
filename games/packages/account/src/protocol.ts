/**
 * The account API, as browsers and the Worker share it. Every call is a
 * GET (the site's firewall lets nothing else through) from a page of this
 * site, with the header `X-Hesap: 1`: a page elsewhere can't add that
 * header without the browser asking first, and the Worker doesn't answer
 * that question, so none of these can be called from another site.
 *
 *   GET /api/hesap/ben                     → {user: User | null}
 *   GET /api/hesap/giris   Authorization: Bearer <Firebase ID token>
 *                          [X-Hesap-Onay: <CONSENT_VERSION>]
 *                                          → {user} and the session cookie; for a Firebase user with
 *                                            no account yet, 403 `onay` unless the header says the
 *                                            player is 18 or older and has read this version of the notice
 *   GET /api/hesap/cikis                   → {ok: true}, the cookie cleared
 *   GET /api/hesap/ad      X-Hesap-Ad: <name, URI-encoded>
 *                                          → {user}; an empty name puts the default back
 *   GET /api/hesap/resim   X-Hesap-Resim: <one of AVATARS>
 *                                          → {user}; empty puts the letter badge back
 *   GET /api/hesap/siralama X-Hesap-Siralama: 1 | 0
 *                                          → {user}: listed on the games' leaderboards, or not
 *   GET /api/hesap/liste?oyun=<BoardGame>&tablo=<board id>[&gun=<YYYY-MM-DD>]
 *                                          → Board; signed out too, without `me`
 *   GET /api/hesap/sil                     → {ok: true}: the account and all it holds are gone
 *   GET /api/hesap/kayitlar?oyun=<game>    → {plays: PlayRecord[], imported: Imported | null}
 *                                            the account's finished puzzles in one game, newest first
 *   GET /api/hesap/aktar?oyun=<game>   X-Hesap-Veri: <the device's stats, JSON, URI-encoded, ≤ 4 KB>
 *                                          → {imported: boolean}: kept once per game, the first time
 *
 * Names and stats travel in headers, not the query, so they stay out of
 * request logs.
 *
 * Errors are `{error: AccountError}` with a 4xx status.
 *
 * The session is an HttpOnly cookie: page code can neither read nor write
 * it. Firebase is only the way in: once the Worker has checked Firebase's
 * token and set the cookie, the page signs out of Firebase again.
 */

/** The header every account call carries. */
export const ACCOUNT_HEADER = "X-Hesap";
/** The header a new name travels in. */
export const NAME_HEADER = "X-Hesap-Ad";
/** The header a chosen picture travels in. */
export const AVATAR_HEADER = "X-Hesap-Resim";
/** The header a device's stats travel in, to be imported. */
export const DATA_HEADER = "X-Hesap-Veri";
/** The header that carries a new player's consent: the version of the privacy notice they read. */
export const CONSENT_HEADER = "X-Hesap-Onay";
/** The privacy notice (/gizlilik/) a new account agrees to, by the date it took effect. */
export const CONSENT_VERSION = "2026-10-16";
/** How old a player must say they are to open an account. */
export const MIN_AGE = 18;

/** The games whose puzzles an account keeps (see migrations/0003_plays.sql). */
export const PUZZLE_GAMES = ["travelle", "vexle", "tessle", "sizele", "ortak"] as const;
export type PuzzleGame = (typeof PUZZLE_GAMES)[number];

/** A finished puzzle as the account keeps it: the game's own summary of the server's verdict. */
export interface PlayRecord<Result = unknown> {
  /** "d:2026-10-15" for a day's puzzle, "e:<round>" for an endless one. */
  puzzle: string;
  result: Result;
  startedAt: number;
  finishedAt: number;
}

/** What the device had recorded before the account, as it sent it: its word, not the server's. */
export interface Imported<Stats = unknown> {
  stats: Stats;
  importedAt: number;
}

/**
 * The pictures a player can pick instead of the letter badge: the animals
 * the default names are drawn from. The images live with the account's page
 * code (client/avatars/); an id dropped from here falls back to the letter.
 */
export const AVATARS = ["kirpi", "baykus", "tilki", "kedi", "marti"] as const;
export type AvatarId = (typeof AVATARS)[number];

export const isAvatar = (value: unknown): value is AvatarId => (AVATARS as readonly unknown[]).includes(value);

/** The header a player's answer about the leaderboards travels in: "1" to be listed, "0" not. */
export const BOARD_HEADER = "X-Hesap-Siralama";

/** The games with leaderboards: the daily puzzles, and harfiyen's games against people. */
export type BoardGame = PuzzleGame | "harfiyen";

/**
 * A leaderboard. "day" ranks one day's puzzle: the best result first, the
 * quicker one on a tie. "week" ranks the last seven days of an endless mode
 * (or of harfiyen's games): the most solved, or won, first. `hard` keeps to
 * results played in hard mode; `table` to harfiyen's games of three or four.
 */
export interface BoardDef {
  id: string;
  span: "day" | "week";
  hard?: boolean;
  table?: boolean;
}

const day = { id: "gunluk", span: "day" } as const;
const dayHard = { id: "gunluk-zor", span: "day", hard: true } as const;
const week = { id: "sonsuz", span: "week" } as const;
const weekHard = { id: "sonsuz-zor", span: "week", hard: true } as const;

/** Every game's boards, in the order its tabs show them. */
export const BOARDS: Record<BoardGame, readonly BoardDef[]> = {
  ortak: [day, week],
  travelle: [day, week, weekHard],
  vexle: [day, dayHard, week, weekHard],
  tessle: [day, dayHard, week, weekHard],
  sizele: [day, week],
  harfiyen: [
    { id: "ikili", span: "week" },
    { id: "masa", span: "week", table: true },
  ],
};

export const boardOf = (game: string | null, id: string | null): BoardDef | null =>
  (game !== null && Object.hasOwn(BOARDS, game) ? BOARDS[game as BoardGame].find((board) => board.id === id) : undefined) ?? null;

/** How many lines a board shows, at most, above the player's own. */
export const BOARD_TOP = 10;

/** One player on a board. Which numbers are there depends on the board (see BoardDef). */
export interface BoardEntry {
  rank: number;
  name: string;
  avatar: AvatarId | null;
  /** A day's puzzle: solved or not, in how many guesses, hints taken, the score, seconds from start to end. */
  won?: boolean;
  guesses?: number;
  hints?: number;
  score?: number;
  seconds?: number;
  /** A week: rounds solved (games won), rounds finished (games played), and the best score of them. */
  wins?: number;
  played?: number;
  best?: number;
}

export interface Board {
  /** The first BOARD_TOP of the players who said yes. */
  top: BoardEntry[];
  /** How many players who said yes are on it. */
  players: number;
  /**
   * The signed-in player's own line, if they have played. `listed`: they said
   * yes, so others see it; otherwise the rank says where they would be.
   */
  me: (BoardEntry & { listed: boolean }) | null;
}

export interface User {
  /** As others see it: "Neşeli Kirpi #4821". */
  name: string;
  /** The words in use: the player's own, or the account's default. */
  base: string;
  /** The account's number, the part of its name that never changes: "4821". */
  tag: string;
  /** The player's own words; null while the default stands. */
  chosen: string | null;
  /** The picked picture; null (or missing, from a page cached before pictures) shows the letter. */
  avatar?: AvatarId | null;
  /** On the games' leaderboards: true, false, or null while never asked (missing from older pages). */
  leaderboard?: boolean | null;
  email: string | null;
  /** How they signed in: "google.com" or "password". */
  provider: string;
  createdAt: number;
}

export type AccountError =
  /** No session, or it ran out: sign in. */
  | "oturum"
  /** Firebase's token didn't check out (forged, expired, another project's). */
  | "token"
  /** The sign-in was too long ago to start a session from: sign in again. */
  | "eski"
  /** An email-and-password account whose address isn't verified yet. */
  | "dogrulanmadi"
  /** No account for this Firebase user yet, and no consent to open one. */
  | "onay"
  /** A name that isn't fit to show. */
  | "ad"
  /** A picture that isn't one of AVATARS. */
  | "resim"
  /** A leaderboard answer other than 1 or 0. */
  | "siralama"
  /** Not from a page of this site, or without the header. */
  | "koken"
  | "yok";
