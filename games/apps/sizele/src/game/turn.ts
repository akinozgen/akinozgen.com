import type { Result, RoundInfo, Shape } from "@sizele/data/client";

/**
 * Rounds as the page asks them: how many of the smaller country fit inside
 * the bigger one, so every answer is one or more and never a fraction. The
 * server deals a unit and a target either way round and judges target ÷
 * unit; a round whose target is the smaller is turned round for the page,
 * and its guess turned back on the way out. What is saved and sent stays as
 * the server deals it, so games already played read the same.
 */

const EARTH_RADIUS = 6_371_008.8;
const rad = Math.PI / 180;

/** A ring's area on the sphere, in m²: flat [lon, lat, …] in degrees. */
function ringArea(ring: readonly number[]): number {
  let sum = 0;
  const points = ring.length / 2;
  for (let i = 0; i < points; i++) {
    const j = (i + 1) % points;
    let dLon = ring[j * 2] - ring[i * 2];
    // A ring running over the date line steps the short way round.
    if (dLon > 180) dLon -= 360;
    else if (dLon < -180) dLon += 360;
    sum += dLon * rad * (2 + Math.sin(ring[i * 2 + 1] * rad) + Math.sin(ring[j * 2 + 1] * rad));
  }
  return Math.abs((sum * EARTH_RADIUS * EARTH_RADIUS) / 2);
}

const areas = new WeakMap<Shape, number>();

/**
 * A country's area on the globe from its outline, in km². Holes count as
 * land; the few countries with one lose a few per cent at most, and a round
 * is never closer than 4 to 5.
 */
export function areaOf(shape: Shape): number {
  let area = areas.get(shape);
  if (area === undefined) {
    area = shape.rings.reduce((sum, ring) => sum + ringArea(ring), 0) / 1e6;
    areas.set(shape, area);
  }
  return area;
}

/** The round's target is the smaller country: the page asks it the other way round. */
export const isTurned = (round: RoundInfo): boolean => areaOf(round.target) < areaOf(round.unit);

/** The round as the page asks it: the target is always the bigger. */
export const asAsked = (round: RoundInfo): RoundInfo => (isTurned(round) ? { unit: round.target, target: round.unit } : round);

/** A result as the page tells it, turned like its round. Without the round, the truth says which way. */
export function resultAsAsked(result: Result, round: RoundInfo | undefined): Result {
  if (!(round ? isTurned(round) : result.ratio < 1)) return result;
  return {
    ...result,
    unit: result.target,
    target: result.unit,
    guess: 1 / result.guess,
    ratio: 1 / result.ratio,
    apparent: 1 / result.apparent,
    areas: [result.areas[1], result.areas[0]],
  };
}

/** A guess made on the page, as the server judges it. */
export const guessForServer = (guess: number, round: RoundInfo | undefined): number => (round && isTurned(round) ? 1 / guess : guess);
