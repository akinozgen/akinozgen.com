/** The game's four sections, as its own tabs name them, and the routes (after "#") that belong to each. */
export const SECTIONS = [
  { id: "dersler", name: "Dersler", path: "/" },
  { id: "oyunlar", name: "Oyunlar", path: "/esle" },
  { id: "istatistik", name: "İstatistik", path: "/istatistik" },
  { id: "ayarlar", name: "Ayarlar", path: "/ayarlar" },
] as const;

export type SectionId = (typeof SECTIONS)[number]["id"];

/** The route in a location hash: "#/esle/3" → "/esle/3", "" → "/". */
export function routeOf(hash: string): string {
  return hash.replace(/^#/, "") || "/";
}

/**
 * The section a route is in. A lesson (/ders/…) is under Dersler; the games,
 * full screen in the game (/esle/…, /oyun/…, /cogul/…), under Oyunlar.
 */
export function sectionOf(route: string): SectionId {
  if (route === "/istatistik") return "istatistik";
  if (route === "/ayarlar") return "ayarlar";
  if (/^\/(esle|oyun|cogul)(\/|$)/.test(route)) return "oyunlar";
  return "dersler";
}
