import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App.tsx";
import { skipRefusedText } from "../src/screens/OnlineRoom.tsx";
import { loadLexicons } from "../src/game/lexicons.ts";
import { PROTOCOL } from "@harfiyen/engine";
import { account, api, FakeSocket, FOURTH, GUEST, HOST, roomInfo, summary, tableFor, tableRoom, THIRD } from "./fakes.ts";

beforeAll(async () => {
  await loadLexicons();
});

let hidden = false;
beforeEach(() => {
  localStorage.setItem("harfiyen:seen-rules:v1", "true");
  hidden = false;
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
});
afterEach(() => {
  window.location.hash = "";
  document.title = "harfiyen";
});

function at(hash: string): void {
  window.location.hash = hash;
  render(<App />);
}

/** The room socket, opened and greeted. */
function roomSocket(): FakeSocket {
  const socket = FakeSocket.to("/ws/oda/K7Q2XM")[0];
  socket.accept();
  return socket;
}

describe("the online hub", () => {
  it("shows who you are — the account's name — and, with no games yet, how online play works", async () => {
    at("#/cevrimici");
    expect(((await screen.findByRole("textbox", { name: "Adın" })) as HTMLInputElement).value).toBe("Sakin Köpek");
    expect(screen.getByText("#0007")).toBeTruthy();
    expect(screen.getByText("Hesabındaki adın")).toBeTruthy();
    expect(screen.getByText(/sırayla oynanır, süre yok: hamleni yap, kapat, sıra sana gelince devam et/)).toBeTruthy();
  });

  it("lists the games by group, asks the server for news, and badges the ones waiting on you", async () => {
    localStorage.setItem(
      "harfiyen:online:v1",
      JSON.stringify(["AAAAAA", "BBBBBB", "CCCCCC", "DDDDDD"].map((code) => ({ code, added: Date.now(), summary: null }))),
    );
    api.set("GET /api/harfiyen/ozet", () => ({
      body: {
        rooms: [
          summary("AAAAAA", { you: 0, turn: 0, scores: [120, 98] }),
          summary("BBBBBB", { you: 1, turn: 0 }),
          summary("CCCCCC", { phase: "waiting", turn: null, names: [GUEST, null] }),
          summary("DDDDDD", { phase: "over", turn: null, winner: 0 }),
        ],
      },
    }));
    at("#/cevrimici");
    const yours = (await screen.findByText("Sıra sende", { selector: ".group__title" })).closest("section")!;
    const row = within(yours).getByRole("link");
    expect(row.getAttribute("href")).toBe("#/oda/AAAAAA");
    expect(row.textContent).toContain("Neşeli Kirpi");
    expect(row.textContent).toContain("3 sa önce");
    expect(within(row).getByLabelText("Sen 120, rakip 98")).toBeTruthy();
    expect(screen.getByText("Sıra onda", { selector: ".group__title" })).toBeTruthy();
    expect(screen.getByText("Davet bekliyor", { selector: ".group__title" })).toBeTruthy();
    // The finished one waits behind its fold.
    expect(screen.queryByText("Kazandın")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Bitenler/ }));
    expect(screen.getByText("Kazandın")).toBeTruthy();
    expect(screen.getByLabelText("1 oyunda sıra sende")).toBeTruthy();
  });

  it("looks for a random opponent, offers other ways after 20 seconds, and goes to the room when paired", async () => {
    at("#/cevrimici");
    await screen.findByRole("textbox", { name: "Adın" });
    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole("button", { name: /Rastgele rakip/ }));
      const lobby = FakeSocket.to("/ws/lobi")[0];
      lobby.accept();
      expect(lobby.sent[0]).toEqual({ t: "seek", v: PROTOCOL });
      lobby.receive({ t: "waiting", seekers: 3 });
      expect(screen.getByText("Rakip aranıyor…")).toBeTruthy();
      expect(screen.getByText("Şu an 3 kişi arıyor")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Oda kur, linki paylaş" })).toBeNull();
      act(() => vi.advanceTimersByTime(20_000));
      expect(screen.getByRole("button", { name: "Oda kur, linki paylaş" })).toBeTruthy();
      expect(screen.getByRole("link", { name: "Bilgisayara karşı oyna" })).toBeTruthy();
      // Still looking: nothing gives up on its own.
      expect(lobby.closed).toBe(false);
      lobby.receive({ t: "matched", code: "K7Q2XM" });
    } finally {
      vi.useRealTimers();
    }
    expect(window.location.hash).toBe("#/oda/K7Q2XM");
    expect(JSON.parse(localStorage.getItem("harfiyen:online:v1")!)[0].code).toBe("K7Q2XM");
  });

  it("stops looking on Vazgeç", async () => {
    at("#/cevrimici");
    fireEvent.click(await screen.findByRole("button", { name: /Rastgele rakip/ }));
    const lobby = FakeSocket.to("/ws/lobi")[0];
    lobby.accept();
    fireEvent.click(screen.getByRole("button", { name: "Vazgeç" }));
    expect(lobby.closed).toBe(true);
    expect(screen.getByRole("button", { name: /Rastgele rakip/ })).toBeTruthy();
  });

  it("makes an invitation and goes to it", async () => {
    let asked: unknown = null;
    api.set("GET /api/harfiyen/oda", (body) => {
      asked = body;
      return { status: 201, body: { code: "K7Q2XM" } };
    });
    at("#/cevrimici");
    fireEvent.click(await screen.findByRole("button", { name: /Arkadaşını çağır/ }));
    await waitFor(() => expect(window.location.hash).toBe("#/oda/K7Q2XM"));
    // The account comes from the session cookie: nothing names the player.
    expect(asked).toEqual({ v: PROTOCOL });
  });

  it("says so when the invitation can't be made", async () => {
    api.set("GET /api/harfiyen/oda", () => ({ status: 503, body: { error: "kapali" } }));
    at("#/cevrimici");
    fireEvent.click(await screen.findByRole("button", { name: /Arkadaşını çağır/ }));
    expect(await screen.findByText("Çevrimiçi oyun şu an kapalı. Biraz sonra yeniden dene.")).toBeTruthy();
  });

  it("changes the account's name: typed words are checked, then the server has the last word", async () => {
    at("#/cevrimici");
    const field = (await screen.findByRole("textbox", { name: "Adın" })) as HTMLInputElement;
    fireEvent.change(field, { target: { value: "  Ayşe   Teyze " } });
    fireEvent.keyDown(field, { key: "Enter" });
    fireEvent.blur(field);
    await waitFor(() => expect(screen.getByText("Hesabındaki adın")).toBeTruthy());
    expect(field.value).toBe("Ayşe Teyze");
    expect(account.renamed).toEqual(["Ayşe Teyze"]);

    // Too short is said here, without asking.
    fireEvent.change(field, { target: { value: "x" } });
    fireEvent.blur(field);
    expect(screen.getByRole("alert").textContent).toBe("Ad en az 2 harf olmalı.");
    expect(account.renamed).toHaveLength(1);
    fireEvent.change(field, { target: { value: "x" } });
    fireEvent.keyDown(field, { key: "Escape" });
    fireEvent.blur(field);
    expect(field.value).toBe("Ayşe Teyze");

    // A name the server turns down.
    account.rename = () => ({ status: 400, body: { error: "ad" } });
    fireEvent.change(field, { target: { value: "Kötü Ad" } });
    fireEvent.blur(field);
    expect((await screen.findByRole("alert")).textContent).toBe("Bu ad kullanılamaz.");
    account.rename = () => null;

    // The dice: two words at random, saved at once.
    fireEvent.click(screen.getByRole("button", { name: "Rastgele ad" }));
    await waitFor(() => expect(account.renamed).toHaveLength(3));
    expect(account.renamed[2].split(" ").length).toBeGreaterThanOrEqual(2);
    await waitFor(() => expect(field.value).toBe(account.renamed[2]));

    // Emptied, the account's default words come back.
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.blur(field);
    await waitFor(() => expect(field.value).toBe("Sakin Köpek"));
    expect(account.renamed.at(-1)).toBe("");
  });
});

describe("an online room", () => {
  it("opens on the room's shape, then the invitation for the host", async () => {
    at("#/oda/K7Q2XM");
    expect(screen.getByText("Oda açılıyor…")).toBeTruthy();
    const socket = roomSocket();
    socket.receive({ t: "room", room: roomInfo({ phase: "waiting", host: 0, seats: [{ name: GUEST, online: true }, null] }), table: null });
    const invite = screen.getByRole("region", { name: "Davet" });
    expect((within(invite).getByRole("textbox", { name: "Davet linki" }) as HTMLInputElement).value).toBe(
      `${window.location.origin}${window.location.pathname}#/oda/K7Q2XM`,
    );
    expect(within(invite).getByRole("img", { name: "Oda kodu: K 7 Q 2 X M" })).toBeTruthy();
    expect(within(invite).getByRole("link", { name: /WhatsApp/ }).getAttribute("href")).toMatch(/^https:\/\/wa\.me\/\?text=.*oda%2FK7Q2XM$/);
    expect(within(invite).getByText("Arkadaşın katılınca oyun başlar; bu sayfayı kapatabilirsin.")).toBeTruthy();
    // No rack to play from yet.
    expect(screen.queryByRole("group", { name: "Harflerin" })).toBeNull();

    fireEvent.click(within(invite).getByRole("button", { name: "Daveti geri al" }));
    fireEvent.click(within(invite).getByRole("button", { name: "Geri al" }));
    expect(socket.of("cancel")).toHaveLength(1);
    expect(window.location.hash).toBe("#/cevrimici");
  });

  it("asks a visitor to join, and joins", () => {
    at("#/oda/K7Q2XM");
    const socket = roomSocket();
    socket.receive({ t: "room", room: roomInfo({ phase: "waiting", you: null, host: 1, seats: [null, { name: HOST, online: true }] }), table: null });
    const card = screen.getByRole("region", { name: "Davet" });
    expect(card.textContent).toContain(`${HOST} seninle oynamak istiyor`);
    fireEvent.click(within(card).getByRole("button", { name: "Oyuna katıl" }));
    expect(socket.of("join")).toHaveLength(1);
    expect(within(card).getByRole("link", { name: "Vazgeç" }).getAttribute("href")).toBe("#/cevrimici");
  });

  it("plays: the rack, the other player's name, whose turn, and a dropped line", async () => {
    at("#/oda/K7Q2XM");
    const socket = roomSocket();
    socket.receive({ t: "room", room: roomInfo(), table: tableFor(0, "kalemat", 1) });
    await screen.findByRole("group", { name: "Harflerin" });
    expect(screen.getAllByText("Neşeli Kirpi").length).toBeGreaterThan(0);
    expect(screen.getByText("Sıra Neşeli Kirpi'de. Kapatabilirsin; oyun seni bekler.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pes et" }).classList.contains("giveup--leave")).toBe(false);
    expect(screen.getAllByRole("link", { name: "Oyunlara dön" }).length).toBeGreaterThan(0);

    socket.drop();
    // Said only once the line has stayed down a moment: a quick reconnect doesn't flash it.
    expect(screen.queryByText(/Bağlantı koptu/)).toBeNull();
    expect(await screen.findByText(/Bağlantı koptu, yeniden bağlanıyor/, {}, { timeout: 3000 })).toBeTruthy();
  });

  it("titles a hidden tab when it's your turn, and puts the title back", () => {
    document.title = "harfiyen — Türkçe kelime oyunu";
    at("#/oda/K7Q2XM");
    const socket = roomSocket();
    socket.receive({ t: "room", room: roomInfo(), table: tableFor(0) });
    expect(document.title).toBe("harfiyen — Türkçe kelime oyunu");
    hidden = true;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(document.title).toBe("(Sıra sende) harfiyen");
    hidden = false;
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(document.title).toBe("harfiyen — Türkçe kelime oyunu");
  });

  it("at the end, offers a rematch, and says when the other asked first", () => {
    at("#/oda/K7Q2XM");
    const socket = roomSocket();
    const over = { reason: "resign", winner: 0, leftovers: [0, 0] };
    const table = { ...(tableFor(0) as object), over, log: [{ player: 1, kind: "resign" }] };
    socket.receive({ t: "room", room: roomInfo({ phase: "over" }), table });
    fireEvent.click(screen.getByRole("button", { name: /Rövanş iste/ }));
    expect(socket.of("rematch")).toHaveLength(1);
    socket.receive({ t: "room", room: roomInfo({ phase: "over", rematch: [false, true] }), table });
    expect(screen.getByRole("button", { name: /Rövanşı kabul et/ })).toBeTruthy();
    expect(screen.getByText("Neşeli Kirpi rövanş istiyor.")).toBeTruthy();
    socket.receive({ t: "room", room: roomInfo({ phase: "over", rematch: [true, false] }), table });
    expect((screen.getByRole("button", { name: /Rövanş istendi/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("explains a room that's gone, and leads back", () => {
    at("#/oda/K7Q2XM");
    const socket = roomSocket();
    socket.receive({ t: "error", code: "yok" });
    expect(screen.getByRole("alert").textContent).toContain("Bu oda bulunamadı");
    expect(screen.getByRole("link", { name: "Oyunlarına dön" }).getAttribute("href")).toBe("#/cevrimici");
  });

  it("a game that began without this device: the room is full", () => {
    at("#/oda/K7Q2XM");
    const socket = roomSocket();
    socket.receive({ t: "room", room: roomInfo({ you: null }), table: null });
    expect(screen.getByRole("alert").textContent).toContain("Bu oda dolu");
  });
});

describe("a table of three or four", () => {
  it("a new game is for as many as chosen: the invitation asks for them, the search for a table", async () => {
    let asked: unknown = null;
    api.set("GET /api/harfiyen/oda", (body) => {
      asked = body;
      return { status: 201, body: { code: "K7Q2XM" } };
    });
    at("#/cevrimici");
    const pick = await screen.findByRole("radiogroup", { name: "Kaç kişi" });
    expect((within(pick).getByRole("radio", { name: "2 kişi" }) as HTMLElement).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(within(pick).getByRole("radio", { name: "3 kişi" }));
    expect(screen.getByRole("button", { name: /Rastgele masa/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Arkadaşlarını çağır.*3 kişilik masa kur/ }));
    await waitFor(() => expect(window.location.hash).toBe("#/oda/K7Q2XM"));
    expect(asked).toEqual({ v: PROTOCOL, n: 3 });
    // The choice stays for next time.
    expect(localStorage.getItem("harfiyen:online-players:v1")).toBe("3");
  });

  it("looks for a table, says how many wait at it, and begins with three", async () => {
    localStorage.setItem("harfiyen:online-players:v1", "4");
    at("#/cevrimici");
    fireEvent.click(await screen.findByRole("button", { name: /Rastgele masa/ }));
    const lobby = FakeSocket.to("/ws/lobi")[0];
    lobby.accept();
    expect(lobby.sent[0]).toEqual({ t: "seek", v: PROTOCOL, n: 4 });
    lobby.receive({ t: "waiting", seekers: 2 });
    expect(screen.getByText("Masa kuruluyor…")).toBeTruthy();
    expect(screen.getByText("Masada 2 kişi bekliyor")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "3 kişiyle başla" })).toBeNull();
    lobby.receive({ t: "waiting", seekers: 3 });
    fireEvent.click(screen.getByRole("button", { name: "3 kişiyle başla" }));
    expect(lobby.of("go")).toHaveLength(1);
    lobby.receive({ t: "matched", code: "K7Q2XM" });
    expect(window.location.hash).toBe("#/oda/K7Q2XM");
  });

  it("lists a game of three: everyone else at it, the score against the best of them, the place at the end", async () => {
    localStorage.setItem("harfiyen:online:v1", JSON.stringify(["AAAAAA", "BBBBBB"].map((code) => ({ code, added: Date.now(), summary: null }))));
    api.set("GET /api/harfiyen/ozet", () => ({
      body: {
        rooms: [
          summary("AAAAAA", { names: [GUEST, HOST, THIRD], scores: [50, 80, 61], turn: 2, max: 3, out: [false, false, false] }),
          summary("BBBBBB", { phase: "over", turn: null, names: [GUEST, HOST, THIRD], scores: [90, 120, 40], winner: 1, max: 3, places: [2, 1, 3] }),
        ],
      },
    }));
    at("#/cevrimici");
    const theirs = (await screen.findByText("Sıra onda", { selector: ".group__title" })).closest("section")!;
    const row = within(theirs).getByRole("link");
    expect(row.textContent).toContain("3 kişi");
    expect(row.textContent).toContain("Neşeli Kirpi ve Uykucu Baykuş");
    expect(within(row).getByLabelText("Sen 50, en yüksek rakip 80")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Bitenler/ }));
    expect(screen.getByText("2. oldun")).toBeTruthy();
  });

  it("the host's waiting room: the seats so far, and a start once two sit", () => {
    at("#/oda/K7Q2XM");
    const socket = roomSocket();
    socket.receive({ t: "room", room: tableRoom({ phase: "waiting", host: 0, max: 4 }, [GUEST, null, null, null]), table: null });
    const invite = screen.getByRole("region", { name: "Davet" });
    expect(within(invite).getByText("4 kişilik masa hazır")).toBeTruthy();
    expect(within(invite).getByLabelText("4 kişiden 1 kişi oturdu")).toBeTruthy();
    expect((within(invite).getByRole("button", { name: "Başlat" }) as HTMLButtonElement).disabled).toBe(true);
    socket.receive({ t: "room", room: tableRoom({ phase: "waiting", host: 0, max: 4 }, [GUEST, null, THIRD, null]), table: null });
    expect(within(invite).getByText("Uykucu Baykuş")).toBeTruthy();
    // The scores list only who sat down: no card for an empty seat.
    const scores = screen.getByRole("region", { name: "Puan durumu" });
    expect(scores.querySelectorAll(".score")).toHaveLength(2);
    expect(scores.textContent).not.toContain("Rakip");
    fireEvent.click(within(invite).getByRole("button", { name: "2 kişiyle başlat" }));
    expect(socket.of("start")).toHaveLength(1);
  });

  it("a guest's waiting room: who's there, and a way out", () => {
    at("#/oda/K7Q2XM");
    const socket = roomSocket();
    socket.receive({ t: "room", room: tableRoom({ phase: "waiting", host: 1, you: 2 }, [null, HOST, GUEST]), table: null });
    const card = screen.getByRole("region", { name: "Bekleme odası" });
    expect(card.textContent).toContain("Neşeli Kirpi masasındasın");
    expect(within(card).queryByRole("button", { name: /başlat/i })).toBeNull();
    fireEvent.click(within(card).getByRole("button", { name: "Ayrıl" }));
    fireEvent.click(within(card).getByRole("button", { name: "Masadan kalk" }));
    expect(socket.of("leave")).toHaveLength(1);
    expect(window.location.hash).toBe("#/cevrimici");
  });

  it("a visitor is asked to a table, and sees who sits at it", () => {
    at("#/oda/K7Q2XM");
    const socket = roomSocket();
    socket.receive({ t: "room", room: tableRoom({ phase: "waiting", you: null, host: 1 }, [null, HOST, THIRD, null]), table: null });
    const card = screen.getByRole("region", { name: "Davet" });
    expect(card.textContent).toContain(`${HOST} seni masasına çağırıyor`);
    expect(within(card).getByText("4 kişilik masa")).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { name: "Oyuna katıl" }));
    expect(socket.of("join")).toHaveLength(1);
  });

  it("shows the picture an account picked in place of its letters", () => {
    at("#/oda/K7Q2XM");
    const socket = roomSocket();
    socket.receive({
      t: "room",
      room: roomInfo({ phase: "waiting", you: null, host: 1, seats: [null, { name: HOST, online: true, avatar: "tilki" }] }),
      table: null,
    });
    const card = screen.getByRole("region", { name: "Davet" });
    expect(card.querySelector("img.monogram")?.getAttribute("src")).toContain("tilki");
    // One not in the set (a newer page's, say) keeps the letters.
    socket.receive({
      t: "room",
      room: roomInfo({ phase: "waiting", you: null, host: 1, seats: [null, { name: HOST, online: true, avatar: "ejderha" }] }),
      table: null,
    });
    expect(card.querySelector("img.monogram")).toBeNull();
    expect(card.querySelector(".monogram")?.textContent).not.toBe("");
  });

  it("a turn left for a day: the others may vote to skip it, and see the count", async () => {
    at("#/oda/K7Q2XM");
    const socket = roomSocket();
    const day = 24 * 60 * 60_000;
    socket.receive({ t: "room", room: tableRoom({ updatedAt: Date.now() - day / 2 }), table: tableFor(0, "kalemat", 1, 3) });
    await screen.findByText(/Sıra Neşeli Kirpi'de/);
    expect(screen.queryByRole("button", { name: /Sırasını atla/ })).toBeNull();
    socket.receive({ t: "room", room: tableRoom({ updatedAt: Date.now() - day - 1 }), table: tableFor(0, "kalemat", 1, 3) });
    const skip = screen.getByRole("button", { name: /Sırasını atla, 0\/2 oy/ });
    fireEvent.click(skip);
    expect(socket.of("skip")).toHaveLength(1);
    socket.receive({ t: "room", room: tableRoom({ updatedAt: Date.now() - day - 1, skips: [true, false, false], skipped: [0, 1, 0] }), table: tableFor(0, "kalemat", 1, 3) });
    const voted = screen.getByRole("button", { name: "Oy verdin, 1/2" }) as HTMLButtonElement;
    expect(voted.disabled).toBe(true);
    expect(voted.title).toBe("Neşeli Kirpi bir kez daha atlanırsa oyundan düşer.");
  });

  it("says how long a refused vote waits, rounded up: hours, or minutes under one", () => {
    expect(skipRefusedText(23.99 * 3_600_000)).toBe("Henüz olmaz; 24 saat sonra oy verebilirsin.");
    expect(skipRefusedText(60 * 60_000)).toBe("Henüz olmaz; 60 dakika sonra oy verebilirsin.");
    expect(skipRefusedText(61 * 60_000)).toBe("Henüz olmaz; 2 saat sonra oy verebilirsin.");
    expect(skipRefusedText(58.2 * 60_000)).toBe("Henüz olmaz; 59 dakika sonra oy verebilirsin.");
    expect(skipRefusedText(30_000)).toBe("Henüz olmaz; birazdan oy verebilirsin.");
    expect(skipRefusedText(0)).toBe("Bu sırayı şu an atlatamazsın.");
  });

  it("the server's clock says not yet: the button waits", async () => {
    at("#/oda/K7Q2XM");
    const socket = roomSocket();
    socket.receive({ t: "room", room: tableRoom({ updatedAt: Date.now() - 25 * 3_600_000 }), table: tableFor(0, "kalemat", 1, 3) });
    fireEvent.click(await screen.findByRole("button", { name: /Sırasını atla/ }));
    socket.receive({ t: "skipRefused", wait: 3 * 3_600_000 - 60_000 });
    expect(screen.queryByRole("button", { name: /Sırasını atla/ })).toBeNull();
    // Not silently: a word says when.
    expect(screen.getByText("Henüz olmaz; 3 saat sonra oy verebilirsin.")).toBeTruthy();
  });

  it("leaving a game of three is said so, and the one who left watches", async () => {
    at("#/oda/K7Q2XM");
    const socket = roomSocket();
    socket.receive({ t: "room", room: tableRoom(), table: tableFor(0, "kalemat", 1, 3) });
    const leave = await screen.findByRole("button", { name: "Oyundan ayrıl" });
    // Kept on one line beside "Oyunlara dön" (see the styles); "Pes et" for two is as it was.
    expect(leave.classList.contains("giveup--leave")).toBe(true);
    fireEvent.click(leave);
    expect(screen.getByText(/Oyun diğerleriyle sürer/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ayrıl" }));
    expect(socket.of("resign")).toHaveLength(1);
    const table = { ...(tableFor(0, "kalemat", 1, 3) as object), out: [true, false, false], log: [{ player: 0, kind: "resign" }] };
    socket.receive({ t: "room", room: tableRoom({ out: [true, false, false] }), table });
    const card = screen.getByRole("region", { name: "Oyundan ayrıldın" });
    expect(card.textContent).toContain("Oyun diğerleriyle sürüyor");
    expect(screen.queryByRole("group", { name: "Harflerin" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Oyundan ayrıl" })).toBeNull();
  });

  it("one who gives up at a table has left it, in every word; one made to has dropped out", async () => {
    at("#/oda/K7Q2XM");
    const socket = roomSocket();
    const table = { ...(tableFor(0, "kalemat", 0, 4) as object), out: [false, true, false, false], log: [{ player: 1, kind: "resign" }] };
    socket.receive({ t: "room", room: tableRoom({ out: [false, true, false, false] }, [GUEST, HOST, THIRD, FOURTH]), table });
    expect(await screen.findByText("Neşeli Kirpi oyundan ayrıldı. Sıra sende.")).toBeTruthy();
    expect(document.querySelector(".last__quiet")!.textContent).toBe("Neşeli Kirpi oyundan ayrıldı.");
    expect(document.querySelector(".log__words")!.textContent).toBe("oyundan ayrıldı");
    const dropped = { ...table, log: [{ player: 1, kind: "resign", forced: true }] };
    socket.receive({ t: "room", room: tableRoom({ out: [false, true, false, false] }, [GUEST, HOST, THIRD, FOURTH]), table: dropped });
    expect(document.querySelector(".log__words")!.textContent).toBe("oyundan düştü");
    expect(screen.getByText("Neşeli Kirpi oyundan düştü. Sıra sende.")).toBeTruthy();
  });

  it("two still give up: \"pes etti\"", async () => {
    at("#/oda/K7Q2XM");
    const socket = roomSocket();
    const over = { reason: "resign", winner: 0, leftovers: [0, 0] };
    socket.receive({ t: "room", room: roomInfo({ phase: "over" }), table: { ...(tableFor(0) as object), over, log: [{ player: 1, kind: "resign" }] } });
    expect(await screen.findByText("Neşeli Kirpi pes etti.")).toBeTruthy();
    expect(document.querySelector(".log__words")!.textContent).toBe("pes etti");
  });

  it("at the end, one who left keeps their place, marked as left", () => {
    at("#/oda/K7Q2XM");
    const socket = roomSocket();
    const over = { reason: "stuck", winner: 2, leftovers: [0, 0, 0] };
    const table = { ...(tableFor(0, "kalemat", 0, 3) as object), over, scores: [40, 90, 60], out: [false, true, false], log: [{ player: 1, kind: "resign" }] };
    socket.receive({ t: "room", room: tableRoom({ phase: "over", out: [false, true, false] }), table });
    const rows = within(screen.getByRole("list", { name: "Sıralama" })).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([expect.stringMatching(/^1\.Uykucu Baykuş60/), expect.stringMatching(/^2\.Sen40/), expect.stringMatching(/^3\.Neşeli Kirpiayrıldı90/)]);
  });

  it("dropped for two skipped turns: says why", async () => {
    at("#/oda/K7Q2XM");
    const socket = roomSocket();
    const table = {
      ...(tableFor(0, "kalemat", 1, 3) as object),
      out: [true, false, false],
      log: [{ player: 0, kind: "pass", forced: true }, { player: 1, kind: "pass" }, { player: 2, kind: "pass" }, { player: 0, kind: "resign", forced: true }],
    };
    socket.receive({ t: "room", room: tableRoom({ out: [true, false, false] }), table });
    expect((await screen.findByRole("region", { name: "Oyundan ayrıldın" })).textContent).toContain("Sıran iki kez atlandığı için oyundan düştün");
  });

  it("the rematch: asked by some, begun by one of them with those, and the seats drawn anew", async () => {
    at("#/oda/K7Q2XM");
    const socket = roomSocket();
    const over = { reason: "stuck", winner: 1, leftovers: [0, 0, 0] };
    const table = { ...(tableFor(0, "kalemat", 0, 3) as object), over, scores: [40, 90, 10] };
    socket.receive({ t: "room", room: tableRoom({ phase: "over", rematch: [false, false, true] }), table });
    expect(screen.getByText(/Uykucu Baykuş rövanş istiyor/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Rövanşa katıl/ }));
    expect(socket.of("rematch")).toHaveLength(1);
    socket.receive({ t: "room", room: tableRoom({ phase: "over", rematch: [true, false, true] }), table });
    expect(screen.getByText(/Uykucu Baykuş de istiyor/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /2 kişiyle başla/ }));
    expect(socket.of("start")).toHaveLength(1);
    // The new game: two at the table, this player now in seat 1, and the other to move.
    const again = { ...(tableFor(1, "elmalar", 0, 2) as object), id: "K7Q2XM:2" };
    socket.receive({ t: "room", room: roomInfo({ you: 1, gameNo: 2, max: 3, seats: [{ name: THIRD, online: true }, { name: GUEST, online: true }] }), table: again });
    expect(await screen.findByText("Sıra Uykucu Baykuş'ta. Kapatabilirsin; oyun seni bekler.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pes et" })).toBeTruthy();
  });

  it("a rematch begun without this player: says so after a reload too", () => {
    at("#/oda/K7Q2XM");
    const first = roomSocket();
    const over = { reason: "stuck", winner: 1, leftovers: [0, 0, 0] };
    first.receive({ t: "room", room: tableRoom({ phase: "over" }), table: { ...(tableFor(0, "kalemat", 0, 3) as object), over } });
    cleanup();
    // A fresh page: it has never seen this player seated, only the room without them.
    window.location.hash = "#/oda/K7Q2XM";
    render(<App />);
    const socket = FakeSocket.to("/ws/oda/K7Q2XM").at(-1)!;
    socket.accept();
    socket.receive({ t: "room", room: roomInfo({ you: null, gameNo: 2, max: 3, seats: [{ name: THIRD, online: true }, { name: HOST, online: true }] }), table: null });
    expect(screen.getByRole("alert").textContent).toContain("Rövanş sensiz başladı");
  });

  it("a stranger's link to a table that has begun: it's full", () => {
    at("#/oda/K7Q2XM");
    const socket = roomSocket();
    socket.receive({ t: "room", room: roomInfo({ you: null, gameNo: 2, max: 3, seats: [{ name: THIRD, online: true }, { name: HOST, online: true }] }), table: null });
    expect(screen.getByRole("alert").textContent).toContain("Bu masa dolu");
  });

  it("a rematch begun without this player: says so", () => {
    at("#/oda/K7Q2XM");
    const socket = roomSocket();
    const over = { reason: "stuck", winner: 1, leftovers: [0, 0, 0] };
    socket.receive({ t: "room", room: tableRoom({ phase: "over" }), table: { ...(tableFor(0, "kalemat", 0, 3) as object), over } });
    socket.receive({ t: "room", room: roomInfo({ you: null, gameNo: 2, max: 3, seats: [{ name: THIRD, online: true }, { name: HOST, online: true }] }), table: null });
    expect(screen.getByRole("alert").textContent).toContain("Rövanş sensiz başladı");
  });
});
