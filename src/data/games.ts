export interface Game {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  year: string;
  tags: string[];
}

/** Everything under /games. The sources live in this repo under games/. */
export const games: Game[] = [
  {
    slug: "deutschlab",
    name: "deutschlab",
    tagline: "der, die, das",
    description:
      "Learn which German nouns take der, die or das in short lessons, then put it to work: sort words by article, add the plural endings, and keep up with two arcade games. Explained in Turkish, played in German.",
    year: "2026",
    tags: ["language", "in Turkish", "German"],
  },
  {
    slug: "bora",
    name: "Bora · Gece Vardiyası",
    tagline: "the night shift",
    description:
      "A pixel adventure in two parts. Find the missing fuse in Depo 07 and get the shutter up, then round up three cats on the waterfront and hold the pier until the last ferry comes in. Your flashlight is the only thing the shadows mind.",
    year: "2026",
    tags: ["adventure", "in Turkish", "WebGL"],
  },
  {
    slug: "ortak",
    name: "ortak",
    tagline: "five clues, one word",
    description:
      "A daily word puzzle in Turkish. Find the word that goes before all five clues. Each miss turns over another card and brings a new hint: the topic, the first letter, a short description. Keep playing in endless mode.",
    year: "2026",
    tags: ["daily", "word game", "in Turkish"],
  },
  {
    slug: "harfiyen",
    name: "harfiyen",
    tagline: "every letter counts",
    description:
      "A word game in Turkish: seven tiles, a board of double and triple squares and a ★ worth 25. Play up to three computers that only use words people know, or friends online, two to four to a table, a move at a time.",
    year: "2026",
    tags: ["word game", "in Turkish", "online"],
  },
  {
    slug: "sizele",
    name: "sizele",
    tagline: "the map is lying",
    description:
      "A daily size game on the map everyone grew up with — Mercator, which lies. How many Turkeys fit into Greenland? Guess, then watch the country slide across the globe to its true size.",
    year: "2026",
    tags: ["daily", "geography", "five languages"],
  },
  {
    slug: "tessle",
    name: "tessle",
    tagline: "piece the map together",
    description:
      "A daily map jigsaw. A handful of neighbouring countries, cut along their borders, scattered and turned — drag them, turn them, and fit the map back together.",
    year: "2026",
    tags: ["daily", "geography", "five languages"],
  },
  {
    slug: "vexle",
    name: "vexle",
    tagline: "name the flag",
    description:
      "A daily flag game. Each guess turns over one tile of the flag, and a compass points from your last guess towards the answer — how far, which way, how close.",
    year: "2026",
    tags: ["daily", "flags", "five languages"],
  },
  {
    slug: "travelle",
    name: "travelle",
    tagline: "walk the borders",
    description:
      "A daily geography game. Two countries, and you name the ones that link them by land — every border on a globe built from Natural Earth, exclaves, bridges and all.",
    year: "2026",
    tags: ["daily", "geography", "five languages"],
  },
  {
    slug: "belediye",
    name: "Çaylar Belediyeden",
    tagline: "tea's on the town hall",
    description:
      "You're the mayor of Karakavak, a made-up Anatolian town. Swipe each memo left or right and keep the people, the treasury, the shopkeepers and Ankara on side — with an election every five years.",
    year: "2026",
    tags: ["card game", "in Turkish", "works offline"],
  },
];
