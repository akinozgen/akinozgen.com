import { recordConflict } from "@akinozgen/account/client";
import { readJson, writeJson } from "@travelle/core";
import { type Verdict, type Mode, type Result, LIMIT, PASS, normalize } from "@ortak/data/client";
import { useCallback, useEffect, useRef, useState } from "react";

interface Round {
  moves: string[];
  verdict: Verdict;
  date: string;
}

type Action = { type: "open" } | { type: "submit"; word: string } | { type: "next" };
type Feedback = "none" | "invalid" | "miss" | "pass" | "won" | "lost" | "next";

export function useGame(
  mode: Mode,
  date: string,
  active: boolean,
  who: string,
  finished: (mode: Mode, id: string, result: Result) => void,
) {
  const daily = mode === "daily";
  const storage = "ortak:v1:" + who + ":" + mode;
  const [round, setRound] = useState<Round | null>(() => {
    const saved = readJson<Round>(storage);
    if (!saved?.verdict?.clues?.length || !Array.isArray(saved.moves) || (daily && date !== saved.date)) return null;
    return saved;
  });
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: Feedback; id: number; text: string }>({
    kind: "none",
    id: 0,
    text: "",
  });
  const [failed, setFailed] = useState<Action | null>(null);
  const request = useRef<AbortController | null>(null);
  const loaded = useRef(false);
  const status = round?.verdict.status ?? "playing";

  const message = useCallback((kind: Feedback, text = "") => {
    setFeedback((prev) => ({ kind, text, id: prev.id + 1 }));
  }, []);

  // Rounds from before the letter boxes have no size. They keep the old free-length entry.
  const size = round?.verdict.letters?.length ?? 0;

  function edit(next: string) {
    if (pending || !round || status !== "playing") return;
    setDraft(next.slice(0, size || 15));
    if (feedback.text) setFeedback((prev) => ({ ...prev, text: "" }));
    setFailed(null);
  }

  async function ask(action: Action) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setFailed(null);
    const url = new URLSearchParams();
    let moves = action.type === "next" ? [] : (round?.moves ?? []);
    const previous = round?.verdict.round;
    if (daily) url.set("d", date);
    else if (previous == null || action.type === "next") {
      const start = previous == null ? crypto.getRandomValues(new Uint32Array(1))[0] : (previous + 1) >>> 0;
      url.set("deal", String(start));
      url.set("d", date);
    } else url.set("e", String(previous));
    if (action.type === "submit") moves = [...moves, action.word];
    try {
      const send = async () => {
        url.delete("g");
        for (const m of moves) url.append("g", m);
        return fetch("/api/ortak/judge?" + url.toString(), { signal: controller.signal, cache: "no-store" });
      };
      let response = await send();
      const conflict = await recordConflict(response);
      if (conflict && Array.isArray(conflict.moves)) {
        moves = conflict.moves;
        response = await send();
      }
      if (response.status === 422) {
        const { error } = await response.json();
        if (!controller.signal.aborted)
          message("invalid", error === "repeat" ? "Bu kelimeyi zaten denedin." : "Sözlükte yok. Hakkın duruyor.");
        return;
      }
      if (!response.ok) throw Error("judge");
      const verdict: Verdict = await response.json();
      if (controller.signal.aborted) return;
      const saved = { verdict, moves, date };
      writeJson(storage, saved);
      setRound(saved);
      setDraft("");
      if (action.type === "submit" && !conflict) {
        if (verdict.status !== "playing") message(verdict.status);
        else if (action.word === PASS) message("pass");
        else message("miss", verdict.fits ? "Uydu ama ortak kelime başka." : "Olmadı, bir ipucu daha!");
      } else message(action.type === "next" ? "next" : "none");
      if (verdict.status !== "playing" && (action.type !== "open" || !round || status === "playing")) {
        finished(mode, daily ? "d:" + date : "e:" + verdict.round, {
          won: verdict.status === "won",
          guesses: moves.length,
        });
      }
    } catch {
      if (!controller.signal.aborted) setFailed(action);
    } finally {
      if (request.current === controller) {
        request.current = null;
        setPending(false);
      }
    }
  }

  const open = useRef(ask);
  open.current = ask;
  useEffect(() => {
    // Switching back to an already finished board should not replay the win sound.
    if (!active) setFeedback((prev) => (prev.kind === "none" ? prev : { ...prev, kind: "none", text: "" }));
    if (active && !loaded.current) {
      loaded.current = true;
      // Keep completed three-card previews closed. Unfinished games replay their moves on the new deck.
      if (status === "playing" || round?.verdict.clues.length !== 3) void open.current({ type: "open" });
    }
  }, [active, status, round?.verdict.clues.length]);
  useEffect(
    () => () => {
      request.current?.abort();
      request.current = null;
      loaded.current = false;
    },
    [],
  );

  function submit(pass = false) {
    if (!round || request.current || status !== "playing") return;
    const word = pass ? PASS : normalize(draft);
    if (!pass && size && word.length !== size) return message("invalid", `${size} harfli bir kelime yaz.`);
    if (!pass && word.length < 2) return message("invalid", "En az iki harf yaz.");
    if (!pass && round.moves.includes(word)) return message("invalid", "Bu kelimeyi zaten denedin.");
    void ask({ type: "submit", word });
  }

  const limit = status === "playing" ? LIMIT : round!.verdict.clues.length;
  return {
    size,
    steps: Array.from({ length: limit }, (_, i) => i),
    round,
    draft,
    status,
    pending,
    feedback,
    failed,
    edit,
    submit,
    retry: () => {
      if (failed) void ask(failed);
    },
    next: () => void ask({ type: "next" }),
  };
}
