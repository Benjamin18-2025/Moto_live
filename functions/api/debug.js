// GET /api/debug (Cloudflare Pages)
import { handleDebug } from "../../lib/handlers.js";
export const onRequestGet = (ctx) => handleDebug(ctx);
