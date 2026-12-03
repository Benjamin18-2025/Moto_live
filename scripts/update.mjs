// ─────────────────────────────────────────────────────────────
//  MOTO//LIVE — mise à jour MANUELLE du snapshot data/data.json
//  Sur Cloudflare, le site est déjà en direct grâce à /api/*.
//  Ce fichier de secours n'est utilisé que si l'API est en panne
//  (ou en local). Lancer :  node scripts/update.mjs
// ─────────────────────────────────────────────────────────────
import { readFile, writeFile } from "node:fs/promises";
import { getSnapshot, getLive, deriveFeed } from "../lib/motogp.js";

const FILE = new URL("../data/data.json", import.meta.url);

const prev = JSON.parse(await readFile(FILE, "utf8"));
try {
  const snap = await getSnapshot();
  const live = await getLive().catch(() => ({ active: false }));
  const feed = [...deriveFeed(snap, live), ...(prev.feed || [])]
    .filter((f, i, a) => a.findIndex((x) => x.id === f.id) === i)
    .sort((a, b) => new Date(b.ts) - new Date(a.ts))
    .slice(0, 80);
  const data = {
    ...snap,
    calendar: snap.calendar || prev.calendar,
    categories: Object.fromEntries(Object.entries({ ...prev.categories, ...snap.categories })
      .map(([k, v]) => [k, v.standings?.length ? v : prev.categories?.[k] || v])),
    live,
    feed,
  };
  await writeFile(FILE, JSON.stringify(data, null, 1) + "\n");
  console.log("✔ data/data.json mis à jour —", data.season.label);
} catch (e) {
  console.log("⚠ API injoignable, snapshot conservé :", e.message);
}
