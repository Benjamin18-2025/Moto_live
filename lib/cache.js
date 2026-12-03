// Petit utilitaire de cache pour les Pages Functions (Cache API de Cloudflare).
// - sert une réponse fraîche pendant `ttl` secondes (protège l'API source)
// - garde une copie "dernière version valide" 24 h, servie si la source tombe
export async function cached(ctx, key, ttl, produce) {
  const cache = caches.default;
  const origin = new URL(ctx.request.url).origin;
  const freshKey = new Request(`${origin}/__cache/${key}`);
  const staleKey = new Request(`${origin}/__cache/${key}-lastgood`);

  const hit = await cache.match(freshKey);
  if (hit) return withHeaders(hit, "HIT");

  try {
    const body = JSON.stringify(await produce());
    const mk = (age) => new Response(body, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": `public, max-age=${age}` } });
    ctx.waitUntil(Promise.all([cache.put(freshKey, mk(ttl)), cache.put(staleKey, mk(86400))]));
    return withHeaders(mk(ttl), "MISS");
  } catch (e) {
    const stale = await cache.match(staleKey);
    if (stale) return withHeaders(stale, "STALE");
    return new Response(JSON.stringify({ error: String(e.message || e) }), {
      status: 502, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
}

function withHeaders(res, state) {
  const r = new Response(res.body, res);
  r.headers.set("Cache-Control", "no-store");          // le navigateur redemande toujours
  r.headers.set("X-Moto-Cache", state);
  r.headers.set("Access-Control-Allow-Origin", "*");
  return r;
}
