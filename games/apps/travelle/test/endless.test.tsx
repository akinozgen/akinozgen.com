import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { render } from "./helpers.tsx";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { App } from "../src/App.tsx";
import { borderGraph } from "@travelle/geo";

const graph = borderGraph();

beforeEach(() => {
  localStorage.clear();
  window.location.hash = "";
});
afterEach(cleanup);

const openEndless = async (): Promise<void> => {
  fireEvent.click(await screen.findByRole("button", { name: "Endless" }));
  // Let the first round arrive, so the bar being clicked is the one that stays.
  await screen.findByText(/Endless #1/);
  fireEvent.click(screen.getByRole("button", { name: "Setup" }));
  await screen.findByRole("dialog", { name: "Map setup" });
};

/** The two country names in "Travel from X to Y". */
const endpoints = (): [string, string] => {
  const prompt = document.querySelector(".prompt")!;
  const names = Array.from(prompt.querySelectorAll("strong")).map((n) => n.textContent ?? "");
  return [names[0], names[1]];
};

const continentOf = (name: string): string =>
  graph.regions.find((r) => r.names.en === name)?.continent ?? "?";

describe("endless mode", () => {
  it("keeps its own puzzle, separate from the daily one", async () => {
    render(<App />);
    await screen.findByLabelText("Guess a country");
    const [dailyStart] = endpoints();

    fireEvent.click(screen.getByRole("button", { name: "Endless" }));
    await waitFor(() => expect(screen.getByText(/Endless #1/)).toBeTruthy());
    expect(window.location.hash).toBe("#/endless");

    fireEvent.click(screen.getByRole("button", { name: "Daily" }));
    await waitFor(() => expect(endpoints()[0]).toBe(dailyStart));
  });

  it("plays inside one continent once the others are switched off", async () => {
    render(<App />);
    await openEndless();

    for (const continent of ["Europe", "Asia", "North America", "South America", "Oceania"]) {
      fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${continent}`) }));
    }

    await waitFor(() => {
      const [start, end] = endpoints();
      expect(continentOf(start)).toBe("Africa");
      expect(continentOf(end)).toBe("Africa");
    });
    expect(document.querySelector(".setup__count")?.textContent).toContain("50");
  });

  it("will not offer a country that has been taken off the map", async () => {
    render(<App />);
    await openEndless();

    const countNow = (): number =>
      Number(/(\d+) countries in play/.exec(document.querySelector(".setup__count")!.textContent!)![1]);
    const before = countNow();

    const exclude = screen.getByLabelText("Leave countries out");
    fireEvent.change(exclude, { target: { value: "Egypt" } });
    fireEvent.click(await screen.findByRole("button", { name: "Remove Egypt" }));

    // It is gone from the setup panel's own count and from the guess box.
    await waitFor(() => expect(countNow()).toBe(before - 1));

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    const guessBox = await screen.findByLabelText("Guess a country");
    fireEvent.change(guessBox, { target: { value: "Egypt" } });
    // Found, so the player knows why, but refused: Enter costs nothing.
    const options = guessBox.parentElement!.querySelectorAll(".search__option");
    expect(options[0]?.textContent).toBe("Egypt — taken off this map");
    fireEvent.keyDown(guessBox, { key: "Enter" });
    expect(document.querySelectorAll(".guesses li")).toHaveLength(0);
    expect((guessBox as HTMLInputElement).value).toBe("Egypt");
  });

  it("still takes a guess from a continent switched off: it is just wrong", async () => {
    render(<App />);
    await openEndless();
    for (const continent of ["Europe", "Asia", "North America", "South America", "Oceania"]) {
      fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${continent}`) }));
    }
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(continentOf(endpoints()[0])).toBe("Africa"));
    const guessBox = await screen.findByLabelText("Guess a country");
    fireEvent.change(guessBox, { target: { value: "France" } });
    const first = guessBox.parentElement!.querySelector(".search__option");
    expect(first?.textContent).toBe("France");
    expect(first?.getAttribute("aria-disabled")).toBeNull();
    fireEvent.keyDown(guessBox, { key: "Enter" });
    await waitFor(() => expect(document.querySelectorAll(".guesses li")).toHaveLength(1));
  });

  it("plays hard mode without the big crossroads, and refuses them as guesses", async () => {
    render(<App />);
    await openEndless();
    const hard = screen.getByRole("switch", { name: "Leave out the big crossroads" });
    fireEvent.click(hard);
    expect(hard.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText(/Off the map: Russia, China, Brazil/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(document.querySelector(".prompt__meta")?.textContent).toMatch(/· hard ·/));
    const hubs = ["Russia", "China", "Brazil", "Germany"];
    for (const name of endpoints()) expect(hubs).not.toContain(name);

    const guessBox = await screen.findByLabelText("Guess a country");
    // "Russia" must not slide to Rwanda, nor "Rusia" either.
    for (const typed of ["Russia", "Rusia", "Germ"]) {
      fireEvent.change(guessBox, { target: { value: typed } });
      const first = guessBox.parentElement!.querySelector(".search__option");
      expect(first?.getAttribute("aria-disabled")).toBe("true");
      fireEvent.keyDown(guessBox, { key: "Enter" });
      expect(document.querySelectorAll(".guesses li")).toHaveLength(0);
    }
    expect(JSON.parse(localStorage.getItem("travle:endless:settings:v1")!).hard).toBe(true);
  });

  it("says so rather than inventing a puzzle it cannot make", async () => {
    render(<App />);
    await openEndless();

    // Ask for a trek only the full map can supply, then shrink the map to Africa.
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "20" } });
    for (const continent of ["Europe", "Asia", "North America", "South America", "Oceania"]) {
      fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${continent}`) }));
    }

    await waitFor(() => expect(screen.getByText(/Nothing to play with that setup/)).toBeTruthy());
    // The panel is still there to climb back out with.
    expect(document.querySelector(".setup__count")?.textContent).toContain("longest possible route 9");
  });

  it("deals a fresh puzzle after each round", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Endless" }));
    await waitFor(() => expect(screen.getByText(/Endless #1/)).toBeTruthy());
    const first = endpoints();

    fireEvent.click(screen.getByRole("button", { name: "Give up" }));
    fireEvent.click(await screen.findByRole("button", { name: "Next puzzle" }));

    await waitFor(() => expect(screen.getByText(/Endless #2/)).toBeTruthy());
    expect(endpoints()).not.toEqual(first);
  });
});

describe("the outline hint", () => {
  it("outlines the next country on the route", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Endless" }));
    await waitFor(() => expect(screen.getByText(/Endless #1/)).toBeTruthy());

    const [startName, endName] = endpoints();
    const idOf = (name: string): string => graph.regions.find((r) => r.names.en === name)!.id;
    const expected = graph.solve(idOf(startName), idOf(endName)).path[0];

    fireEvent.click(screen.getByRole("button", { name: "Show the next country outline" }));

    const outlined = await waitFor(() => {
      const node = document.querySelector(".shape--hint");
      expect(node).toBeTruthy();
      return node!;
    });
    expect(outlined.getAttribute("data-region")).toBe(expected);
  });
});
