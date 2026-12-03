// Les deux routes de l'API, partagées entre le Worker (worker.js)
// et les Pages Functions (functions/api/*).
import { getSnapshot, getLive, deriveFeed } from "./motogp.js";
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
