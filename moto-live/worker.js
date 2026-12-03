// ─────────────────────────────────────────────────────────────
//  MOTO//LIVE — point d'entrée Cloudflare Workers
//  /api/* → données (source directe, ou secours GitHub)
//  tout le reste → fichiers du site (dossier public/)
// ─────────────────────────────────────────────────────────────
import { handleData, handleLive, handleSeason, handleEvent, handleDebug } from "./lib/handlers.js";

const ROUTES = { "/api/data": handleData, "/api/live": handleLive, "/api/season": handleSeason, "/api/event": handleEvent, "/api/debug": handleDebug };

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    const route = ROUTES[pathname];
    if (route && (request.method === "GET" || request.method === "HEAD")) {
      return route({ request, env, waitUntil: (p) => ctx.waitUntil(p) });
    }
    if (pathname.startsWith("/api/")) return new Response('{"error":"not found"}', { status: 404, headers: { "Content-Type": "application/json" } });
    return env.ASSETS.fetch(request);
  },
};
