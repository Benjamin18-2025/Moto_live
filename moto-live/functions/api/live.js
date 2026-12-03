// GET /api/live (Cloudflare Pages)
import { handleLive } from "../../lib/handlers.js";
export const onRequestGet = (ctx) => handleLive(ctx);
