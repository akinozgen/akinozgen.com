import { createContext, useContext } from "react";
import { splitName, tellingWords } from "../game/names.ts";

/**
 * A seat's colour on screen, as a class suffix and a CSS variable: the
 * player is always `you`, the next seat round the table `bot`, then `third`
 * and `fourth`.
 */
export type Tone = "you" | "bot" | "third" | "fourth";

const TONES: readonly Tone[] = ["bot", "third", "fourth"];

/**
 * Who sits where, for every label on screen. Against the computer the
 * player is seat 0 and the others are the computer; online, any seat can be
 * the player's, and the others have names.
 */
export interface Players {
  me: number;
  /** Everyone else, in turn order from the seat after the player's. */
  others: number[];
  /** The full name for a seat: "Sen" for the player. */
  name: (seat: number) => string;
  /** A short one, for the narrowest screens. */
  short: (seat: number) => string;
  /** Each seat's colour. */
  tone: (seat: number) => Tone;
  /** The other side is the computer. */
  bot: boolean;
  /** Which seats are connected right now; online only. */
  online?: readonly boolean[];
}

/** Every seat but `me`, in turn order from the one after it. */
function othersOf(me: number, seats: number): number[] {
  return Array.from({ length: seats - 1 }, (_, i) => (me + 1 + i) % seats);
}

function toneOf(me: number, others: readonly number[]): (seat: number) => Tone {
  return (seat) => (seat === me ? "you" : (TONES[others.indexOf(seat)] ?? "bot"));
}

/** The player in seat 0 and `bots` computers after: one is "Bilgisayar", more are numbered. */
export function botPlayers(bots = 1): Players {
  const others = othersOf(0, bots + 1);
  return {
    me: 0,
    others,
    name: (seat) => (seat === 0 ? "Sen" : bots === 1 ? "Bilgisayar" : `Bilgisayar ${seat}`),
    short: (seat) => (seat === 0 ? "Sen" : bots === 1 ? "Rakip" : `Bot ${seat}`),
    tone: toneOf(0, others),
    bot: true,
  };
}

export const BOT_PLAYERS: Players = botPlayers(1);

/**
 * Players for an online game: `names` per seat, the player's own replaced
 * by "Sen". `full` names with their numbers, when there are any, tell apart
 * two players of the same name on a phone's chips.
 */
export function onlinePlayers(me: number, names: readonly string[], online?: readonly boolean[], full?: readonly (string | null)[]): Players {
  const others = othersOf(me, Math.max(2, names.length));
  const many = others.length > 1;
  const shorts = many ? shortNames(others.map((seat) => full?.[seat] ?? names[seat] ?? "Rakip")) : [];
  return {
    me,
    others,
    name: (seat) => (seat === me ? "Sen" : (names[seat] ?? "Rakip")),
    // Two of them: "Rakip" says who. More: a short name for each, none the same as another's.
    short: (seat) => (seat === me ? "Sen" : many ? (shorts[others.indexOf(seat)] ?? "Rakip") : "Rakip"),
    tone: toneOf(me, others),
    bot: false,
    online,
  };
}

/**
 * Giving up is leaving: online at a table of three or four, where the game
 * goes on without the one who goes. Against the computer it ends the game,
 * and is giving up as ever.
 */
export const leavingTable = (players: Players): boolean => players.others.length > 1 && !players.bot;

/** The longest word a chip shows whole. */
export const SHORT_MAX = 6;

/** A word as a chip shows it: whole up to SHORT_MAX letters, else cut with a dot. */
function cut(word: string, max = SHORT_MAX): string {
  const letters = [...word];
  return letters.length <= max ? word : `${letters.slice(0, max - 1).join("")}.`;
}

/**
 * Short names for the others at a table, one a name ("Neşeli Kirpi #4821"
 * or just its words), each different from the rest: the name's telling word
 * (see `tellingWords`), whole if it's short. Two that come out the same try
 * their other word; still the same, the account's number tells them apart.
 */
export function shortNames(names: readonly string[]): string[] {
  const parts = names.map((name) => {
    const { base, number } = splitName(name);
    return { words: tellingWords(base), number };
  });
  const out = parts.map(({ words }) => cut(words[0] ?? "Rakip"));
  const clashes = (i: number): boolean => out.some((other, j) => j !== i && other.toLocaleLowerCase("tr") === out[i].toLocaleLowerCase("tr"));
  // The other word, for those that clash.
  const clashing = out.map((_, i) => clashes(i));
  clashing.forEach((clash, i) => {
    if (clash && parts[i].words[1]) out[i] = cut(parts[i].words[1]);
  });
  // Still the same: the number's last digits.
  const still = out.map((_, i) => clashes(i));
  still.forEach((clash, i) => {
    if (!clash) return;
    const tail = parts[i].number.slice(-2) || String(i + 1);
    out[i] = `${cut(parts[i].words[0] ?? "Rakip", SHORT_MAX - tail.length).replace(/\.$/, "")}${tail}`;
  });
  return out;
}

/** The first few letters of a name, for a chip on a phone. */
export function shorten(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return first.length <= 5 ? first : `${first.slice(0, 4)}.`;
}

const PlayersContext = createContext<Players>(BOT_PLAYERS);

export const PlayersProvider = PlayersContext.Provider;

export function usePlayers(): Players {
  return useContext(PlayersContext);
}
