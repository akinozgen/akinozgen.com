import { gameFinished } from "@akinozgen/account/client";
import type { ErrorCode, RoomInfo } from "@harfiyen/engine";
import { readJson, writeJson } from "@travelle/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChatButton, ChatDrawer, ChatIcon } from "../components/Chat.tsx";
import { GiveUp } from "../components/GiveUp.tsx";
import { Monogram } from "../components/Monogram.tsx";
import { onlinePlayers, type Players } from "../components/players.tsx";
import { PushOffer } from "../components/PushOffer.tsx";
import { SignInCard } from "../components/SignIn.tsx";
import { RulesIcon, TopBar } from "../components/TopBar.tsx";
import type { Lexicons } from "../game/lexicons.ts";
import { listNames, splitName } from "../game/names.ts";
import { go } from "../game/route.ts";
import { ownerOf, useSession } from "../game/session.ts";
import type { SocketConstructor } from "../game/socket.ts";
import { playNudge } from "../game/sound.ts";
import { locative } from "../game/turkish.ts";
import { type OnlineGame, type SkipVote, useOnlineGame, waitingSeat, wasSeated } from "../game/useOnlineGame.ts";
import { Dots, GameScreen } from "./GameScreen.tsx";

const HUB = "#/cevrimici";
const TURN_TITLE = "(Sıra sende) harfiyen";
const NUDGE_TITLE = "(Dürtüldün!) harfiyen";
const CHAT_TITLE = "(Yeni mesaj) harfiyen";
const TITLES = [TURN_TITLE, NUDGE_TITLE, CHAT_TITLE];
/** How long the page shakes for a nudge; the class comes off after. */
export const SHAKE_MS = 650;
/** How long a word at the top stays: who nudged, or what the other player wrote. */
const NUDGE_TOAST_MS = 3500;
export const CHAT_TOAST_MS = 4000;
/** The longest a chat line runs in the word at the top; the rest is in the chat. */
const TOAST_CHARS = 90;

/** Whether the chat was left open, on a computer; a phone's always starts closed. */
const CHAT_OPEN_KEY = "harfiyen:chat-open:v1";
/** Wide enough for the chat to sit beside the game rather than take the screen. */
const WIDE = "(min-width: 881px)";

function isWide(): boolean {
  return window.matchMedia?.(WIDE).matches ?? true;
}

function useWide(): boolean {
  const [wide, setWide] = useState(isWide);
  useEffect(() => {
    const query = window.matchMedia?.(WIDE);
    if (!query) return;
    const update = (): void => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return wide;
}

/** Errors that leave nothing to show of the room. */
const ENDINGS: readonly ErrorCode[] = ["yok", "iptal", "dolu", "kapali", "surum"];

interface RoomProps {
  code: string;
  lexicons: Lexicons | null;
  failed: boolean;
  onRetry: () => void;
  onRules: () => void;
  blocked: boolean;
  waiting: number;
  /** For tests. */
  WebSocket?: SocketConstructor;
}

/**
 * One online game by its code: the invitation, the game, its end and a
 * rematch. Online play goes with an account: opened signed out, the room
 * offers the sign-in instead, and opens by itself once someone signs in.
 */
export function OnlineRoom(props: RoomProps): React.ReactElement {
  const session = useSession();
  if (session.status === "in" && session.user) {
    // Another account signing in here gets a room of its own: nothing of the last one's carries over.
    return <LiveRoom key={ownerOf(session.user)} name={session.user.name} {...props} />;
  }
  return (
    <>
      <RoomTop waiting={props.waiting} onRules={props.onRules} />
      {session.status === "out" ? <SignInCard code={props.code} /> : <RoomLoading code={props.code} connection="connecting" />}
    </>
  );
}

/** The top bar in a room: the chat (once there is one), the way back to the list, the rules. */
function RoomTop({ waiting, onRules, chat }: { waiting: number; onRules: () => void; chat?: React.ReactNode }): React.ReactElement {
  return (
    <TopBar section="online" waiting={waiting}>
      {chat}
      <a className="icon-button" href={HUB} aria-label="Oyunların" title="Oyunların">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 6h11M9 12h11M9 18h11" />
          <circle cx="4.5" cy="6" r="1" />
          <circle cx="4.5" cy="12" r="1" />
          <circle cx="4.5" cy="18" r="1" />
        </svg>
      </a>
      <button type="button" className="icon-button" aria-label="Nasıl oynanır" title="Nasıl oynanır" onClick={onRules}>
        <RulesIcon />
      </button>
    </TopBar>
  );
}

function LiveRoom({ code, lexicons, failed, onRetry, onRules, blocked, waiting, WebSocket, name }: RoomProps & { name: string }): React.ReactElement {
  const api = useOnlineGame(code, lexicons, { name, WebSocket });
  const { room, error } = api;
  // Seated here once: a rematch of three or four that began without this player leaves them out.
  const seated = useRef(false);
  if (room?.you !== null && room?.you !== undefined) seated.current = true;

  // A game played here to its end: the account may ask about the leaderboards.
  const phase = room?.phase;
  const played = useRef(false);
  useEffect(() => {
    if (phase === "playing" && seated.current) played.current = true;
    else if (phase === "over" && played.current) {
      played.current = false;
      gameFinished();
    }
  }, [phase]);

  // A nudge or a chat line blinks the title of a tab in the background.
  const [blink, setBlink] = useState<Blink | null>(null);
  useEffect(() => {
    if (api.nudged) setBlink({ id: api.nudged.id, title: NUDGE_TITLE });
  }, [api.nudged]);
  useEffect(() => {
    if (api.chat.heard) setBlink({ id: Date.now(), title: CHAT_TITLE });
  }, [api.chat.heard]);
  useTurnTitle(api.yourTurn, blink);

  // The chat's drawer: the top bar's button and the word at the top open it. A computer remembers it
  // open; a phone, where it takes the whole screen, closes it when the screen turns narrow.
  const wide = useWide();
  const [chatOpen, setChatOpen] = useState(() => isWide() && readJson<boolean>(CHAT_OPEN_KEY) === true);
  const showChat = useCallback((open: boolean) => {
    setChatOpen(open);
    if (isWide()) writeJson(CHAT_OPEN_KEY, open);
  }, []);
  useEffect(() => {
    if (!wide) setChatOpen(false);
  }, [wide]);

  const top = (
    <RoomTop
      waiting={waiting}
      onRules={onRules}
      chat={api.chat.open && <ChatButton unread={api.chat.unread} open={chatOpen} onToggle={() => showChat(!chatOpen)} />}
    />
  );

  // Seated in a game that has begun: nobody else may take a seat, so a visitor here has come too late.
  const late = room !== null && room.phase !== "waiting" && room.you === null;
  if ((error && ENDINGS.includes(error)) || late) {
    const many = (room?.max ?? room?.seats.length ?? 2) > 2;
    // Seated here before, on this page or before a reload: a rematch began without this player.
    const why = late && (seated.current || ((room?.gameNo ?? 0) > 1 && wasSeated(code))) ? "sensiz" : late || error === "dolu" ? (many ? "masa" : "dolu") : error!;
    return (
      <>
        {top}
        <RoomGone code={code} error={why} />
      </>
    );
  }
  if (!room) {
    return (
      <>
        {top}
        <RoomLoading code={code} connection={api.connection} />
      </>
    );
  }
  return (
    <>
      {top}
      <RoomGame
        api={api}
        code={code}
        lexicons={lexicons}
        failed={failed}
        onRetry={onRetry}
        blocked={blocked}
        chatOpen={chatOpen}
        wide={wide}
        onChat={showChat}
      />
    </>
  );
}

/** A word at the top for a few seconds: who nudged, or what the other player just wrote. */
type Toast = { kind: "nudge"; text: string } | { kind: "chat"; name: string; text: string } | { kind: "note"; text: string };

/** Why a vote to skip didn't go: the server's clock says the day isn't up yet, or not in this game. */
export function skipRefusedText(wait: number): string {
  if (wait <= 0) return "Bu sırayı şu an atlatamazsın.";
  // Rounded up: "in 23 hours" when 23 h 59 min are left would come too soon.
  const minutes = Math.ceil(wait / 60_000);
  const when = minutes > 60 ? `${Math.ceil(wait / 3_600_000)} saat sonra` : minutes > 1 ? `${minutes} dakika sonra` : "birazdan";
  return `Henüz olmaz; ${when} oy verebilirsin.`;
}

function RoomGame({
  api,
  code,
  lexicons,
  failed,
  onRetry,
  blocked,
  chatOpen,
  wide,
  onChat,
}: {
  api: OnlineGame;
  code: string;
  lexicons: Lexicons | null;
  failed: boolean;
  onRetry: () => void;
  blocked: boolean;
  chatOpen: boolean;
  /** The chat sits beside the game, not over it. */
  wide: boolean;
  onChat: (open: boolean) => void;
}): React.ReactElement {
  const room = api.room!;
  // Three or four at the table (or invited to it); two play as they always have.
  const many = room.seats.length > 2;
  // Read from every state: a rematch of three or four can seat this player elsewhere.
  const me = room.you ?? waitingSeat(room);
  const table = api.table;
  const them = many ? (table.turn >= 0 && table.turn !== me ? table.turn : (me + 1) % room.seats.length) : 1 - me;
  const fullNames = room.seats.map((seat) => seat?.name ?? null);
  const names = useMemo(() => room.seats.map((seat) => (seat ? splitName(seat.name).base : "Rakip")), [room.seats]);
  const online = useMemo(() => room.seats.map((seat) => seat?.online ?? false), [room.seats]);
  const players = useMemo(() => {
    const all = onlinePlayers(
      me,
      names,
      online,
      room.seats.map((seat) => seat?.name ?? null),
    );
    // A table that waits shows only who has sat down: an empty seat has no score to show.
    if (!many || room.phase !== "waiting") return all;
    const others = all.others.filter((seat) => room.seats[seat] !== null);
    const tones = ["bot", "third", "fourth"] as const;
    return { ...all, others, tone: (seat: number) => (seat === me ? "you" : (tones[others.indexOf(seat)] ?? "bot")) };
  }, [me, names, online, many, room.phase, room.seats]);
  const open = api.connection === "open";
  const down = useLater(!open, 1500);
  const other = fullNames[them];

  // The rematch button: two ask and accept; at a bigger table, once two have asked, one of them begins it.
  const mine = room.rematch[me] ?? false;
  const theirs = room.rematch[them] ?? false;
  const askers = room.rematch.filter(Boolean).length;
  const again = !many
    ? {
        label: mine ? "Rövanş istendi" : theirs ? "Rövanşı kabul et" : "Rövanş iste",
        disabled: mine || !open,
        onClick: api.rematch,
      }
    : mine
      ? askers >= 2
        ? { label: `${askers} kişiyle başla`, disabled: !open, onClick: api.start }
        : { label: "Rövanş istendi", disabled: true, onClick: api.rematch }
      : { label: askers > 0 ? "Rövanşa katıl" : "Rövanş iste", disabled: !open, onClick: api.rematch };

  let instead: React.ReactNode = undefined;
  if (room.phase === "waiting") {
    if (!many) {
      instead =
        room.you === null ? (
          <JoinCard host={fullNames[room.host ?? them]} avatar={room.seats[room.host ?? them]?.avatar} onJoin={api.join} open={open} />
        ) : (
          <InviteCard code={code} onCancel={api.cancel} open={open} />
        );
    } else if (room.you === null) {
      instead = (
        <JoinCard
          host={room.host === null ? null : fullNames[room.host]}
          avatar={room.host === null ? null : room.seats[room.host]?.avatar}
          onJoin={api.join}
          open={open}
          room={room}
        />
      );
    } else if (room.you === room.host) {
      instead = (
        <InviteCard code={code} onCancel={api.cancel} open={open} room={room}>
          <StartRow room={room} open={open} onStart={api.start} />
        </InviteCard>
      );
    } else {
      instead = <SeatedCard code={code} room={room} open={open} onLeave={api.leave} />;
    }
  } else if (room.phase === "over" && !table.over) {
    instead = <ClosedCard api={api} again={again} many={many} me={me} them={them} other={other} />;
  } else if (room.phase === "playing" && api.out) {
    instead = <OutCard table={table} me={me} />;
  }

  const meta = (
    <>
      <span>Çevrimiçi</span>
      <span aria-hidden="true">·</span>
      <span className="stage__code">{code}</span>
      {room.phase !== "waiting" && (
        <>
          <span aria-hidden="true">·</span>
          <span>
            {room.gameNo > 1 ? `${room.gameNo}. oyun, ` : ""}
            {table.log.length === 0 ? "ilk hamle" : `${table.log.length}. hamle`}
          </span>
        </>
      )}
    </>
  );

  // A nudge from the other side: the page shakes, the phone buzzes, a knock sounds, and a word says who.
  const [toast, setToast] = useState<Toast | null>(null);
  const nudged = api.nudged;
  useEffect(() => {
    if (!nudged) return;
    shakePage();
    navigator.vibrate?.([120, 60, 120]);
    playNudge();
    const from = room.seats[nudged.from]?.name;
    setToast({ kind: "nudge", text: `${from ? splitName(from).base : "Rakibin"} seni dürttü!` });
    // Once per nudge; the room's names don't change it.
  }, [nudged]);

  // A vote to skip the server turned down: said at the top, since the button goes until it may.
  const skipRefused = api.skipRefused;
  useEffect(() => {
    if (skipRefused) setToast({ kind: "note", text: skipRefusedText(skipRefused.wait) });
  }, [skipRefused]);

  // The other player's line, while the chat is out of sight: a word at the top that opens it. (It has popped already.)
  const heard = api.chat.heard;
  useEffect(() => {
    if (!heard || (chatOpen && document.visibilityState !== "hidden")) return;
    setToast({ kind: "chat", name: names[heard.from] ?? "Rakibin", text: heard.text });
    // Once per line.
  }, [heard]);
  // Opened, the chat has it all: the word at the top goes.
  useEffect(() => {
    if (chatOpen) setToast((now) => (now?.kind === "chat" ? null : now));
  }, [chatOpen]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.kind === "chat" ? CHAT_TOAST_MS : NUDGE_TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);


  return (
    <div className={`room room--${room.phase}`}>
      {toast &&
        createPortal(
          toast.kind === "nudge" ? (
            <div className="toast" role="status" aria-live="assertive">
              <NudgeIcon />
              {toast.text}
            </div>
          ) : toast.kind === "note" ? (
            <div className="toast" role="status" aria-live="polite">
              {toast.text}
            </div>
          ) : (
            <div className="toast toast--chat" role="status" aria-live="polite">
              <button
                type="button"
                className="toast__open"
                onClick={() => {
                  setToast(null);
                  onChat(true);
                }}
              >
                <ChatIcon />
                <span className="toast__text">
                  <strong>{toast.name}:</strong> {shorten(toast.text, TOAST_CHARS)}
                </span>
              </button>
            </div>
          ),
          document.body,
        )}
      <GameScreen
        api={api}
        lexicons={lexicons}
        failed={failed}
        onRetry={onRetry}
        players={players}
        blocked={blocked || (chatOpen && !wide && api.chat.open)}
        meta={meta}
        waitingStatus={
          <span className="status__waiting">
            <span>Sıra {other ? locative(other) : "rakibinde"}. Kapatabilirsin; oyun seni bekler.</span>
            {room.phase === "playing" && !api.out && (
              <span className="status__buttons">
                <NudgeButton left={api.nudgesLeft} after={api.nudgeAfter} open={open} onNudge={api.nudge} />
                {api.skip?.open && <SkipButton skip={api.skip} name={players.name(api.skip.seat)} open={open} onSkip={api.voteSkip} />}
              </span>
            )}
          </span>
        }
        notice={
          !down ? undefined : (
            <span>
              Bağlantı koptu, yeniden bağlanıyor
              <Dots />
            </span>
          )
        }
        instead={instead}
        watching={room.phase === "playing" && api.out}
        end={{
          againLabel: again.label,
          againDisabled: again.disabled,
          onAgain: again.onClick,
          newLabel: "Oyunlara dön",
          onNew: () => go(HUB),
        }}
        actions={
          <>
            {room.phase === "playing" && !api.yourTurn && <PushOffer compact />}
            <a className="button" href={HUB}>
              Oyunlara dön
            </a>
            {room.phase === "playing" && !api.out && <GiveUp many={many} disabled={!open} onConfirm={api.resign} />}
          </>
        }
        overExtra={
          many ? <TableRematch rematch={room.rematch} me={me} players={players} /> : <Rematch mine={mine} theirs={theirs} other={other} />
        }
      />
      {api.chat.open &&
        createPortal(
          <ChatDrawer
            chat={api.chat}
            players={players}
            connected={open}
            open={chatOpen}
            wide={wide}
            onClose={() => onChat(false)}
          />,
          document.body,
        )}
    </div>
  );
}

/** `text`, cut to `max` characters (not halves of one) with an ellipsis if it's longer. */
function shorten(text: string, max: number): string {
  const chars = [...text];
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : text;
}

/** `flag`, once it has held for `ms`; false again at once. */
function useLater(flag: boolean, ms: number): boolean {
  const [later, setLater] = useState(false);
  useEffect(() => {
    if (!flag) {
      setLater(false);
      return;
    }
    const timer = setTimeout(() => setLater(true), ms);
    return () => clearTimeout(timer);
  }, [flag, ms]);
  return later;
}

let shakeTimer: ReturnType<typeof setTimeout> | undefined;

/** Shakes the whole page once (a flash instead, for those who'd rather nothing moved). */
export function shakePage(): void {
  const root = document.querySelector<HTMLElement>(".app");
  if (!root) return;
  root.classList.remove("is-nudged");
  // Read the layout so taking the class off and on again restarts the animation.
  void root.offsetWidth;
  root.classList.add("is-nudged");
  clearTimeout(shakeTimer);
  shakeTimer = setTimeout(() => root.classList.remove("is-nudged"), SHAKE_MS);
}

function NudgeIcon(): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="8" y="3.5" width="8" height="17" rx="2" />
      <path d="M4.5 8.5v7M19.5 8.5v7M2 10.5v3M22 10.5v3" />
    </svg>
  );
}

/** The time, ticking each second while `running`. */
function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}

/** "Dürt": a few a game, one every half minute, only while the other side has the move. */
function NudgeButton({ left, after, open, onNudge }: { left: number; after: number; open: boolean; onNudge: () => void }): React.ReactElement {
  const now = useNow(after > Date.now());
  const wait = Math.max(0, Math.ceil((after - now) / 1000));
  const label = left === 0 ? "Dürt, bu oyunda hakkın kalmadı" : wait > 0 ? "Dürt, biraz bekle" : `Dürt, ${left} hakkın kaldı`;
  return (
    <button type="button" className="nudge-button" onClick={onNudge} disabled={!open || left === 0 || wait > 0} aria-label={label} title={label}>
      <NudgeIcon />
      Dürt
      <span className={`nudge-button__count${wait > 0 ? " is-waiting" : ""}`} aria-hidden="true">
        {wait > 0 ? `${wait} sn` : left}
      </span>
    </button>
  );
}

/** Something that blinks the title of a tab in the background: a nudge, a chat line. `id` tells one from the next. */
interface Blink {
  id: number;
  title: string;
}

/**
 * While it's the player's turn and the tab is in the background, its title
 * says so; after a nudge or a chat line it blinks until the tab is looked at.
 */
function useTurnTitle(yourTurn: boolean, blink: Blink | null): void {
  // What the title says between blinks: whose turn it is, or the page's own.
  const usual = useRef<() => string>(() => TURN_TITLE);
  useEffect(() => {
    if (!blink || document.visibilityState !== "hidden") return;
    let on = true;
    document.title = blink.title;
    const timer = setInterval(() => {
      on = !on;
      document.title = on ? blink.title : usual.current();
    }, 1000);
    // Seen: the blinking stops; the title below puts the usual one back.
    const stop = (): void => {
      if (document.visibilityState === "visible") clearInterval(timer);
    };
    document.addEventListener("visibilitychange", stop);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", stop);
    };
  }, [blink]);
  useEffect(() => {
    const before = TITLES.includes(document.title) ? "harfiyen" : document.title;
    const title = (): string => (yourTurn && document.visibilityState === "hidden" ? TURN_TITLE : before);
    usual.current = title;
    const update = (): void => {
      document.title = title();
    };
    update();
    document.addEventListener("visibilitychange", update);
    window.addEventListener("focus", update);
    return () => {
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("focus", update);
      document.title = before;
    };
  }, [yourTurn]);
}

/** The invitation's link, and the words that go with it. */
function inviteLink(code: string): string {
  return `${window.location.origin}${window.location.pathname}#/oda/${code}`;
}

function inviteMessage(max: number): string {
  return max > 2
    ? `harfiyen'de ${max} kişilik bir masa kurdum, gelir misin? Sırayla oynanır, acele yok:`
    : "harfiyen'de benimle bir el oynar mısın? Sırayla oynanır, acele yok:";
}

/**
 * The host's card while the room waits: the code and the link to send. At a
 * table of three or four, who has sat down so far and (`children`) the way
 * to begin without waiting for the rest.
 */
function InviteCard({
  code,
  onCancel,
  open,
  room,
  children,
}: {
  code: string;
  onCancel: () => void;
  open: boolean;
  /** A table of three or four. */
  room?: RoomInfo;
  children?: React.ReactNode;
}): React.ReactElement {
  const link = inviteLink(code);
  const many = room !== undefined;
  const message = inviteMessage(room?.seats.length ?? 2);
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const canShare = typeof navigator.share === "function";

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2200);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // An older browser, or a page that may not write the clipboard: the old way.
      field.current?.select();
      document.execCommand?.("copy");
    }
    setCopied(true);
  };

  const share = (): void => {
    navigator.share({ title: "harfiyen", text: message, url: link }).catch(() => {});
  };

  return (
    <section className="invite" aria-label="Davet">
      <div className="invite__head">
        <div className="invite__heading">
          <p className="invite__kicker">{many ? `${room.seats.length} kişilik masa hazır` : "Davet hazır"}</p>
          <h2 className="invite__title">{many ? "Linki arkadaşlarına gönder" : "Linki arkadaşına gönder"}</h2>
        </div>
        <div className="invite__code" role="img" aria-label={`Oda kodu: ${code.split("").join(" ")}`}>
          {code.split("").map((char, i) => (
            <span key={i} className="code-tile" style={{ animationDelay: `${i * 40}ms` }}>
              {char}
            </span>
          ))}
        </div>
      </div>

      <div className="invite__link">
        <input ref={field} className="invite__field" readOnly value={link} aria-label="Davet linki" onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className={`button button--primary invite__copy${copied ? " is-done" : ""}`} onClick={copy}>
          {copied ? (
            <>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
              Kopyalandı
            </>
          ) : (
            <>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="8.5" y="8.5" width="11" height="11" rx="2.5" />
                <path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
              </svg>
              Kopyala
            </>
          )}
        </button>
      </div>

      <div className="invite__share">
        {canShare && (
          <button type="button" className="button" onClick={share}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 15V4M8 8l4-4 4 4" />
              <path d="M6 11H5a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7a1 1 0 0 0-1-1h-1" />
            </svg>
            Paylaş
          </button>
        )}
        <a
          className="button invite__wa"
          href={`https://wa.me/?text=${encodeURIComponent(`${message} ${link}`)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4.5 19.5 5.6 16A7.5 7.5 0 1 1 8.4 18.6z" />
            <path d="M9.3 9.2c.3 2.2 2.3 4.4 4.9 5.3l1.1-1.2-1.6-.9-.7.6c-.9-.4-1.9-1.4-2.3-2.3l.6-.7-.8-1.6z" />
          </svg>
          WhatsApp
        </a>
      </div>

      {many && <SeatList room={room} />}
      {children}

      <PushOffer invite table={many} compact />

      <div className="invite__foot">
        <p className="invite__hint">
          {many
            ? "Masa dolunca oyun kendiliğinden başlar; bu sayfayı kapatabilirsin."
            : "Arkadaşın katılınca oyun başlar; bu sayfayı kapatabilirsin."}
        </p>
        {asking ? (
          <div className="invite__confirm" role="group" aria-label="Daveti geri al">
            <span>Link artık çalışmaz.</span>
            <button type="button" className="link-button" onClick={() => setAsking(false)}>
              Vazgeç
            </button>
            <button
              type="button"
              className="link-button invite__withdraw"
              disabled={!open}
              onClick={() => {
                onCancel();
                go(HUB);
              }}
            >
              Geri al
            </button>
          </div>
        ) : (
          <button type="button" className="link-button invite__withdraw" onClick={() => setAsking(true)}>
            Daveti geri al
          </button>
        )}
      </div>
    </section>
  );
}

function JoinCard({
  host,
  avatar,
  onJoin,
  open,
  room,
}: {
  host: string | null;
  /** The host's picture; missing for the letters. */
  avatar?: string | null;
  onJoin: () => void;
  open: boolean;
  /** A table of three or four. */
  room?: RoomInfo;
}): React.ReactElement {
  return (
    <section className="join" aria-label="Davet">
      <div className="join__who">
        <Monogram name={host} avatar={avatar} size="lg" />
        <div className="join__text">
          <p className="invite__kicker">{room ? `${room.seats.length} kişilik masa` : "Davet"}</p>
          <h2 className="join__title">
            <strong>{host ?? "Biri"}</strong> {room ? "seni masasına çağırıyor" : "seninle oynamak istiyor"}
          </h2>
        </div>
      </div>
      {room && <SeatList room={room} />}
      <p className="join__hint">
        {room
          ? "Masa dolunca ya da masayı kuran başlatınca oyun başlar. Sırayla oynanır, süre yok."
          : "Sırayla oynanır, süre yok: hamleni yap, kapat; sıra sana gelince devam et."}
      </p>
      <div className="join__actions">
        <a className="button" href={HUB}>
          Vazgeç
        </a>
        <button type="button" className="button button--primary" onClick={onJoin} disabled={!open}>
          Oyuna katıl
        </button>
      </div>
    </section>
  );
}

/** What the rematch button says and does. */
interface Again {
  label: string;
  disabled: boolean;
  onClick: () => void;
}

/** A game nobody moved in for a month: closed without a result. */
function ClosedCard({
  api,
  again,
  many,
  me,
  them,
  other,
}: {
  api: OnlineGame;
  again: Again;
  many: boolean;
  me: number;
  them: number;
  other: string | null;
}): React.ReactElement {
  const room = api.room!;
  const mine = room.rematch[me] ?? false;
  const theirs = room.rematch[them] ?? false;
  const askers = room.seats.flatMap((seat, i) => (room.rematch[i] && i !== me && seat ? [splitName(seat.name).base] : []));
  return (
    <section className="join" aria-label="Oyun kapandı">
      <p className="invite__kicker">Oyun kapandı</p>
      <h2 className="join__title">Uzun süre hamle yapılmadığı için bu oyun sonuçsuz kapandı.</h2>
      <div className="join__actions">
        <a className="button" href={HUB}>
          Oyunlara dön
        </a>
        {many ? (
          <button type="button" className="button button--primary" onClick={again.onClick} disabled={again.disabled}>
            {again.label === "Rövanş iste" ? "Yeniden oyna" : again.label}
          </button>
        ) : (
          <button type="button" className="button button--primary" onClick={api.rematch} disabled={mine || api.connection !== "open"}>
            {mine ? "Rövanş istendi" : theirs ? "Rövanşı kabul et" : "Yeniden oyna"}
          </button>
        )}
      </div>
      {many
        ? askers.length > 0 && <p className="join__hint">{listNames(askers)} yeniden oynamak istiyor.</p>
        : theirs && !mine && other && <p className="join__hint">{splitName(other).base} yeniden oynamak istiyor.</p>}
    </section>
  );
}

function Rematch({ mine, theirs, other }: { mine: boolean; theirs: boolean; other: string | null }): React.ReactElement {
  const name = other ? splitName(other).base : "Rakibin";
  const text = mine
    ? theirs
      ? "Yeni oyun başlıyor…"
      : `Rövanş isteğin iletildi. ${name} kabul edince yeni oyun burada başlar.`
    : theirs
      ? `${name} rövanş istiyor.`
      : "Rövanş istersen aynı odada yeni bir oyun başlar.";
  return (
    <div className={`panel__rematch${theirs && !mine ? " is-asked" : ""}`} role="status">
      <h2 className="panel__title">Rövanş</h2>
      <p>{text}</p>
    </div>
  );
}

/**
 * The rematch at a table of three or four: who has asked so far. Everyone
 * asking begins it at once; two or more, and one of them may begin it with
 * just those.
 */
function TableRematch({ rematch, me, players }: { rematch: readonly boolean[]; me: number; players: Players }): React.ReactElement {
  const mine = rematch[me] ?? false;
  const others = players.others.filter((seat) => rematch[seat]).map((seat) => players.name(seat));
  const askers = others.length + (mine ? 1 : 0);
  const all = askers === rematch.length;
  const text = all
    ? "Yeni oyun başlıyor…"
    : mine
      ? askers >= 2
        ? `${listNames(others)} de istiyor. Herkesi bekleyebilir ya da şimdi isteyenlerle başlayabilirsin; istemeyenler yeni oyunda olmaz.`
        : "Rövanş isteğin iletildi. Herkes isterse yeni oyun burada başlar; bir kişi daha isterse beklemeden başlayabilirsiniz."
      : others.length > 0
        ? `${listNames(others)} rövanş istiyor. Katılırsan yeni oyunda sen de olursun.`
        : "Rövanş istersen aynı odada yeni bir oyun başlar; masada oturma sırası yeniden çekilir.";
  return (
    <div className={`panel__rematch${others.length > 0 && !mine ? " is-asked" : ""}`} role="status">
      <h2 className="panel__title">Rövanş</h2>
      <p>{text}</p>
    </div>
  );
}

/** Who has sat down at a table that waits, and the empty seats left. */
function SeatList({ room }: { room: RoomInfo }): React.ReactElement {
  const taken = room.seats.filter(Boolean).length;
  return (
    <section className="seats" aria-label="Masadakiler">
      <p className="seats__head">
        <span>Masadakiler</span>
        <span className="seats__count" aria-label={`${room.seats.length} kişiden ${taken} kişi oturdu`}>
          {taken}/{room.seats.length}
        </span>
      </p>
      <ol className="seats__list">
        {room.seats.map((seat, i) => (
          <li key={i} className={`seats__seat${seat ? "" : " is-empty"}${i === room.you ? " is-you" : ""}`}>
            <Monogram name={seat?.name ?? null} avatar={seat?.avatar} size="sm" />
            <span className="seats__name">{seat ? (i === room.you ? "Sen" : splitName(seat.name).base) : "Boş yer"}</span>
            {i === room.host && <span className="seats__tag">Kurdu</span>}
            {seat && i !== room.you && (
              <span className={`seats__dot ${seat.online ? "is-online" : "is-away"}`} title={seat.online ? "Burada" : "Şu an burada değil"} />
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The host's way to begin before every seat is taken: two at least. */
function StartRow({ room, open, onStart }: { room: RoomInfo; open: boolean; onStart: () => void }): React.ReactElement {
  const taken = room.seats.filter(Boolean).length;
  return (
    <div className="seats__start">
      <button type="button" className="button button--primary" onClick={onStart} disabled={!open || taken < 2}>
        {taken < 2 ? "Başlat" : `${taken} kişiyle başlat`}
      </button>
      <p className="invite__hint">
        {taken < 2 ? "Biri katılınca beklemeden başlatabilirsin." : "Boş yerler kalkar; oyun oturanlarla başlar."}
      </p>
    </div>
  );
}

/** A player sat at someone else's table, waiting for it to fill or for its host to begin. */
function SeatedCard({ code, room, open, onLeave }: { code: string; room: RoomInfo; open: boolean; onLeave: () => void }): React.ReactElement {
  const host = room.host === null ? null : room.seats[room.host]?.name;
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2200);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(inviteLink(code));
      setCopied(true);
    } catch {
      // Nothing to fall back on without the field: the host has the link too.
    }
  };
  return (
    <section className="join" aria-label="Bekleme odası">
      <div className="join__text">
        <p className="invite__kicker">Bekleme odası</p>
        <h2 className="join__title">
          {host ? (
            <>
              <strong>{splitName(host).base}</strong> masasındasın
            </>
          ) : (
            "Masadasın"
          )}
        </h2>
      </div>
      <SeatList room={room} />
      <p className="join__hint">Masa dolunca ya da masayı kuran başlatınca oyun başlar; bu sayfayı kapatabilirsin.</p>
      <div className="join__actions">
        {asking ? (
          <>
            <button type="button" className="button" onClick={() => setAsking(false)}>
              Vazgeç
            </button>
            <button
              type="button"
              className="button button--danger"
              disabled={!open}
              onClick={() => {
                onLeave();
                go(HUB);
              }}
            >
              Masadan kalk
            </button>
          </>
        ) : (
          <>
            <button type="button" className="button" onClick={() => setAsking(true)}>
              Ayrıl
            </button>
            <button type="button" className="button" onClick={copy}>
              {copied ? "Kopyalandı" : "Linki kopyala"}
            </button>
          </>
        )}
      </div>
    </section>
  );
}

/** A player who has left the game, or been dropped from it: the rest play on, and this one watches. */
function OutCard({ table, me }: { table: OnlineGame["table"]; me: number }): React.ReactElement {
  const dropped = table.log.some((turn) => turn.kind === "resign" && turn.player === me && turn.forced);
  return (
    <section className="out-card" aria-label="Oyundan ayrıldın">
      <p className="out-card__title">
        <strong>{dropped ? "Sıran iki kez atlandığı için oyundan düştün." : "Oyundan ayrıldın."}</strong> Oyun diğerleriyle sürüyor; hamleleri
        buradan izleyebilirsin, bitince sıralamada yerini görürsün.
      </p>
    </section>
  );
}

/**
 * "Sırasını atla": at a table of three or four, once the player whose turn
 * it is has let a day go by, the others may vote to pass for them. Enough
 * votes and they pass; skipped twice in a row, they're out.
 */
function SkipButton({ skip, name, open, onSkip }: { skip: SkipVote; name: string; open: boolean; onSkip: () => void }): React.ReactElement | null {
  // A day is long: a look once a minute is plenty, and the vote count comes with each state.
  const [looked, look] = useState(0);
  const now = Date.now();
  useEffect(() => {
    const wait = skip.after - Date.now();
    if (wait <= 0) return;
    const timer = setTimeout(() => look((n) => n + 1), Math.min(60_000, wait + 50));
    return () => clearTimeout(timer);
  }, [skip.after, looked]);
  if (now < skip.after && skip.votes === 0) return null;
  const why =
    skip.strikes > 0
      ? `${name} bir kez daha atlanırsa oyundan düşer.`
      : `Yeterli oy çıkınca ${name} bu turu pas geçmiş sayılır.`;
  const label = skip.voted ? `Oy verdin, ${skip.votes}/${skip.needed}` : `Sırasını atla, ${skip.votes}/${skip.needed} oy. ${why}`;
  return (
    <button
      type="button"
      className={`nudge-button skip-button${skip.voted ? " is-voted" : ""}`}
      onClick={onSkip}
      disabled={!open || skip.voted || now < skip.after}
      aria-label={label}
      title={why}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 6v12l9-6zM18 6v12" />
      </svg>
      {skip.voted ? "Oy verdin" : "Sırasını atla"}
      <span className="nudge-button__count" aria-hidden="true">
        {skip.votes}/{skip.needed}
      </span>
    </button>
  );
}

const GONE: Record<string, { title: string; text: string }> = {
  yok: {
    title: "Bu oda bulunamadı",
    text: "Kod yanlış olabilir ya da oda artık yok: kimsenin katılmadığı davetler ve biten oyunlar bir hafta sonra silinir.",
  },
  iptal: { title: "Davet geri alındı", text: "Bu daveti gönderen kişi geri aldı." },
  dolu: { title: "Bu oda dolu", text: "Bu oyunda iki oyuncu var; davete senden önce başka biri katılmış olabilir." },
  masa: { title: "Bu masa dolu", text: "Oyun başladı; davete senden önce başkaları katılmış olabilir." },
  sensiz: { title: "Rövanş sensiz başladı", text: "Rövanş isteyenler yeni oyuna başladı; bu masada artık yerin yok." },
  kapali: { title: "Çevrimiçi oyun şu an kapalı", text: "Biraz sonra yeniden dene. Bu arada bilgisayara karşı oynayabilirsin." },
  surum: { title: "harfiyen güncellendi", text: "Devam etmek için sayfayı yenile." },
};

function RoomGone({ code, error }: { code: string; error: ErrorCode | "masa" | "sensiz" }): React.ReactElement {
  const { title, text } = GONE[error] ?? GONE.yok;
  return (
    <main className="gone">
      <section className="gone__card" role="alert">
        <p className="invite__kicker">Oda {code}</p>
        <h2 className="gone__title">{title}</h2>
        <p className="gone__text">{text}</p>
        <div className="gone__actions">
          {error === "surum" ? (
            <button type="button" className="button button--primary" onClick={() => window.location.reload()}>
              Sayfayı yenile
            </button>
          ) : (
            <a className="button button--primary" href={HUB}>
              Oyunlarına dön
            </a>
          )}
          <a className="button" href="#/">
            Bilgisayara karşı oyna
          </a>
        </div>
      </section>
    </main>
  );
}

/** Before the room answers: the game's shape, empty, so nothing jumps when it arrives. */
function RoomLoading({ code, connection }: { code: string; connection: string }): React.ReactElement {
  return (
    <main className="stage room-loading" aria-busy="true">
      <section className="stage__board">
        <div className="stage__meta only-wide">
          <p className="stage__when">
            <span>Çevrimiçi</span>
            <span aria-hidden="true">·</span>
            <span className="stage__code">{code}</span>
          </p>
        </div>
        <div className="frame">
          <div className="skeleton-board" />
        </div>
        <div className="play">
          <p className="status status--wait" role="status">
            <span className="status__loading">
              {connection === "closed" ? "Sunucuya ulaşılamadı, yeniden deneniyor…" : "Oda açılıyor…"}
            </span>
          </p>
        </div>
      </section>
      <aside className="panel room-loading__panel" aria-hidden="true">
        <span className="skeleton-line" style={{ width: "40%" }} />
        <span className="skeleton-block" />
        <span className="skeleton-line" style={{ width: "70%" }} />
        <span className="skeleton-line" style={{ width: "55%" }} />
      </aside>
    </main>
  );
}
