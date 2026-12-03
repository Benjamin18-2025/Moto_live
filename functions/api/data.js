// GET /api/data (Cloudflare Pages)
import { handleData } from "../../lib/handlers.js";
export const onRequestGet = (ctx) => handleData(ctx);
