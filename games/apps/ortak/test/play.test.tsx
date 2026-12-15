import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App } from "../src/App.tsx";
import { accountStats, count, localStats } from "../src/stats.ts";
import aids from "../../../packages/ortak/data/hints.json";

const [topic, hint] = aids.bahar;

beforeEach(() => {
  localStorage.clear();
  location.hash = "";
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-15T14:00:00"));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function send(word: string) {
  const input = screen.getByLabelText("Tahminin");
  fireEvent.change(input, { target: { value: word } });
  fireEvent.keyDown(input, { key: "Enter" });
}

test("plays in Turkish, tracks the last clue, and counts a win only once after refresh", async () => {
  const view = render(<App />);
  await screen.findByText("DÖNEMİ");
  send("çşz");
  await screen.findByText("5 harfli bir kelime yaz.");
  send("çşzçş");
  await screen.findByText(/Sözlükte yok/);
  expect(screen.queryByText("HAVASI")).toBeNull();
  expect(screen.queryByText(topic)).toBeNull();
  send("Seçim");
  await screen.findByText("HAVASI");
  await screen.findByText(/Uydu/);
  expect(screen.getByText(topic)).toBeTruthy();
  send("seçim");
  await screen.findByText(/zaten/);
  for (const clue of ["ŞENLİĞİ", "YORGUNLUĞU", "TEMİZLİĞİ"]) {
    expect(screen.queryByText("Son hak.")).toBeNull();
    fireEvent.click(screen.getByText("Pas geç"));
    await screen.findByText(clue);
  }
  expect(screen.getByText(hint)).toBeTruthy();
  await screen.findByText("Son hak.");
  expect(screen.queryByText("Pas geç")).toBeNull();
  send("bahar");
  await screen.findByText("Son anda bildin!");
  expect(localStats().daily.wins).toEqual([0, 0, 0, 0, 1]);
  view.unmount();
  render(<App />);
  await screen.findByText("Son anda bildin!");
  expect(localStats().daily.played).toBe(1);
});

test("changing modes preserves the active word and daily record", async () => {
  render(<App />);
  const input = await screen.findByLabelText("Tahminin");
  fireEvent.change(input, { target: { value: "ba" } });
  fireEvent.click(screen.getByText("Sonsuz"));
  await waitFor(() =>
    expect(screen.getByText("Sonsuz", { selector: "button" }).getAttribute("aria-current")).toBe("page"),
  );
  await screen.findByLabelText("Tahminin");
  fireEvent.click(screen.getByText("Günlük", { selector: "button" }));
  expect((screen.getByLabelText("Tahminin") as HTMLInputElement).value).toBe("BA");
  send("bahar");
  await screen.findByText("Tekte bildin!");
  expect(localStats().endless.played).toBe(0);
});

test("five misses reveal the answer and score one loss", async () => {
  render(<App />);
  await screen.findByText("DÖNEMİ");
  send("kalem");
  await screen.findByText("HAVASI");
  send("deniz");
  await screen.findByText("ŞENLİĞİ");
  send("kitap");
  await screen.findByText("YORGUNLUĞU");
  send("masal");
  await screen.findByText("TEMİZLİĞİ");
  send("ekmek");
  await screen.findByText("Bu kez olmadı");
  expect(localStats().daily.played).toBe(1);
  expect(localStats().daily.wins).toEqual([0, 0, 0, 0, 0]);
  expect(screen.queryByLabelText("Tahminin")).toBeNull();
});

test("signed-in daily streaks count consecutive days and don't double-count an imported day", () => {
  const win = { won: true, guesses: 1 };
  const daily = count(localStats().daily, "d:2026-12-15", win);
  const stats = accountStats(
    [16, 15].map((n) => ({ puzzle: "d:2026-12-" + n, startedAt: 1, finishedAt: n, result: win })),
    { stats: { daily }, importedAt: 1 },
  );
  expect(stats.daily.streak).toBe(2);
  expect(stats.daily.wins).toEqual([2, 0, 0, 0, 0]);
  expect(count(stats.daily, "d:2026-12-18", win).streak).toBe(1);
});

test("an interrupted request can be retried without losing a turn", async () => {
  render(<App />);
  await screen.findByText("DÖNEMİ");
  const call = vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(Error("offline"));
  try {
    send("bahar");
    const retry = await screen.findByText("Tekrar dene");
    expect(localStats().daily.played).toBe(0);
    fireEvent.click(retry);
    await screen.findByText("Tekte bildin!");
    expect(localStats().daily.played).toBe(1);
  } finally {
    call.mockRestore();
  }
});

test("old statistics and unfinished moves carry across to the five-card board", async () => {
  const stats = { played: 6, last: "d:2026-12-14", wins: [2, 1, 2], streak: 3, best: 4 };
  localStorage.setItem("ortak:stats:v1:daily", JSON.stringify(stats));
  localStorage.setItem(
    "ortak:v1:local:daily",
    JSON.stringify({
      date: "2026-12-15",
      moves: ["dağ", "-"],
      verdict: { round: null, status: "playing", clues: ["havası", "yorgunluğu", "temizliği"], length: 5 },
    }),
  );
  expect(accountStats([], { stats: { daily: stats }, importedAt: 1 }).daily.wins).toEqual([2, 1, 2, 0, 0]);
  render(<App />);
  await screen.findByText("ŞENLİĞİ");
  expect(screen.getByText("DAĞ")).toBeTruthy();
  expect(screen.getByText(topic)).toBeTruthy();
  expect(screen.queryByText(hint)).toBeNull();
  fireEvent.click(screen.getByText("Pas geç"));
  await screen.findByText("YORGUNLUĞU");
  send("bahar");
  await screen.findByText("Dörtte bildin!");
  expect(localStats().daily).toMatchObject({ played: 7, streak: 4, wins: [2, 1, 2, 1, 0] });
});

test("an old completed round keeps its three-card result on refresh", async () => {
  localStorage.setItem(
    "ortak:v1:local:daily",
    JSON.stringify({
      date: "2026-12-15",
      moves: ["dağ", "-", "çay"],
      verdict: { round: null, status: "lost", clues: ["havası", "yorgunluğu", "temizliği"], answer: "bahar" },
    }),
  );
  render(<App />);
  await screen.findByText("Bu kez olmadı");
  expect(screen.queryByLabelText("Tahminin")).toBeNull();
  expect(screen.queryByText("4. ipucu")).toBeNull();
});
