/**
 * Notices for the phone app through Firebase Cloud Messaging (HTTP v1),
 * with nothing but WebCrypto: the service account's key signs a short-lived
 * JWT, Google's token endpoint swaps it for an access token, and the access
 * token authorises one request per notice. Everything that touches the
 * outside world (`fetch`, the clock) is handed in.
 */
import { fromBase64Url, type Notice, toBase64Url } from "./webpush.ts";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
/** An access token is asked for as long-lived as Google allows, and renewed this long before it ends. */
const LIFETIME = 3600;
const RENEW_BEFORE = 5 * 60;
/** Turn-based: a notice is still worth having a day later. */
const TTL = "86400s";

/** What a registration token looks like to us: the characters FCM uses, and a sane length. */
export const validFcmToken = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 512 && /^[A-Za-z0-9_:.-]+$/.test(value);

/** The parts of a service account's JSON that sending needs. */
export interface ServiceAccount {
  client_email: string;
  project_id: string;
  private_key: string;
}

/** The service account behind the Worker secret, or null if the secret isn't one. */
export function parseServiceAccount(json: string | undefined): ServiceAccount | null {
  if (!json) return null;
  try {
    const account = JSON.parse(json) as Partial<ServiceAccount> | null;
    if (!account || typeof account !== "object") return null;
    const { client_email, project_id, private_key } = account;
    if (typeof client_email !== "string" || typeof private_key !== "string") return null;
    if (typeof project_id !== "string" || !/^[a-z][a-z0-9-]{3,}$/.test(project_id)) return null;
    return { client_email, project_id, private_key };
  } catch {
    return null;
  }
}

/** The service account's signing key (PEM, PKCS#8) and who it is. */
export async function fcmKeys(json: string): Promise<{ account: ServiceAccount; key: CryptoKey }> {
  const account = parseServiceAccount(json);
  if (!account) throw new Error("not a service account");
  const body = account.private_key.replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "");
  const key = await crypto.subtle.importKey(
    "pkcs8",
    fromBase64Url(body.replace(/\+/g, "-").replace(/\//g, "_")),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return { account, key };
}

const encoder = new TextEncoder();
const part = (value: unknown): string => toBase64Url(encoder.encode(JSON.stringify(value)));

/** The JWT Google swaps for an access token: RS256, valid for an hour from `now` (ms). */
export async function signedAssertion(keys: { account: ServiceAccount; key: CryptoKey }, now: number): Promise<string> {
  const iat = Math.floor(now / 1000);
  const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iss: keys.account.client_email, scope: SCOPE, aud: TOKEN_URL, iat, exp: iat + LIFETIME })}`;
  const signature = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keys.key, encoder.encode(unsigned)));
  return `${unsigned}.${toBase64Url(signature)}`;
}

/** The message FCM is asked to deliver: data only, so the app decides how to show it. */
export function fcmMessage(token: string, notice: Notice): unknown {
  return {
    message: {
      token,
      data: { title: notice.title, body: notice.body, url: notice.url, tag: notice.tag },
      android: { priority: "high", collapse_key: notice.tag, ttl: TTL },
    },
  };
}

/** How a send came out: delivered to FCM, the token is dead for good, or nothing more to do about it. */
export type FcmResult = "sent" | "gone" | "failed";

interface FcmError {
  error?: { status?: string; message?: string; details?: { errorCode?: string; fieldViolations?: { field?: string }[] }[] };
}

/** Whether FCM's answer to `status` says the registration token itself is no good. */
async function tokenIsDead(response: Response): Promise<boolean> {
  if (response.status !== 404 && response.status !== 400) return false;
  let body: FcmError;
  try {
    body = (await response.json()) as FcmError;
  } catch {
    return false;
  }
  const error = body.error;
  if (!error) return false;
  const codes = [error.status, ...(error.details ?? []).map((detail) => detail.errorCode)];
  if (response.status === 404) return codes.includes("UNREGISTERED");
  // A 400 is the token's fault only when it says so: the rest of the message is ours and always the same shape.
  const field = (error.details ?? []).some((detail) => (detail.fieldViolations ?? []).some((v) => v.field === "message.token"));
  return codes.includes("INVALID_ARGUMENT") && (field || /registration token|device token/i.test(error.message ?? ""));
}

export interface FcmDeps {
  fetch: (input: string, init: RequestInit) => Promise<Response>;
  /** Milliseconds, like `Date.now()`. */
  now: () => number;
}

export interface Fcm {
  /** Sends one notice to one registration token; never throws. */
  send(token: string, notice: Notice): Promise<FcmResult>;
}

/**
 * A sender for one service account. The access token is kept (for the life
 * of this sender: in the Worker, one per isolate) until five minutes before
 * it ends, and callers asking while one is being fetched share that fetch.
 */
export function fcmSender(json: string, deps: FcmDeps): Fcm {
  let keys: Promise<{ account: ServiceAccount; key: CryptoKey }> | null = null;
  let cached: { token: string; until: number } | null = null;
  let pending: Promise<string> | null = null;

  const fetchToken = async (): Promise<string> => {
    keys ??= fcmKeys(json);
    const now = deps.now();
    const assertion = await signedAssertion(await keys, now);
    const response = await deps.fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString(),
    });
    if (!response.ok) throw new Error(`token ${response.status}`);
    const answer = (await response.json()) as { access_token?: unknown; expires_in?: unknown };
    if (typeof answer.access_token !== "string" || !answer.access_token) throw new Error("no access token");
    const seconds = typeof answer.expires_in === "number" && answer.expires_in > 0 ? answer.expires_in : LIFETIME;
    cached = { token: answer.access_token, until: now + (seconds - RENEW_BEFORE) * 1000 };
    return answer.access_token;
  };

  const accessToken = (): Promise<string> => {
    if (cached && deps.now() < cached.until) return Promise.resolve(cached.token);
    pending ??= fetchToken().finally(() => {
      pending = null;
    });
    return pending;
  };

  return {
    async send(token, notice) {
      try {
        const access = await accessToken();
        const { account } = await keys!;
        const response = await deps.fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
          method: "POST",
          headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
          body: JSON.stringify(fcmMessage(token, notice)),
        });
        if (response.ok) return "sent";
        // The access token was refused: the next send gets a fresh one.
        if (response.status === 401) cached = null;
        return (await tokenIsDead(response)) ? "gone" : "failed";
      } catch {
        // A notice that doesn't go out is a notice missed, nothing more.
        return "failed";
      }
    },
  };
}
