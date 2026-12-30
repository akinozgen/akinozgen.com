import { describe, expect, it } from "vitest";
import { routeOf, sectionOf } from "../src/sections.ts";

describe("routeOf", () => {
  it("reads the route after the hash", () => {
    expect(routeOf("#/esle/3")).toBe("/esle/3");
    expect(routeOf("#/")).toBe("/");
  });
  it("takes no hash as the first section", () => {
    expect(routeOf("")).toBe("/");
    expect(routeOf("#")).toBe("/");
  });
});

describe("sectionOf", () => {
  it.each([
    ["/", "dersler"],
    ["/ders/artikel-1", "dersler"],
    ["/esle", "oyunlar"],
    ["/esle/2", "oyunlar"],
    ["/oyun/blok-1", "oyunlar"],
    ["/cogul/4", "oyunlar"],
    ["/istatistik", "istatistik"],
    ["/ayarlar", "ayarlar"],
  ] as const)("%s is under %s", (route, section) => {
    expect(sectionOf(route)).toBe(section);
  });
  it("does not take a route that only starts like a game", () => {
    expect(sectionOf("/esleme")).toBe("dersler");
  });
});
