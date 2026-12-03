// ─────────────────────────────────────────────────────────────
//  MOTO//LIVE — accès aux données MotoGP (code partagé)
//  Utilisé par les Cloudflare Pages Functions (functions/api/*)
//  et par le script manuel scripts/update.mjs.
//  Source : API publique (non documentée) utilisée par motogp.com
// ─────────────────────────────────────────────────────────────
export const API = "https://api.motogp.pulselive.com/motogp/v1";
export const CATS = ["MotoGP", "Moto2", "Moto3"];

const SESS = { RAC: "Course", SPR: "Sprint", Q: "Qualifications", FP: "Essais libres", PR: "Practice", WUP: "Warm-up" };

export async function get(path, { timeout = 15000 } = {}) {
  const url = path.startsWith("http") ? path : API + path;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (moto-live tracker)", Accept: "application/json" },
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}
const safe = async (fn, fallback, label = "") => {
  try { return await fn(); } catch (e) { console.log(`⚠ ${label}: ${e.message}`); return fallback; }
};

const catKey = (name = "") => CATS.find((c) => name.replace(/™/g, "").trim().toLowerCase() === c.toLowerCase());
const fullName = (r = {}) => r.full_name || [r.name, r.surname].filter(Boolean).join(" ") || "—";
const iso = (c) => (c?.iso || c?.iso_code || c || "").toString().slice(0, 2).toUpperCase();
const byDate = (a, b) => new Date(a.date_start) - new Date(b.date_start);
const isFinished = (e) => e.status === "FINISHED" || new Date(e.date_end).getTime() + 6 * 3600e3 < Date.now();

const mapStanding = (row) => ({
  pos: row.position ?? null,
  name: fullName(row.rider),
  number: row.rider?.number ?? null,
  country: iso(row.rider?.country),
  team: row.team?.name ?? row.team_name ?? "",
  bike: row.constructor?.name ?? row.constructor_name ?? "",
  points: Number(row.points ?? 0),
});

const mapEvent = (e, i) => ({
  id: e.id,
  round: e.number ?? e.sequence ?? i + 1,
  name: e.sponsored_name || e.name || e.short_name,
  circuit: e.circuit?.name || "",
  country: iso(e.country),
  dateStart: e.date_start,
  dateEnd: e.date_end,
});

/* ── Live timing ─────────────────────────────────────────── */
export async function getLive() {
  const lt = await get("/timing-gateway/livetiming-lite", { timeout: 8000 });
  const head = lt?.head;
  // Le flux garde la dernière session en mémoire même hors week-end :
  // on ne considère "live" qu'une session explicitement en cours.
  const active = !!head && Object.keys(lt.rider || {}).length > 0 &&
    (head.session_status_id === "I" || /progress|en cours|running|started/i.test(head.session_status_name || ""));
  if (!active) return { active: false };

  const code = head.session_shortname || head.session_name || "";
  const base = code.replace(/\d+$/, ""), n = code.match(/\d+$/)?.[0] || "";
  const session = SESS[code] || (SESS[base] ? `${SESS[base]} ${n}`.trim() : code);
  const riders = Object.values(lt.rider || {})
    .map((r) => ({
      pos: Number(r.pos) || 99,
      name: [r.rider_name, r.rider_surname].filter(Boolean).join(" "),
      number: r.rider_number ?? null,
      team: r.team_name || "",
      gap: r.gap_first || "",
      lastLap: r.last_lap_time || r.lap_time || "",
      laps: r.num_lap ?? null,
      pit: r.on_pit === true || r.on_pit === "1" || r.on_pit === 1,
    }))
    .sort((a, b) => a.pos - b.pos);
  return {
    active: true,
    id: `${head.event_id || head.event_tv_name}-${head.category}-${code}`,
    event: head.event_tv_name || head.circuit_name || "",
    category: (head.category || "").replace(/™/g, "").trim(),
    session,
    remaining: head.remaining || "",
    status: head.session_status_name || "",
    riders,
    fetchedAt: new Date().toISOString(),
  };
}

/* ── Saison complète : classements, derniers podiums, calendrier ── */
export async function getSnapshot() {
  const seasons = await get("/results/seasons");
  const season = seasons.find((s) => s.current) || [...seasons].sort((a, b) => b.year - a.year)[0];
  if (!season) throw new Error("aucune saison");

  const [categories, rawEvents] = await Promise.all([
    safe(() => get(`/results/categories?seasonUuid=${season.id}`), [], "catégories"),
    safe(() => get(`/results/events?seasonUuid=${season.id}`), [], "événements"),
  ]);
  const events = rawEvents.filter((e) => !e.test).sort(byDate);
  const finished = events.filter(isFinished);
  const seasonFinished = events.length > 0 && finished.length === events.length;
  const lastEv = finished.at(-1);

  const out = {
    source: "live",
    updatedAt: new Date().toISOString(),
    season: {
      year: season.year,
      finished: seasonFinished,
      label: seasonFinished ? `Saison ${season.year} terminée` : `Saison ${season.year} — manche ${finished.length}/${events.length}`,
    },
    categories: {},
    calendar: { year: season.year, events: events.map(mapEvent) },
  };

  // Les 3 catégories en parallèle
  await Promise.all(categories.map(async (cat) => {
    const key = catKey(cat.name);
    if (!key) return;
    const [st, sessions] = await Promise.all([
      safe(() => get(`/results/standings?seasonUuid=${season.id}&categoryUuid=${cat.id}`), null, `classement ${key}`),
      lastEv ? safe(() => get(`/results/sessions?eventUuid=${lastEv.id}&categoryUuid=${cat.id}`), [], `sessions ${key}`) : [],
    ]);
    let lastRace = null;
    const race = (sessions || []).filter((s) => s.type === "RAC").at(-1);
    if (race) {
      const cl = await safe(() => get(`/results/session/${race.id}/classification?test=false`), null, `résultat ${key}`);
      const rows = cl?.classification || [];
      if (rows.length) lastRace = {
        id: race.id,
        name: lastEv.sponsored_name || lastEv.name,
        circuit: lastEv.circuit?.name || "",
        country: iso(lastEv.country),
        date: race.date || lastEv.date_end,
        podium: rows.slice(0, 3).map((r) => ({
          pos: r.position, name: fullName(r.rider), number: r.rider?.number ?? null,
          country: iso(r.rider?.country), team: r.team?.name || "", time: r.time || r.gap?.first || "",
        })),
      };
    }
    out.categories[key] = {
      standings: (st?.classification || []).map(mapStanding).filter((r) => r.name !== "—"),
      lastRace,
    };
  }));

  // Saison terminée → calendrier de la saison suivante s'il est publié
  if (seasonFinished) {
    const next = seasons.find((s) => s.year === season.year + 1);
    const nextEv = next ? await safe(() => get(`/results/events?seasonUuid=${next.id}`), [], "calendrier suivant") : [];
    const list = nextEv.filter((e) => !e.test).sort(byDate);
    out.calendar = list.length ? { year: next.year, events: list.map(mapEvent) } : null; // null = garder le calendrier du snapshot
  }
  return out;
}

/* ── Fil d'actu déduit de l'état courant ─────────────────────
   Chaque événement a un id stable : le navigateur les cumule
   dans son historique local pour reconstruire une timeline.   */
export function deriveFeed(snap, live) {
  const feed = [];
  const year = snap.season?.year;
  for (const key of CATS) {
    const c = snap.categories?.[key];
    if (!c) continue;
    const w = c.lastRace?.podium?.[0];
    if (w) feed.push({
      id: `win-${c.lastRace.id}`, type: "win", category: key, ts: c.lastRace.date,
      title: `${w.name} remporte le ${c.lastRace.name}`,
      text: `Podium ${key} : ${c.lastRace.podium.map((p) => p.name).join(", ")}.`,
    });
    const [l1, l2] = c.standings || [];
    if (l1?.points > 0) {
      if (snap.season?.finished) feed.push({
        id: `champ-${key}-${year}`, type: "champion", category: key, ts: c.lastRace?.date || snap.updatedAt,
        title: `${l1.name} champion du monde ${key} ${year}`, text: `${l1.points} points au compteur.`,
      });
      else feed.push({
        id: `lead-${key}-${year}-${l1.name}-${l1.points}`, type: "leader", category: key,
        ts: new Date(new Date(c.lastRace?.date || snap.updatedAt).getTime() + 60e3).toISOString(),
        title: `${l1.name} leader du championnat ${key}`,
        text: `${l1.points} pts, ${l1.points - (l2?.points ?? 0)} d'avance sur ${l2?.name ?? "—"}.`,
      });
    }
  }
  if (live?.active) feed.push({
    id: `live-${live.id}`, type: "live", category: live.category || "MotoGP", ts: live.fetchedAt,
    title: `EN DIRECT : ${live.session} ${live.category}`, text: `${live.event} — session en cours.`,
  });
  return feed;
}

/* ── Résultats des GP (onglet « Résultats ») ─────────────────── */
const SAFE_ID = /^[A-Za-z0-9-]{1,64}$/;

// Liste des GP d'une saison + identifiants des catégories
export async function getSeason(year) {
  const seasons = await get("/results/seasons");
  const sorted = [...seasons].sort((a, b) => b.year - a.year);
  const season = year ? seasons.find((s) => String(s.year) === String(year)) : seasons.find((s) => s.current) || sorted[0];
  if (!season) throw new Error("saison introuvable");
  const [categories, rawEvents] = await Promise.all([
    get(`/results/categories?seasonUuid=${season.id}`),
    get(`/results/events?seasonUuid=${season.id}`),
  ]);
  const cats = {};
  for (const c of categories) { const k = catKey(c.name); if (k) cats[k] = c.id; }
  const events = rawEvents.filter((e) => !e.test).sort(byDate).map((e, i) => ({ ...mapEvent(e, i), finished: isFinished(e) }));
  return {
    year: season.year,
    years: sorted.map((s) => s.year).filter((y) => y >= 2002),
    categories: cats,
    events,
  };
}

const mapResult = (r) => ({
  pos: r.position ?? null,
  name: fullName(r.rider),
  number: r.rider?.number ?? null,
  country: iso(r.rider?.country),
  team: r.team?.name || "",
  bike: r.constructor?.name || "",
  time: r.time || "",
  gap: r.gap?.first && r.gap.first !== "0.000" ? `+${String(r.gap.first).replace(/^\+/, "")}` : "",
  laps: r.total_laps ?? null,
  points: r.points ?? null,
  speed: r.average_speed ?? null,
  status: r.status && r.status !== "INSTND" ? "DNF" : "",
  bestLap: r.best_lap?.time || "",
});

// Classements complets d'un GP pour une catégorie : course, sprint, qualifs
export async function getEventResults(eventId, catId) {
  if (!SAFE_ID.test(eventId) || !SAFE_ID.test(catId)) throw new Error("paramètres invalides");
  const sessions = await get(`/results/sessions?eventUuid=${eventId}&categoryUuid=${catId}`);
  const pick = (type) => sessions.filter((s) => s.type === type).sort((a, b) => (a.number ?? 0) - (b.number ?? 0)).at(-1);
  const wanted = { race: pick("RAC"), sprint: pick("SPR"), qualifying: pick("Q") };
  const out = { sessions: {} };
  await Promise.all(Object.entries(wanted).map(async ([k, s]) => {
    if (!s) return;
    const cl = await get(`/results/session/${s.id}/classification?test=false`).catch(() => null);
    const rows = (cl?.classification || []).map(mapResult);
    if (rows.length) out.sessions[k] = { date: s.date || null, rows };
  }));
  out.complete = !!out.sessions.race;
  return out;
}
