// Les routes de l'API, partagées entre le Worker (worker.js)
// et les Pages Functions (functions/api/*).
//
// Deux sources possibles, essayées dans l'ordre :
//   1. l'API MotoGP en direct (depuis Cloudflare)
//   2. la branche GitHub « data », remplie toutes les 10 min par une
//      GitHub Action (scripts/build-data.mjs), si la source refuse Cloudflare
import { getSnapshot, getLive, deriveFeed, getSeason, getEventResults, diagnose } from "./motogp.js";
import { cached } from "./cache.js";

const DEFAULT_REPO = "Benjamin18-2025/Moto_live";
const rawBase = (env = {}) => env.DATA_BASE ||
  `https://raw.githubusercontent.com/${env.DATA_REPO || DEFAULT_REPO}/${env.DATA_BRANCH || "data"}/`;

async function fromGitHub(env, file) {
  const res = await fetch(rawBase(env) + file + `?t=${Math.floor(Date.now() / 60000)}`, {
    headers: { "User-Agent": "moto-live-worker" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`secours GitHub ${res.status} (${file})`);
  return res.json();
}

// Essaie la source directe, sinon le secours GitHub
async function direct(fn, fallback) {
  try { return await fn(); }
  catch (e) {
    try { return await fallback(); }
    catch (e2) { throw new Error(`${e.message} | ${e2.message}`); }
  }
}

// GET /api/live → timing en direct (5 s de cache)
export const handleLive = (ctx) =>
  cached(ctx, "live-v2", 5, () => direct(getLive, async () => {
    const d = await fromGitHub(ctx.env, "data.json");
    const l = d.live || { active: false };
    // un live trop vieux (> 15 min) n'est plus du live
    return l.active && Date.now() - new Date(l.fetchedAt).getTime() < 15 * 60e3 ? { ...l, via: "github" } : { active: false };
  }));

// GET /api/data → saison + live + fil d'actu (60 s de cache)
export const handleData = (ctx) =>
  cached(ctx, "data-v2", 60, () => direct(
    async () => {
      const [snap, live] = await Promise.all([getSnapshot(), getLive().catch(() => ({ active: false }))]);
      snap.live = live;
      snap.feed = deriveFeed(snap, live);
      return snap;
    },
    async () => ({ ...(await fromGitHub(ctx.env, "data.json")), source: "github" }),
  ));

// GET /api/season?year=2026 → liste des GP de la saison
export const handleSeason = (ctx) => {
  const year = new URL(ctx.request.url).searchParams.get("year") || "";
  if (year && !/^\d{4}$/.test(year)) return bad("année invalide");
  const ttl = year && +year < new Date().getFullYear() ? 86400 : 600;
  return cached(ctx, `season-${year || "current"}-v2`, ttl, () => direct(
    () => getSeason(year),
    async () => {
      const idx = await fromGitHub(ctx.env, "results/index.json");
      const y = year || idx.latest;
      if (!idx.years.includes(+y)) throw new Error(`saison ${y} absente du secours`);
      const f = await fromGitHub(ctx.env, `results/${y}.json`);
      return { year: f.year, years: idx.years, categories: f.categories, events: f.events, source: "github" };
    },
  ));
};

// GET /api/event?id=<event>&cat=<catégorie>&year=<année> → course / sprint / qualifs
export const handleEvent = (ctx) => {
  const q = new URL(ctx.request.url).searchParams;
  const id = q.get("id") || "", cat = q.get("cat") || "", year = q.get("year") || "";
  if (!/^[A-Za-z0-9-]{1,64}$/.test(id) || !/^[A-Za-z0-9-]{1,64}$/.test(cat) || (year && !/^\d{4}$/.test(year))) return bad("paramètres invalides");
  return cached(ctx, `event-${id}-${cat}-v2`, (r) => (r.complete ? 86400 : 120), () => direct(
    () => getEventResults(id, cat),
    async () => {
      if (!year) throw new Error("année manquante pour le secours");
      const f = await fromGitHub(ctx.env, `results/${year}.json`);
      const r = f.results?.[`${id}|${cat}`];
      if (!r) throw new Error("GP absent du secours");
      return r;
    },
  ));
};

// GET /api/debug → diagnostic de l'accès à la source et au secours
export const handleDebug = async (ctx) => {
  const report = { at: new Date().toISOString(), source: await diagnose() };
  try {
    const d = await fromGitHub(ctx.env, "data.json");
    report.github = { ok: true, repo: ctx.env?.DATA_REPO || DEFAULT_REPO, updatedAt: d.updatedAt, season: d.season?.label };
  } catch (e) { report.github = { ok: false, repo: ctx.env?.DATA_REPO || DEFAULT_REPO, error: e.message }; }
  return new Response(JSON.stringify(report, null, 2), { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
};

const bad = (msg) => new Response(JSON.stringify({ error: msg }), { status: 400, headers: { "Content-Type": "application/json; charset=utf-8" } });
