import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

function devApi(): Plugin {
  return {
    name: "ortak-dev-api",
    configureServer(server) {
      const words = readFileSync(new URL("../../packages/harfiyen/data/kelimeler.txt", import.meta.url), "utf8");
      const dictionary = new Set(words.trim().split(/\r?\n/));
      server.middlewares.use("/api/ortak/judge", async (req, res) => {
        const { handleOrtak } = await server.ssrLoadModule("@ortak/data/server");
        const url = new URL(req.url ?? "/", "http://localhost");
        const reply = handleOrtak(url.searchParams, dictionary);
        res.writeHead(reply.status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
        res.end(JSON.stringify(reply.body));
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), devApi()],
  base: mode === "site" ? "/games/ortak/" : "/",
  server: {
    port: 5189,
    strictPort: true,
    proxy: { "/api/hesap": { target: "http://localhost:8787", changeOrigin: false } },
  },
  preview: { port: 5190, strictPort: true },
  build: { target: "es2022" },
}));
