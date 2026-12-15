import { useEffect, useId, useState } from "react";
import { type Board, BOARDS, type BoardEntry, type BoardGame, type User } from "../protocol.ts";
import { openAccountSheet } from "./AccountButton.tsx";
import { fetchBoard } from "./api.ts";
import { Avatar } from "./avatar.tsx";
import { boardText, count, fill, pageLanguage } from "./boardText.ts";
import { Spinner } from "./icons.tsx";
import { useAccount } from "./store.ts";

/**
 * The games' leaderboards on the page: the question a player is asked once,
 * after their first game, and the board a game shows under its statistics.
 */

/** "Neşeli Kirpi #4821" as a badge can draw it. */
function badgeOf(entry: Pick<BoardEntry, "name" | "avatar">): User {
  const [base, tag = ""] = entry.name.split(" #");
  return { name: entry.name, base, tag, chosen: null, avatar: entry.avatar, email: null, provider: "", createdAt: 0 };
}

const clock = (seconds: number): string => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor(seconds / 60) % 60;
  const s = String(seconds % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
};

/** A line's numbers in words: "3 tahmin · 1:12", "Bilemedi", "12/15 bildi". */
export function scoreText(entry: BoardEntry, game: BoardGame, lang: string): string {
  const text = boardText(lang);
  if (entry.best !== undefined) return fill(text.best, { n: entry.best });
  if (entry.wins !== undefined) return fill(game === "harfiyen" ? text.won : text.solved, { wins: entry.wins, played: entry.played ?? 0 });
  if (entry.won === false) return text.lost;
  const parts: string[] = [];
  if (entry.score !== undefined) parts.push(count(lang, text.points, entry.score));
  if (entry.guesses !== undefined) parts.push(count(lang, text.guesses, entry.guesses));
  if (entry.hints) parts.push(count(lang, text.hints, entry.hints));
  if (entry.seconds) parts.push(clock(entry.seconds));
  return parts.join(" · ");
}

/** The question, once a signed-in player who was never asked has finished a game. Answered either way, it's gone for good. */
export function BoardAsk(): React.ReactElement | null {
  const account = useAccount();
  const id = useId();
  const [saving, setSaving] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const user = account.user;
  if (!account.askBoards || !user || user.leaderboard !== null) return null;
  const text = boardText(pageLanguage());

  const answer = async (listed: boolean): Promise<void> => {
    setSaving(listed);
    setFailed(false);
    const error = await account.setListed(listed);
    setSaving(null);
    if (error) setFailed(true);
  };

  return (
    <section className="account-ask" role="region" aria-labelledby={`${id}-title`}>
      <div className="account-ask__body">
        <Avatar user={user} size="md" />
        <div>
          <h2 id={`${id}-title`} className="account-ask__title">
            {text.askTitle}
          </h2>
          <p className="account-ask__text">{text.askBody}</p>
        </div>
      </div>
      {failed && (
        <p className="account-ask__problem" role="alert">
          {text.notSaved}
        </p>
      )}
      <div className="account-ask__actions">
        <button type="button" className="account-btn" disabled={saving !== null} aria-busy={saving === false || undefined} onClick={() => void answer(false)}>
          {saving === false && <Spinner />}
          {text.no}
        </button>
        <button
          type="button"
          className="account-btn account-btn--primary"
          disabled={saving !== null}
          aria-busy={saving === true || undefined}
          onClick={() => void answer(true)}
        >
          {saving === true && <Spinner />}
          {text.yes}
        </button>
      </div>
    </section>
  );
}

type Loaded = { key: string; board: Board | null; failed: boolean };

/**
 * A game's leaderboards, one tab per mode (see BOARDS). `day`: the day's
 * puzzle the "today" boards show, as the game counts days. `lang`: the
 * game's language; the page's otherwise.
 */
export function Leaderboard({ game, day, lang }: { game: BoardGame; day?: string; lang?: string }): React.ReactElement {
  const language = lang ?? pageLanguage();
  const text = boardText(language);
  const boards = BOARDS[game].filter((board) => board.span === "week" || day !== undefined);
  const [tab, setTab] = useState(boards[0]?.id ?? "");
  const def = boards.find((board) => board.id === tab) ?? boards[0];
  const account = useAccount();
  const id = useId();
  const [tries, setTries] = useState(0);
  const key = [game, def?.id, day, account.status, account.user?.name, account.user?.avatar, account.user?.leaderboard, tries].join("|");
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (!def || account.status === "loading") return;
    let live = true;
    void fetchBoard(game, def.id, def.span === "day" ? day : undefined).then((reply) => {
      if (live) setLoaded({ key, board: reply.ok ? reply.data : null, failed: !reply.ok });
    });
    return () => {
      live = false;
    };
  }, [key]);

  const current = loaded?.key === key ? loaded : null;
  const board = current?.board ?? null;
  const me = board?.me ?? null;
  const mineShown = me?.listed && board?.top.some((entry) => entry.rank === me.rank && entry.name === me.name);

  const join = async (): Promise<void> => {
    setJoining(true);
    await account.setListed(true);
    setJoining(false);
  };

  const line = (entry: BoardEntry, you: boolean): React.ReactElement => (
    <li key={`${entry.rank}-${entry.name}`} className={`account-board__line${you ? " is-you" : ""}`}>
      <span className="account-board__rank">{entry.rank}</span>
      <Avatar user={badgeOf(entry)} size="sm" />
      <span className="account-board__who">
        <span className="account-board__id">
          <span className="account-board__name">{badgeOf(entry).base}</span>
          <span className="account-board__tag">#{badgeOf(entry).tag}</span>
          {you && <span className="account-board__you">{text.you}</span>}
        </span>
        <span className="account-board__score">{scoreText(entry, game, language)}</span>
      </span>
    </li>
  );

  return (
    <section className="account-board" aria-labelledby={`${id}-title`}>
      <div className="account-board__head">
        <h3 id={`${id}-title`} className="account-board__title">
          {text.heading}
        </h3>
        {def && <span className="account-board__span">{def.span === "day" ? text.day : text.week}</span>}
      </div>
      {boards.length > 1 && (
        <div className="account-board__tabs" role="tablist" aria-label={text.heading}>
          {boards.map((board) => (
            <button
              key={board.id}
              type="button"
              role="tab"
              aria-selected={board.id === def?.id}
              className={`account-board__tab${board.id === def?.id ? " is-on" : ""}`}
              onClick={() => setTab(board.id)}
            >
              {text.tabs[board.id] ?? board.id}
            </button>
          ))}
        </div>
      )}

      <div className="account-board__body" role="tabpanel" aria-busy={!current || undefined}>
        {!current ? (
          <p className="account-board__note">{text.loading}</p>
        ) : current.failed || !board ? (
          <p className="account-board__note">
            {text.failed}{" "}
            <button type="button" className="account-board__link" onClick={() => setTries((n) => n + 1)}>
              {text.retry}
            </button>
          </p>
        ) : (
          <>
            {board.top.length === 0 ? (
              <p className="account-board__note">{text.empty}</p>
            ) : (
              <ol className="account-board__list">{board.top.map((entry) => line(entry, !!me?.listed && entry.rank === me.rank && entry.name === me.name))}</ol>
            )}
            {me?.listed && !mineShown && <ol className="account-board__list account-board__list--me">{line(me, true)}</ol>}
            <div className="account-board__foot">
              {board.players > 0 && <span>{count(language, text.players, board.players)}</span>}
              {account.status === "out" && (
                <span>
                  {text.signIn}{" "}
                  <button type="button" className="account-board__link" onClick={openAccountSheet}>
                    {text.signInButton}
                  </button>
                </span>
              )}
              {account.user && account.user.leaderboard !== true && (
                <span>
                  {text.notListed} {me && !me.listed ? fill(text.wouldBe, { rank: me.rank }) : ""}{" "}
                  <button type="button" className="account-board__link" disabled={joining} onClick={() => void join()}>
                    {text.join}
                  </button>
                </span>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
