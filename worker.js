// ─────────────────────────────────────────────────────────────
//  MOTO//LIVE — point d'entrée Cloudflare Workers
//  /api/data et /api/live → données en direct
//  tout le reste → fichiers du site (index.html, app.js…)
// ─────────────────────────────────────────────────────────────
import { handleData, handleLive } from "./lib/handlers.js";

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    const c = { request, waitUntil: (p) => ctx.waitUntil(p) };
    if (request.method === "GET" || request.method === "HEAD") {
      if (pathname === "/api/data") return handleData(c);
      if (pathname === "/api/live") return handleLive(c);
    }
    if (pathname.startsWith("/api/")) return new Response('{"error":"not found"}', { status: 404, headers: { "Content-Type": "application/json" } });
    return env.ASSETS.fetch(request);
  },
};
