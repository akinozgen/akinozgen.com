import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { fcmMessage, fcmSender, parseServiceAccount, signedAssertion, usableSender, validFcmToken } from "../src/server/fcm.ts";
import { fromBase64Url, toBase64Url } from "../src/server/webpush.ts";

const decoder = new TextDecoder();
const encoder = new TextEncoder();
const notice = { title: "Sıra sende", body: "Neşeli Kirpi KALEM yazdı, +24", url: "#/oda/K7Q2XM", tag: "K7Q2XM" };
const T0 = Date.UTC(2026, 11, 20);

let pair: CryptoKeyPair;
let json: string;

/** A service account's key file, around a key made here. */
beforeAll(async () => {
  pair = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const der = new Uint8Array((await crypto.subtle.exportKey("pkcs8", pair.privateKey)) as ArrayBuffer);
  const base64 = btoa(String.fromCharCode(...der)).replace(/(.{64})/g, "$1\n");
  json = JSON.stringify({
    type: "service_account",
    project_id: "demo-project",
    client_email: "sender@demo-project.iam.gserviceaccount.com",
    private_key: `-----BEGIN PRIVATE KEY-----\n${base64}\n-----END PRIVATE KEY-----\n`,
  });
});

interface Call {
  url: string;
  init: RequestInit;
}

/** A Google that answers token requests with `tokens` in turn, and sends with `send(call)`. */
function google(send: (call: Call) => Response = () => Response.json({ name: "projects/demo-project/messages/1" })) {
  const calls: Call[] = [];
  let issued = 0;
  const fetch = async (url: string, init: RequestInit): Promise<Response> => {
    const call = { url, init };
    calls.push(call);
    if (url === "https://oauth2.googleapis.com/token") return Response.json({ access_token: `access-${++issued}`, expires_in: 3600, token_type: "Bearer" });
    return send(call);
  };
  return { calls, fetch, tokens: () => calls.filter((c) => c.url.includes("oauth2")), sends: () => calls.filter((c) => c.url.includes("fcm.googleapis")) };
}

const clock = (start = T0) => {
  let now = start;
  return { now: () => now, tick: (ms: number) => (now += ms) };
};

describe("the service account", () => {
  it("is read from the secret, or refused", () => {
    expect(parseServiceAccount(json)).toMatchObject({ project_id: "demo-project", client_email: "sender@demo-project.iam.gserviceaccount.com" });
    expect(parseServiceAccount(undefined)).toBeNull();
    expect(parseServiceAccount("")).toBeNull();
    expect(parseServiceAccount("{")).toBeNull();
    expect(parseServiceAccount("null")).toBeNull();
    expect(parseServiceAccount(JSON.stringify({ client_email: "a@b", private_key: "k" }))).toBeNull();
    // The project id goes into a URL: only what a project id looks like.
    expect(parseServiceAccount(JSON.stringify({ client_email: "a@b", private_key: "k", project_id: "x/../y" }))).toBeNull();
  });

  it("takes registration tokens of the characters FCM uses, up to 512", () => {
    expect(validFcmToken("cK3_x:APA91b-Hf.9")).toBe(true);
    expect(validFcmToken("a".repeat(512))).toBe(true);
    for (const bad of ["", "a".repeat(513), "has space", "semi;colon", "yeni\nsatir", "ş", 5, null, undefined]) expect(validFcmToken(bad)).toBe(false);
  });
});

describe("the access token request", () => {
  it("signs an RS256 JWT with the claims Google asks for", async () => {
    const g = google();
    const fcm = fcmSender(json, { fetch: g.fetch, now: clock().now });
    expect(await fcm.send("tok", notice)).toBe("sent");

    const [call] = g.tokens();
    expect(call!.init.method).toBe("POST");
    const form = new URLSearchParams(call!.init.body as string);
    expect(form.get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
    const [head, claims, signature] = form.get("assertion")!.split(".") as [string, string, string];
    expect(JSON.parse(decoder.decode(fromBase64Url(head)))).toEqual({ alg: "RS256", typ: "JWT" });
    expect(JSON.parse(decoder.decode(fromBase64Url(claims)))).toEqual({
      iss: "sender@demo-project.iam.gserviceaccount.com",
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: T0 / 1000,
      exp: T0 / 1000 + 3600,
    });
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", pair.publicKey, fromBase64Url(signature), encoder.encode(`${head}.${claims}`));
    expect(ok).toBe(true);
    // And not a signature for something else.
    const other = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", pair.publicKey, fromBase64Url(signature), encoder.encode(`${head}.${claims}x`));
    expect(other).toBe(false);
  });

  it("is also what signedAssertion makes on its own", async () => {
    const { fcmKeys } = await import("../src/server/fcm.ts");
    const assertion = await signedAssertion(await fcmKeys(json), T0);
    expect(assertion.split(".")).toHaveLength(3);
    expect(toBase64Url(fromBase64Url(assertion.split(".")[2]!))).toBe(assertion.split(".")[2]);
  });
});

describe("sending", () => {
  it("posts a data-only message, high priority, collapsed by tag, with the access token", async () => {
    const g = google();
    const fcm = fcmSender(json, { fetch: g.fetch, now: clock().now });
    await fcm.send("cK3_x:APA91b", notice);
    const [call] = g.sends();
    expect(call!.url).toBe("https://fcm.googleapis.com/v1/projects/demo-project/messages:send");
    expect(call!.init.method).toBe("POST");
    expect(call!.init.headers).toMatchObject({ Authorization: "Bearer access-1", "Content-Type": "application/json" });
    const body = JSON.parse(call!.init.body as string);
    expect(body).toEqual({
      message: {
        token: "cK3_x:APA91b",
        data: { title: notice.title, body: notice.body, url: notice.url, tag: notice.tag },
        android: { priority: "high", collapse_key: "K7Q2XM", ttl: "86400s" },
      },
    });
    expect(body.message.notification).toBeUndefined();
    expect(body).toEqual(fcmMessage("cK3_x:APA91b", notice));
  });

  it("keeps the access token until five minutes before it ends, then asks again", async () => {
    const g = google();
    const time = clock();
    const fcm = fcmSender(json, { fetch: g.fetch, now: time.now });
    await fcm.send("tok", notice);
    time.tick(54 * 60_000 + 59_000);
    await fcm.send("tok", notice);
    expect(g.tokens()).toHaveLength(1);
    expect(g.sends()).toHaveLength(2);
    time.tick(1_000);
    await fcm.send("tok", notice);
    expect(g.tokens()).toHaveLength(2);
    expect(g.sends().map((c) => (c.init.headers as Record<string, string>).Authorization)).toEqual(["Bearer access-1", "Bearer access-1", "Bearer access-2"]);
  });

  it("lets callers who arrive together share one token request", async () => {
    const g = google();
    const fcm = fcmSender(json, { fetch: g.fetch, now: clock().now });
    const results = await Promise.all(["a", "b", "c", "d"].map((token) => fcm.send(token, notice)));
    expect(results).toEqual(["sent", "sent", "sent", "sent"]);
    expect(g.tokens()).toHaveLength(1);
    expect(g.sends()).toHaveLength(4);
  });

  it("tries the token request again after one that failed", async () => {
    let fail = true;
    const g = google();
    const fetch = async (url: string, init: RequestInit) => (fail && url.includes("oauth2") ? new Response("no", { status: 500 }) : g.fetch(url, init));
    const fcm = fcmSender(json, { fetch, now: clock().now });
    expect(await fcm.send("tok", notice)).toBe("failed");
    expect(g.sends()).toHaveLength(0);
    fail = false;
    expect(await fcm.send("tok", notice)).toBe("sent");
  });

  it("drops the access token on a 401 and uses a new one next time", async () => {
    let refuse = true;
    const g = google(() => (refuse ? Response.json({ error: { status: "UNAUTHENTICATED" } }, { status: 401 }) : Response.json({})));
    const fcm = fcmSender(json, { fetch: g.fetch, now: clock().now });
    expect(await fcm.send("tok", notice)).toBe("failed");
    refuse = false;
    expect(await fcm.send("tok", notice)).toBe("sent");
    expect(g.tokens()).toHaveLength(2);
    expect((g.sends()[1]!.init.headers as Record<string, string>).Authorization).toBe("Bearer access-2");
  });

  it("clears a token that is unregistered or not a token, and nothing else", async () => {
    const answer = (status: number, error: unknown) => () => Response.json({ error }, { status });
    const run = async (send: (call: Call) => Response) => fcmSender(json, { fetch: google(send).fetch, now: clock().now }).send("tok", notice);

    expect(await run(answer(404, { code: 404, status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] }))).toBe("gone");
    expect(await run(answer(404, { code: 404, status: "UNREGISTERED" }))).toBe("gone");
    expect(await run(answer(400, { code: 400, status: "INVALID_ARGUMENT", message: "The registration token is not a valid FCM registration token" }))).toBe("gone");
    expect(
      await run(answer(400, { code: 400, status: "INVALID_ARGUMENT", message: "Invalid value", details: [{ fieldViolations: [{ field: "message.token" }] }] })),
    ).toBe("gone");

    // The project is wrong, the payload is wrong, Google is down, the quota is out, the body isn't even JSON: the token stays.
    expect(await run(answer(404, { code: 404, status: "NOT_FOUND", message: "Requested entity was not found." }))).toBe("failed");
    expect(await run(answer(400, { code: 400, status: "INVALID_ARGUMENT", message: "Invalid value at 'message.data'" }))).toBe("failed");
    expect(await run(answer(403, { code: 403, status: "PERMISSION_DENIED" }))).toBe("failed");
    expect(await run(answer(429, { code: 429, status: "RESOURCE_EXHAUSTED" }))).toBe("failed");
    expect(await run(answer(500, { code: 500, status: "INTERNAL" }))).toBe("failed");
    expect(await run(() => new Response("<html>", { status: 404 }))).toBe("failed");
  });

  it("never throws: a broken network or a broken key is a notice missed", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    const down = async (): Promise<Response> => {
      throw new Error("offline");
    };
    expect(await fcmSender(json, { fetch: down, now: clock().now }).send("tok", notice)).toBe("failed");
    const bad = JSON.stringify({ ...JSON.parse(json), private_key: "-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----" });
    const g = google();
    expect(await fcmSender(bad, { fetch: g.fetch, now: clock().now }).send("tok", notice)).toBe("failed");
    expect(g.calls).toHaveLength(0);
  });
});

afterEach(() => vi.restoreAllMocks());

const spy = () => ({ warn: vi.spyOn(console, "warn").mockImplementation(() => {}), error: vi.spyOn(console, "error").mockImplementation(() => {}) });
const withKey = (private_key: string) => JSON.stringify({ ...JSON.parse(json), private_key });

describe("a key that can't be imported", () => {
  it("makes the sender unavailable, like no secret, and logs the cause once", async () => {
    const log = spy();
    const g = google();
    const deps = { fetch: g.fetch, now: clock().now };
    const good = JSON.parse(json).private_key as string;
    const bad: [string, string][] = [
      ["PKCS#1", "private_key is PKCS#1"],
      ["escaped newlines", "escaped newlines"],
      ["garbage", "could not be imported"],
    ];
    const keys = [
      "-----BEGIN RSA PRIVATE KEY-----\nAAAA\n-----END RSA PRIVATE KEY-----\n",
      good.replace(/\n/g, "\\n"),
      "-----BEGIN PRIVATE KEY-----\n%%%not base64%%%\n-----END PRIVATE KEY-----\n",
    ];
    for (const [i, [, cause]] of bad.entries()) {
      log.error.mockClear();
      expect(await usableSender(withKey(keys[i]!), deps)).toBeNull();
      expect(log.error).toHaveBeenCalledTimes(1);
      const line = String(log.error.mock.calls[0]![0]);
      expect(line).toContain(cause);
      expect(line).not.toContain("AAAA");
      expect(line).not.toContain(good.slice(40, 80));
    }
    expect(g.calls).toHaveLength(0);

    // The same answer as having no secret, or one that isn't a service account.
    expect(await usableSender(undefined, deps)).toBeNull();
    expect(await usableSender("{", deps)).toBeNull();
  });

  it("logs once however many notices follow, and sends nothing", async () => {
    const log = spy();
    const g = google();
    const fcm = fcmSender(withKey("-----BEGIN RSA PRIVATE KEY-----\nAAAA\n-----END RSA PRIVATE KEY-----"), { fetch: g.fetch, now: clock().now });
    expect(await fcm.ready()).toBe(false);
    for (let i = 0; i < 3; i++) expect(await fcm.send("tok", notice)).toBe("failed");
    expect(log.error).toHaveBeenCalledTimes(1);
    expect(g.calls).toHaveLength(0);
  });

  it("is a sender when the key imports, and keeps that import", async () => {
    const log = spy();
    const g = google();
    const fcm = await usableSender(json, { fetch: g.fetch, now: clock().now });
    expect(fcm).not.toBeNull();
    expect(await fcm!.ready()).toBe(true);
    expect(await fcm!.send("tok", notice)).toBe("sent");
    expect(log.error).not.toHaveBeenCalled();
    expect(log.warn).not.toHaveBeenCalled();
  });
});

describe("failed sends", () => {
  const answer = (status: number, error: unknown) => () => Response.json({ error }, { status });

  it("leave one warning with the status and Google's code, and nothing secret", async () => {
    const log = spy();
    const token = "cK3_x:APA91b-SECRETTOKEN";
    const run = (send: (call: Call) => Response) => fcmSender(json, { fetch: google(send).fetch, now: clock().now }).send(token, notice);

    expect(await run(answer(403, { code: 403, status: "PERMISSION_DENIED", message: "Permission denied" }))).toBe("failed");
    expect(await run(answer(404, { code: 404, status: "NOT_FOUND", message: "Requested entity was not found." }))).toBe("failed");
    expect(log.warn).toHaveBeenCalledTimes(2);
    const lines = log.warn.mock.calls.map((c) => String(c[0]));
    expect(lines[0]).toContain("http=403");
    expect(lines[0]).toContain("PERMISSION_DENIED");
    expect(lines[1]).toContain("http=404");
    expect(lines[1]).toContain("NOT_FOUND");
    for (const line of lines) {
      expect(line).not.toContain("SECRETTOKEN");
      expect(line).not.toContain("access-");
      expect(line).not.toContain(notice.body);
      expect(line).not.toContain("\n");
    }
  });

  it("name the detail's error code, and cope with an answer that isn't JSON", async () => {
    const log = spy();
    const run = (send: (call: Call) => Response) => fcmSender(json, { fetch: google(send).fetch, now: clock().now }).send("tok", notice);
    await run(answer(429, { code: 429, status: "RESOURCE_EXHAUSTED", details: [{ errorCode: "QUOTA_EXCEEDED" }] }));
    await run(() => new Response("<html>", { status: 502 }));
    const lines = log.warn.mock.calls.map((c) => String(c[0]));
    expect(lines[0]).toContain("http=429");
    expect(lines[0]).toContain("RESOURCE_EXHAUSTED");
    expect(lines[0]).toContain("QUOTA_EXCEEDED");
    expect(lines[1]).toContain("http=502");
  });

  it("are not warned about when the token is simply gone", async () => {
    const log = spy();
    const send = answer(404, { code: 404, status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] });
    expect(await fcmSender(json, { fetch: google(send).fetch, now: clock().now }).send("tok", notice)).toBe("gone");
    expect(log.warn).not.toHaveBeenCalled();
  });

  it("keep the access token on a 401 about third-party credentials, and drop it on any other", async () => {
    spy();
    const third = google(answer(401, { code: 401, status: "UNAUTHENTICATED", details: [{ errorCode: "THIRD_PARTY_AUTH_ERROR" }] }));
    const a = fcmSender(json, { fetch: third.fetch, now: clock().now });
    expect(await a.send("tok", notice)).toBe("failed");
    expect(await a.send("tok", notice)).toBe("failed");
    expect(third.tokens()).toHaveLength(1);

    const plain = google(answer(401, { code: 401, status: "UNAUTHENTICATED" }));
    const b = fcmSender(json, { fetch: plain.fetch, now: clock().now });
    expect(await b.send("tok", notice)).toBe("failed");
    expect(await b.send("tok", notice)).toBe("failed");
    expect(plain.tokens()).toHaveLength(2);
  });
});
