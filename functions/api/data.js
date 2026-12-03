// GET /api/data → saison complète + live + fil d'actu (rafraîchi toutes les 60 s côté serveur)
import { getSnapshot, getLive, deriveFeed } from "../../lib/motogp.js";
import { cached } from "../../lib/cache.js";

export const onRequestGet = (ctx) =>
  cached(ctx, "data-v1", 60, async () => {
    const [snap, live] = await Promise.all([getSnapshot(), getLive().catch(() => ({ active: false }))]);
    snap.live = live;
    snap.feed = deriveFeed(snap, live);
    return snap;
  });
