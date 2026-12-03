// GET /api/live → timing en direct (rafraîchi toutes les 5 s côté serveur)
import { getLive } from "../../lib/motogp.js";
import { cached } from "../../lib/cache.js";

export const onRequestGet = (ctx) => cached(ctx, "live-v1", 5, getLive);
