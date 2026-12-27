import { defineConfig } from "vite";

// The dev server proxies the game server so the client and API share one origin, as they do in production
// and inside Discord (where every request goes through Discord's /.proxy prefix).
export default defineConfig({
  server: {
    port: 5173,
    host: true,
    allowedHosts: true,
    proxy: {
      "/api": "http://localhost:8787",
      "/ws": { target: "ws://localhost:8787", ws: true },
      "/.proxy/api": { target: "http://localhost:8787", rewrite: (p) => p.replace(/^\/\.proxy/, "") },
      "/.proxy/ws": { target: "ws://localhost:8787", ws: true, rewrite: (p) => p.replace(/^\/\.proxy/, "") },
    },
  },
  build: {
    outDir: "dist",
    assetsInlineLimit: 0,
    target: "es2022",
    // the game, and the balance editor beside it
    rollupOptions: { input: { main: "index.html", tuning: "tuning.html" } },
  },
});
