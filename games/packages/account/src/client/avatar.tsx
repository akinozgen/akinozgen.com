import { type AvatarId, isAvatar, type User } from "../protocol.ts";
import baykus from "./avatars/baykus.webp?no-inline";
import kedi from "./avatars/kedi.webp?no-inline";
import kirpi from "./avatars/kirpi.webp?no-inline";
import marti from "./avatars/marti.webp?no-inline";
import tilki from "./avatars/tilki.webp?no-inline";

/** The account's colour, from its number, so a new name keeps it: the same hash harfiyen colours a player's badge with. */
export function hueOf(tag: string): number {
  let h = 2166136261;
  for (let i = 0; i < tag.length; i++) h = Math.imul(h ^ tag.charCodeAt(i), 16777619);
  return (h >>> 0) % 360;
}

/** The first letter of the name's words. */
export const initialOf = (user: User): string => ([...user.base.trim()][0] ?? "?").toLocaleUpperCase("tr");

/** What each picture shows, for the picker's labels. */
export const AVATAR_LABELS: Record<AvatarId, string> = {
  kirpi: "Kirpi",
  baykus: "Baykuş",
  tilki: "Tilki",
  kedi: "Kedi",
  marti: "Martı",
};

/**
 * Their own files, not inlined: a page fetches only the picture it shows,
 * and a game's code stays as light for players who never sign in.
 */
const URLS: Record<AvatarId, string> = { kirpi, baykus, tilki, kedi, marti };

/** Where a picture is served from; null for anything not in the set (the letter badge). For other players' badges in the games. */
export const avatarSrc = (avatar: unknown): string | null => (isAvatar(avatar) ? URLS[avatar] : null);

/** A round badge: the picked picture, or the name's first letter on the account's own colour. */
export function Avatar({ user, size = "sm" }: { user: User; size?: "sm" | "md" | "lg" }): React.ReactElement {
  // A picture taken out of the set since this user was cached shows the letter.
  const picture = user.avatar ? URLS[user.avatar] : undefined;
  if (picture) return <img className={`account-avatar account-avatar--pic account-avatar--${size}`} src={picture} alt="" draggable={false} />;
  return (
    <span
      className={`account-avatar account-avatar--${size}`}
      style={{ "--account-hue": hueOf(user.tag) } as React.CSSProperties}
      aria-hidden="true"
    >
      {initialOf(user)}
    </span>
  );
}

export function PersonIcon(): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="8.5" r="3.6" />
      <path d="M4.8 19.6c1-3.4 3.8-5.6 7.2-5.6s6.2 2.2 7.2 5.6" />
    </svg>
  );
}
