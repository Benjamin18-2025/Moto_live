// Les deux routes de l'API, partagées entre le Worker (worker.js)
// et les Pages Functions (functions/api/*).
import { getSnapshot, getLive, deriveFeed, getSeason, getEventResults } from "./motogp.js";
import { cached } from "./cache.js";

// GET /api/live → timing en direct (5 s de cache)
export const handleLive = (ctx) => cached(ctx, "live-v1", 5, getLive);

// GET /api/data → saison + live + fil d'actu (60 s de cache)
export const handleData = (ctx) =>
  cached(ctx, "data-v1", 60, async () => {
    const [snap, live] = await Promise.all([getSnapshot(), getLive().catch(() => ({ active: false }))]);
    snap.live = live;
    snap.feed = deriveFeed(snap, live);
    return snap;
  });

// GET /api/season?year=2026 → liste des GP de la saison
export const handleSeason = (ctx) => {
  const year = new URL(ctx.request.url).searchParams.get("year") || "";
  if (year && !/^\d{4}$/.test(year)) return bad("année invalide");
  return cached(ctx, `season-${year || "current"}-v1`, year && +year < new Date().getFullYear() ? 86400 : 600, () => getSeason(year));
};

// GET /api/event?id=<event>&cat=<categorie> → classements course / sprint / qualifs
export const handleEvent = (ctx) => {
  const q = new URL(ctx.request.url).searchParams;
  const id = q.get("id") || "", cat = q.get("cat") || "";
  if (!/^[A-Za-z0-9-]{1,64}$/.test(id) || !/^[A-Za-z0-9-]{1,64}$/.test(cat)) return bad("paramètres invalides");
  // résultats définitifs → gardés 24 h ; GP en cours → 2 min
  return cached(ctx, `event-${id}-${cat}-v1`, (r) => (r.complete ? 86400 : 120), () => getEventResults(id, cat));
};

const bad = (msg) => new Response(JSON.stringify({ error: msg }), { status: 400, headers: { "Content-Type": "application/json; charset=utf-8" } });
