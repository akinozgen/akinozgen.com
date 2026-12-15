import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import words from "../../../../games/packages/harfiyen/data/kelimeler.txt?raw";
import { handleOrtak, ortakRules } from "../../../../games/packages/ortak/src/server.ts";
import { recordedReply, send, type RecordEnv } from "../../../lib/plays.ts";

export const prerender = false;
let dictionary: Set<string> | undefined;

export const GET: APIRoute = async ({ url, request }) => {
  const query = url.searchParams;
  const result = await recordedReply(
    "ortak",
    request,
    env as RecordEnv,
    ortakRules(query),
    query,
    async (params, finished) =>
      handleOrtak(params, (dictionary ??= new Set(words.trim().split(/\r?\n/))), new Date(), finished),
  );
  return send(result);
};
