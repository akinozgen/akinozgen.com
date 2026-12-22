import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: mode === "site" ? "/games/bora/" : "/",
  server: {
    port: 5191,
    strictPort: true,
    proxy: { "/api/hesap": { target: "http://localhost:8787", changeOrigin: false } },
  },
  preview: { port: 5192, strictPort: true },
  // Three.js alone is past the default warning.
  build: { target: "es2022", chunkSizeWarningLimit: 900 },
}));
