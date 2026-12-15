import { vi } from "vitest";
import { readFileSync } from "node:fs";
import { handleOrtak } from "@ortak/data/server";
import { EPOCH } from "@ortak/data/client";

const words = new Set(readFileSync("../../packages/harfiyen/data/kelimeler.txt", "utf8").trim().split(/\r?\n/));
vi.stubGlobal("fetch", async (path: string) => {
  if (path.includes("/hesap/")) return Response.json({ user: null });
  const params = new URL(path, "http://localhost").searchParams;
  const result = handleOrtak(params, words, new Date(EPOCH));
  return Response.json(result.body, { status: result.status });
});
