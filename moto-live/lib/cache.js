// Cache des réponses de l'API, en deux couches :
//  1. mémoire du Worker (marche partout, y compris sur *.workers.dev)
//  (ttl en secondes, ou fonction(résultat) → secondes)
//  2. Cache API de Cloudflare (partagé, actif sur un domaine perso)
// + une copie "dernière version valide" (24 h) servie si la source tombe.
const mem = new Map(); // key -> { body, exp, lastGood }

export async function cached(ctx, key, ttl, produce) {
  const now = Date.now();
  const m = mem.get(key);
  if (m && m.exp > now) return respond(m.body, "MEM");

  const cache = globalThis.caches?.default;
  const origin = new URL(ctx.request.url).origin;
  const freshKey = new Request(`${origin}/__cache/${key}`);
  const staleKey = new Request(`${origin}/__cache/${key}-lastgood`);

  if (cache) {
    const hit = await cache.match(freshKey).catch(() => null);
    if (hit) {
      const body = await hit.text();
      mem.set(key, { body, exp: now + 2000, lastGood: body });
      return respond(body, "HIT");
    }
  }

  // Une seule requête vers la source à la fois par Worker
  if (!m?.pending) {
    const pending = (async () => { const obj = await produce(); return { body: JSON.stringify(obj), ttl: typeof ttl === "function" ? ttl(obj) : ttl }; })();
    mem.set(key, { ...(m || {}), pending });
    pending.finally(() => { const e = mem.get(key); if (e) delete e.pending; }).catch(() => {});
  }
  try {
    const { body, ttl: t } = await mem.get(key).pending;
    mem.set(key, { body, exp: now + t * 1000, lastGood: body });
    if (cache) {
      const mk = (age) => new Response(body, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": `public, max-age=${age}` } });
      ctx.waitUntil(Promise.all([cache.put(freshKey, mk(t)), cache.put(staleKey, mk(86400))]).catch(() => {}));
    }
    return respond(body, "MISS");
  } catch (e) {
    const lg = mem.get(key)?.lastGood || (cache && (await cache.match(staleKey).catch(() => null))?.text?.());
    const body = await lg;
    if (body) return respond(body, "STALE");
    return new Response(JSON.stringify({ error: String(e.message || e) }), {
      status: 502, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" },
    });
  }
}

function respond(body, state) {
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Moto-Cache": state,
      "Access-Control-Allow-Origin": "*",
    },
  });
}
