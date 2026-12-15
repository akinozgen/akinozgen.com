import { defaultName, displayName, nameTag } from "../../../harfiyen/src/names.ts";
import { isAvatar, type User } from "../protocol.ts";

/** An account as the database keeps it. */
export interface UserRow {
  /** 64 hex digits; also the account's public id in the games. */
  id: string;
  firebase_uid: string;
  email: string | null;
  provider: string;
  /** The player's own words; null keeps the default. */
  name: string | null;
  /** The picked picture (one of AVATARS); null shows the letter. Missing before migration 0006. */
  avatar?: string | null;
  created_at: number;
  seen_at: number;
  /** When the player agreed to the notice, and which version; null for accounts from before consent was asked. */
  consented_at?: number | null;
  consent_version?: string | null;
  /** On the leaderboards: 1 yes, 0 no, null never asked; and when that was answered. Missing before migration 0007. */
  leaderboard?: number | null;
  leaderboard_at?: number | null;
}

/** The account as its player sees it. The words default to two drawn from the id, as harfiyen's device names did. */
export function userOf(row: UserRow): User {
  const base = row.name ?? defaultName(row.id);
  return {
    name: displayName(base, row.id),
    base,
    tag: nameTag(row.id),
    chosen: row.name,
    avatar: isAvatar(row.avatar) ? row.avatar : null,
    leaderboard: row.leaderboard == null ? null : row.leaderboard === 1,
    email: row.email,
    provider: row.provider,
    createdAt: row.created_at,
  };
}
