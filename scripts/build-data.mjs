// ─────────────────────────────────────────────────────────────
//  MOTO//LIVE — génère les données de secours (branche « data »)
//  Lancé par la GitHub Action toutes les 10 min.
//  Usage : node scripts/build-data.mjs <dossier-de-sortie>
//  Produit :
//    data.json             saison, classements, live, fil d'actu
//    results/index.json    saisons disponibles
//    results/<année>.json  liste des GP + classements complets
// ─────────────────────────────────────────────────────────────
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { getSnapshot, getLive, deriveFeed, getSeason, getEventResults, CATS } from "../lib/motogp.js";

const OUT = process.argv[2] || "out";
const MAX_EVENT_FETCHES = 45; // limite par exécution (les GP terminés sont gardés)

const readJSON = async (f, fb) => { try { return JSON.parse(await readFile(f, "utf8")); } catch { return fb; } };
const write = (f, o) => writeFile(f, JSON.stringify(o) + "\n");

await mkdir(join(OUT, "results"), { recursive: true });
const snapshotSeed = await readJSON(new URL("../public/data/data.json", import.meta.url), {});
let ok = true;

/* 1) Classements, live, fil d'actu */
try {
  const prev = await readJSON(join(OUT, "data.json"), snapshotSeed);
  const snap = await getSnapshot();
  const live = await getLive().catch(() => ({ active: false }));
  const feed = [...deriveFeed(snap, live), ...(prev.feed || [])]
    .filter((f, i, a) => f.id && a.findIndex((x) => x.id === f.id) === i)
    .sort((a, b) => new Date(b.ts) - new Date(a.ts))
    .slice(0, 80);
  const categories = {};
  for (const k of CATS) categories[k] = snap.categories[k]?.standings?.length ? snap.categories[k] : prev.categories?.[k] || { standings: [], lastRace: null };
  await write(join(OUT, "data.json"), { ...snap, calendar: snap.calendar || prev.calendar, categories, live, feed });
  console.log("✔ data.json —", snap.season.label, live.active ? "· LIVE" : "");
} catch (e) {
  ok = false;
  console.log("✘ data.json :", e.message);
}

/* 2) Résultats des GP (saison courante + précédente), en incrémental */
try {
  const current = await getSeason("");
  const years = current.years;
  const toDo = [current.year, current.year - 1].filter((y) => years.includes(y));
  let budget = MAX_EVENT_FETCHES;
  for (const y of toDo) {
    const season = y === current.year ? current : await getSeason(String(y));
    const file = join(OUT, "results", `${y}.json`);
    const prev = await readJSON(file, { results: {} });
    const results = prev.results || {};
    for (const ev of season.events.filter((e) => e.finished).reverse()) {
      for (const catId of Object.values(season.categories)) {
        const key = `${ev.id}|${catId}`;
        if (results[key]?.complete || budget <= 0) continue;
        budget--;
        try { results[key] = await getEventResults(ev.id, catId); } catch (e) { console.log("  ⚠", ev.name, e.message); }
      }
    }
    await write(file, { year: season.year, categories: season.categories, events: season.events, results, updatedAt: new Date().toISOString() });
    console.log(`✔ results/${y}.json — ${Object.keys(results).length} classements`);
  }
  const withData = toDo.filter((y) => y);
  await write(join(OUT, "results", "index.json"), {
    years: withData,
    latest: current.events.some((e) => e.finished) ? current.year : current.year - 1,
    updatedAt: new Date().toISOString(),
  });
} catch (e) {
  ok = false;
  console.log("✘ résultats :", e.message);
}

if (!ok) {
  console.log("\n⚠ La source MotoGP a refusé au moins une requête depuis GitHub.");
  process.exitCode = 1;
}
