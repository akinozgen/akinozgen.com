import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** The game's own build, as the site serves it (scripts/fetch-game.sh puts it there). */
const GAME = fileURLToPath(new URL("../../../public/games/deutschlab/oyun", import.meta.url));

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
};

/** In development, the game under /oyun/ on the same origin as the frame, as on the site. */
function serveGame(): Plugin {
  return {
    name: "deutschlab-game",
    configureServer(server) {
      server.middlewares.use("/oyun", (req, res, next) => {
        const path = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
        const file = normalize(join(GAME, path.endsWith("/") ? path + "index.html" : path));
        if (!file.startsWith(GAME) || !existsSync(file) || !statSync(file).isFile()) return next();
        res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
        createReadStream(file).pipe(res);
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), serveGame()],
  base: mode === "site" ? "/games/deutschlab/" : "/",
  server: {
    port: 5193,
    strictPort: true,
    proxy: { "/api/hesap": { target: "http://localhost:8787", changeOrigin: false } },
  },
  preview: { port: 5194, strictPort: true },
  build: { target: "es2022" },
}));
