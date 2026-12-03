// GET /api/event (Cloudflare Pages)
import { handleEvent } from "../../lib/handlers.js";
export const onRequestGet = (ctx) => handleEvent(ctx);
