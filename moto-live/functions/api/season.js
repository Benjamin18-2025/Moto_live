// GET /api/season (Cloudflare Pages)
import { handleSeason } from "../../lib/handlers.js";
export const onRequestGet = (ctx) => handleSeason(ctx);
