import { gameFinished, useAccount, usePuzzleRecords } from "@akinozgen/account/client";
import { dateForIndex, dayIndex } from "@travelle/core";
import { EPOCH, type Mode, type Result } from "@ortak/data/client";
import { useEffect, useMemo, useState } from "react";
import { Board } from "./Board.tsx";
import { Header, Sheet, type SheetName } from "./Chrome.tsx";
import { accountStats, deviceStats, localStats, saveResult } from "./stats.ts";
import { useGame } from "./useGame.ts";

const readMode = (): Mode => (/^#\/?endless$/.test(window.location.hash) ? "endless" : "daily");
const today = () => dateForIndex(EPOCH, Math.max(0, dayIndex(EPOCH)));

export function App() {
  const account = useAccount();
  const who = account.status === "in" && account.user ? account.user.tag + "-" + account.user.createdAt : "local";
  const [date, setDate] = useState(today);
  useEffect(() => {
    const check = () => setDate(today());
    const timer = window.setInterval(check, 1000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return <Session key={date + who} who={who} date={date} />;
}

function Session({ who, date }: { who: string; date: string }) {
  const [mode, setMode] = useState(readMode);
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [stats, setStats] = useState(localStats);
  const records = usePuzzleRecords<Result>("ortak", deviceStats);
  const number = dayIndex(EPOCH, new Date(date + "T12:00:00")) + 1;
  const shown = useMemo(() => {
    const data = records.status === "ready" ? accountStats(records.plays, records.imported) : stats;
    if (data.daily.last < "d:" + dateForIndex(EPOCH, number - 2))
      return { ...data, daily: { ...data.daily, streak: 0 } };
    return data;
  }, [records, stats, number]);
  const finished = (mode: Mode, id: string, result: Result) => {
    gameFinished();
    if (who !== "local") {
      records.refresh();
      return;
    }
    const updated = saveResult(mode, id, result);
    setStats((prev) => ({ ...prev, [mode]: updated }));
  };
  const daily = useGame("daily", date, mode === "daily", who, finished);
  const endless = useGame("endless", date, mode === "endless", who, finished);
  const game = mode === "daily" ? daily : endless;
  const record = shown[mode];
  const streak = record.streak;

  useEffect(() => {
    const changed = () => setMode(readMode());
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  const change = (m: Mode) => {
    if (mode !== m) window.location.hash = m === "daily" ? "" : "/endless";
    setMode(m);
  };

  return (
    <div className="app">
      <Header mode={mode} change={change} open={setSheet} />
      <main className="stage">
        <div className="stage-head">
          {mode === "daily" ? (
            <div>
              <strong>Günlük #{number}</strong>
              <span>·</span>
              <time dateTime={date}>
                {new Date(date + "T12:00:00").toLocaleDateString("tr", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </time>
            </div>
          ) : (
            <div>
              <strong>Sonsuz</strong>
              <span>·</span>
              {record.played + (game.status === "playing" ? 1 : 0)}. tur
            </div>
          )}
          {streak > 0 && (
            <div className="streak" title="Seri">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 2c6 3 8 7 7 11 2-1 3-3 3-5 7 13-6 17-8 12 3 0 2-4 0-5-2 6-7 4-7-1 0-4 4-7 5-12Z" />
              </svg>
              {streak} {mode === "daily" ? "gün" : "tur"}
            </div>
          )}
          <ol
            className="pips"
            aria-label={game.status === "playing" ? `${(game.round?.moves.length ?? 0) + 1}. tahmin` : "Oyun bitti"}
          >
            {game.steps.map((i) => (
              <li
                key={i}
                className={
                  i < (game.round?.moves.length ?? 0)
                    ? "used"
                    : i === (game.round?.moves.length ?? 0) && game.status === "playing"
                      ? "active"
                      : ""
                }
              />
            ))}
          </ol>
        </div>
        <Board
          key={mode + (game.round?.verdict.round ?? "")}
          game={game}
          number={number}
          mode={mode}
          practice={() => change("endless")}
        />
      </main>
      <footer className="credits">
        <a href="/games/">akinozgen.com/games</a>
      </footer>
      {sheet && <Sheet name={sheet} close={() => setSheet(null)} stats={shown} date={date} />}
    </div>
  );
}
